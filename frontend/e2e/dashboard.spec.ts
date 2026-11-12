import { expect, test, type Page } from './fixtures'
import {
  AUTH_FILE,
  createApiClient,
  seedCatalog,
  seedClient,
  seedProduct,
  seedProvider,
  uniqueSuffix,
} from './helpers'
import { mockHealth } from './support'

test.use({ storageState: AUTH_FILE })

const BANNER_HEIGHT_VARIABLE = '--offline-banner-height'

function bannerHeightVariable(page: Page) {
  return page.evaluate(
    variable => document.documentElement.style.getPropertyValue(variable).trim(),
    BANNER_HEIGHT_VARIABLE,
  )
}

async function expectBannerOffsetPublished(page: Page) {
  await expect
    .poll(() => bannerHeightVariable(page), {
      message: 'offline banner publishes --offline-banner-height',
    })
    .not.toBe('')
  expect(Number.parseFloat(await bannerHeightVariable(page))).toBeGreaterThan(0)
}

async function expectNoHorizontalOverflow(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
}

async function expectChromeBelowBanner(page: Page, locator: ReturnType<Page['locator']>) {
  const bannerBox = await page.getByRole('status').filter({ hasText: 'Modo local' }).boundingBox()
  const chromeBox = await locator.boundingBox()
  expect(bannerBox).not.toBeNull()
  expect(chromeBox).not.toBeNull()
  expect(chromeBox!.y).toBeGreaterThanOrEqual(bannerBox!.y + bannerBox!.height - 1)
}

interface Summary {
  inventory_value: number
  total_sales_today: number
  pending_orders: number
  delivered_orders: number
  pending_payment_sales: number
}

interface TrendPoint {
  date: string
  sales_amount: number
  orders_cost: number
}

interface TopProduct {
  product_id: number
  product_name: string
  product_sku: string
  total_quantity_sold: number
  total_sales_amount: number
}

interface StatusCount {
  status: string
  count: number
  percentage: number
}

test('los agregados del dashboard reflejan una venta y un pedido sembrados', async () => {
  const api = await createApiClient()
  const suffix = uniqueSuffix()
  let saleId: number | undefined
  let orderId: number | undefined
  let productId: number | undefined
  let clientId: number | undefined
  let providerId: number | undefined

  try {
    const catalog = await seedCatalog(api, suffix)
    const product = await seedProduct(api, catalog, {
      name: `Producto dashboard ${suffix}`,
      price: 125.5,
      cost: 40,
      stock_quantity: 20,
    })
    const client = await seedClient(api, suffix)
    const provider = await seedProvider(api, suffix)
    productId = product.id
    clientId = client.id
    providerId = provider.id

    const sale = await api.post<{ id: number }>('/sales', {
      amount_paid: 0,
      client_id: client.id,
      items: [{ product_id: product.id, quantity: 2, delivered_quantity: 2, unit_price: 125.5 }],
    })
    saleId = sale.id
    const order = await api.post<{ id: number }>('/supply-chain/purchase-orders', {
      provider_id: provider.id,
      status: 'pending',
      payment_status: 'pending',
      items: [{ product_id: product.id, quantity: 3, unit_cost: 30 }],
    })
    orderId = order.id

    const afterSummary = await api.get<Summary>('/dashboard/summary')
    const afterTrend = await api.get<{ data: TrendPoint[] }>('/dashboard/sales-trend')
    const afterStatus = await api.get<{ data: StatusCount[] }>('/dashboard/order-status-distribution')
    const topProducts = await api.get<{ products: TopProduct[] }>('/dashboard/top-products', { limit: 100 })

    // Other specs run in parallel and delete their own seeded rows, so a
    // before/after delta over global aggregates is racy. This test's sale is
    // attributed exactly through top-products; the global totals only get
    // floors that its still-live sale and order guarantee.
    expect(afterSummary.total_sales_today).toBeGreaterThanOrEqual(251)
    expect(afterSummary.pending_payment_sales).toBeGreaterThanOrEqual(251)
    expect(afterSummary.pending_orders).toBeGreaterThanOrEqual(1)

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())
    expect(afterTrend.data).toHaveLength(7)
    expect(afterTrend.data.at(-1)!.date).toBe(today)
    expect(afterTrend.data.at(-1)!.sales_amount).toBeGreaterThanOrEqual(251)
    expect(afterTrend.data.at(-1)!.orders_cost).toBeGreaterThanOrEqual(90)

    const top = topProducts.products.find(item => item.product_id === product.id)
    expect(top).toBeTruthy()
    expect(top!.total_quantity_sold).toBe(2)
    expect(top!.total_sales_amount).toBe(251)

    const pendingAfter = afterStatus.data.find(row => row.status === 'pending')?.count ?? 0
    expect(pendingAfter).toBeGreaterThanOrEqual(1)
  } finally {
    if (orderId) await api.delete(`/supply-chain/purchase-orders/${orderId}`).catch(() => undefined)
    if (saleId) await api.delete(`/sales/${saleId}`).catch(() => undefined)
    if (productId) await api.delete(`/inventory/products/${productId}`).catch(() => undefined)
    if (clientId) await api.delete(`/sales/clients/${clientId}`).catch(() => undefined)
    if (providerId) await api.delete(`/supply-chain/providers/${providerId}`).catch(() => undefined)
    await api.dispose()
  }
})

