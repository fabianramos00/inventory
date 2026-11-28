import { expect, test, type Locator, type Page } from './fixtures'
import {
  AUTH_FILE,
  createApiClient,
  seedCatalog,
  seedClient,
  seedProduct,
  uniqueSuffix,
  type Sale,
} from './helpers'

test.use({ storageState: AUTH_FILE })

// The rule is shared by every modal: 12px below the title block, a 1px rule,
// then 20px to the first content block. The header is the nearest ancestor of
// the title that owns the close button, independent of CSS-module class names.
function modalHeader(dialog: Locator) {
  return dialog.locator('h2').locator('xpath=ancestor::*[.//button[@aria-label="Cerrar"]][1]')
}

async function expectHeaderRule(dialog: Locator) {
  const header = modalHeader(dialog)
  await expect(header).toHaveCSS('padding-bottom', '12px')
  await expect(header).toHaveCSS('margin-bottom', '20px')
  await expect(header).toHaveCSS('align-items', 'flex-start')
}

async function expectSubline(dialog: Locator) {
  const subline = modalHeader(dialog).locator('p')
  await expect(subline).toHaveCSS('margin-top', '4px')
  await expect(subline).toHaveCSS('line-height', '18px')
}

async function waitForModalAnimation(dialog: Locator) {
  await dialog.evaluate(async el => {
    await Promise.all(
      el.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => undefined)),
    )
  })
}

async function openClientPaymentModal(page: Page, clientId: number) {
  await page.goto(`/#/clients/${clientId}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'Pagar deuda' }).click()
  const dialog = page.getByRole('dialog', { name: 'Registrar pago' })
  await expect(dialog).toBeVisible()
  return dialog
}

test('todos los modales comparten la regla de cabecera', async ({ page }) => {
  const api = await createApiClient()
  const suffix = uniqueSuffix()
  let saleId: number | undefined
  let productId: number | undefined

  try {
    const catalog = await seedCatalog(api, suffix)
    const product = await seedProduct(api, catalog, {
      name: `Producto cabecera ${suffix}`,
      price: 150,
      cost: 60,
      stock_quantity: 5,
    })
    productId = product.id
    const client = await seedClient(api, suffix)
    const sale = await api.post<Sale>('/sales', {
      amount_paid: 50,
      payment_method: 'cash',
      client_id: client.id,
      items: [{ product_id: product.id, quantity: 1, delivered_quantity: 0, unit_price: 150 }],
    })
    saleId = sale.id
    await api.post(`/sales/clients/${client.id}/payments`, { amount: 25, payment_method: 'cash' })

    await page.setViewportSize({ width: 1280, height: 800 })

    const paymentDialog = await openClientPaymentModal(page, client.id)
    await expectHeaderRule(paymentDialog)
    await expectSubline(paymentDialog)
    await page.keyboard.press('Escape')
    await expect(paymentDialog).toHaveCount(0)

    await page.goto(`/#/clients/${client.id}`)
    await page.getByRole('button', { name: /^Ver detalle del pago/ }).first().click()
    const detailDialog = page.getByRole('dialog')
    await expect(detailDialog).toBeVisible()
    await expectHeaderRule(detailDialog)
    await expectSubline(detailDialog)
    await page.keyboard.press('Escape')
    await expect(detailDialog).toHaveCount(0)

    await page.goto('/#/clients')
    await page.getByRole('button', { name: /Nuevo Cliente/ }).click()
    const createDialog = page.getByRole('dialog', { name: 'Crear Nuevo Cliente' })
    await expect(createDialog).toBeVisible()
    await expectHeaderRule(createDialog)
    await page.keyboard.press('Escape')
    await expect(createDialog).toHaveCount(0)

    await page.getByTitle('Eliminar').first().click()
    const deleteDialog = page.getByRole('dialog', { name: 'Eliminar Cliente' })
    await expect(deleteDialog).toBeVisible()
    await expectHeaderRule(deleteDialog)
    await page.keyboard.press('Escape')
    await expect(deleteDialog).toHaveCount(0)

    await page.goto(`/#/sales/${sale.id}`)
    await page.getByRole('button', { name: /^Pagar$/ }).click()
    const salePaymentDialog = page.getByRole('dialog', { name: 'Registrar pago' })
    await expect(salePaymentDialog).toBeVisible()
    await expectHeaderRule(salePaymentDialog)
    await expectSubline(salePaymentDialog)
    await page.keyboard.press('Escape')
    await expect(salePaymentDialog).toHaveCount(0)

    await page.goto('/#/sales/create')
    await page.getByLabel('Buscar producto').fill(product.name)
    await page.getByRole('option', { name: new RegExp(product.name) }).first().click()
    await page.getByTitle('Volver a ventas').click()
    const discardDialog = page.getByRole('dialog', { name: '¿Descartar la venta?' })
    await expect(discardDialog).toBeVisible()
    await expectHeaderRule(discardDialog)
    await expect(discardDialog.locator('#discard-changes-body')).toHaveCSS('padding-top', '0px')
  } finally {
    if (saleId) await api.delete(`/sales/${saleId}`).catch(() => undefined)
    if (productId) await api.delete(`/inventory/products/${productId}`).catch(() => undefined)
    await api.dispose()
  }
})

test('el modal de pago de cliente cabe en la ventana y desplaza su contenido', async ({ page }) => {
  const api = await createApiClient()
  const suffix = uniqueSuffix()
  let saleId: number | undefined
  let productId: number | undefined

  try {
    const catalog = await seedCatalog(api, suffix)
    const product = await seedProduct(api, catalog, {
      name: `Producto recorte ${suffix}`,
      price: 150,
      cost: 60,
      stock_quantity: 5,
    })
    productId = product.id
    const client = await seedClient(api, suffix)
    const sale = await api.post<Sale>('/sales', {
      amount_paid: 0,
      client_id: client.id,
      items: [{ product_id: product.id, quantity: 1, delivered_quantity: 0, unit_price: 150 }],
    })
    saleId = sale.id

    for (const viewport of [
      { width: 1024, height: 700 },
      { width: 375, height: 667 },
    ]) {
      await page.setViewportSize(viewport)
      const dialog = await openClientPaymentModal(page, client.id)
      await waitForModalAnimation(dialog)

      await expect(dialog).toHaveCSS('overflow-y', 'auto')
      const box = await dialog.boundingBox()
      expect(box).not.toBeNull()
      expect(box!.y).toBeGreaterThanOrEqual(0)
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 0.5)

      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    }
  } finally {
    if (saleId) await api.delete(`/sales/${saleId}`).catch(() => undefined)
    if (productId) await api.delete(`/inventory/products/${productId}`).catch(() => undefined)
    await api.dispose()
  }
})