test('la tarjeta de cuentas por cobrar lista los deudores con saldo en rojo', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  const api = await createApiClient()
  const suffix = uniqueSuffix()
  let saleId: number | undefined
  let productId: number | undefined
  let clientId: number | undefined

  try {
    const catalog = await seedCatalog(api, suffix)
    const product = await seedProduct(api, catalog, {
      name: `Producto deuda ${suffix}`,
      price: 10000,
      cost: 1000,
      stock_quantity: 100,
    })
    const client = await seedClient(api, suffix)
    productId = product.id
    clientId = client.id
    // 50 x 10.000 = 500.000 de deuda: por encima de cualquier otra corrida paralela
    const sale = await api.post<{ id: number }>('/sales', {
      amount_paid: 0,
      client_id: client.id,
      items: [{ product_id: product.id, quantity: 50, delivered_quantity: 50, unit_price: 10000 }],
    })
    saleId = sale.id

    await page.goto('/#/')
    await expect(page.getByRole('heading', { name: 'Cuentas por cobrar', exact: true })).toBeVisible()
    const row = page.locator('li').filter({ hasText: client.name })
    await expect(row).toBeVisible()
    await expect(row).toContainText('$ 500.000,00')
    const amountColor = await row
      .locator('span')
      .filter({ hasText: '$ ' })
      .evaluate(el => getComputedStyle(el).color)
    const destructive = await page.evaluate(() => {
      const probe = document.createElement('span')
      probe.style.color = 'var(--destructive-ink)'
      document.body.appendChild(probe)
      const color = getComputedStyle(probe).color
      probe.remove()
      return color
    })
    expect(amountColor).toBe(destructive)
    await expect(page.getByText('No se pudieron cargar los saldos por cobrar.')).toHaveCount(0)
    for (const title of ['Ventas de los últimos 7 días', 'Pedidos', 'Stock bajo', 'Top productos']) {
      await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
    }
    await expectNoHorizontalOverflow(page)

    await page.setViewportSize({ width: 390, height: 844 })
    await expectNoHorizontalOverflow(page)
  } finally {
    if (saleId) await api.delete(`/sales/${saleId}`).catch(() => undefined)
    if (productId) await api.delete(`/inventory/products/${productId}`).catch(() => undefined)
    if (clientId) await api.delete(`/sales/clients/${clientId}`).catch(() => undefined)
    await api.dispose()
  }
})

test('renderiza los KPIs y gráficos del dashboard en /#/', async ({ page }) => {
  await page.goto('/#/')
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(page.getByText('Ventas de hoy', { exact: true })).toBeVisible()
  await expect(page.getByText('Saldo por cobrar', { exact: true })).toBeVisible()
  await expect(page.getByText('Valor del inventario · a precio de venta', { exact: true })).toBeVisible()
  await expect(page.getByText('Ventas de los últimos 7 días')).toBeVisible()
  await expect(page.getByText('Top productos')).toBeVisible()
})

test.describe('banner de base de datos local', () => {
  test('desktop: publica su altura y el sidebar fijo queda debajo', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await mockHealth(page, 'sqlite')
    await page.goto('/#/')
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()

    const banner = page.getByRole('status').filter({ hasText: 'Modo local' })
    await expect(banner).toBeVisible()
    await expectBannerOffsetPublished(page)

    await expectChromeBelowBanner(page, page.locator('#app-sidebar'))
    await expectNoHorizontalOverflow(page)
  })

  test('mobile: publica su altura y el header fijo queda debajo', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await mockHealth(page, 'sqlite')
    await page.goto('/#/')
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()

    const banner = page.getByRole('status').filter({ hasText: 'Modo local' })
    await expect(banner).toBeVisible()
    await expectBannerOffsetPublished(page)

    await expectChromeBelowBanner(page, page.getByRole('banner'))
    await expectNoHorizontalOverflow(page)
  })

  test('postgres: no renderiza el banner ni define la variable', async ({ page }) => {
    await mockHealth(page, 'postgres')
    const healthResponse = page.waitForResponse(
      response => new URL(response.url()).pathname === '/healthz',
    )
    await page.goto('/#/')
    await healthResponse
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()

    await expect(page.getByRole('status').filter({ hasText: 'Modo local' })).toHaveCount(0)
    await expect.poll(() => bannerHeightVariable(page)).toBe('')
  })
})
