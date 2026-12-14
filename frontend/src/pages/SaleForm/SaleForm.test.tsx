import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SaleForm from './SaleForm'
import saleStyles from './SaleForm.module.css'
import formStyles from '../formPage.module.css'
import { formatDateTime } from '@/lib/utils'

const saleFormCss = import.meta.glob('./SaleForm.module.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})['./SaleForm.module.css']

const mocks = vi.hoisted(() => ({
  useSale: vi.fn(),
  createSale: vi.fn(),
  updateSale: vi.fn(),
  deleteSale: vi.fn(),
  addSaleItem: vi.fn(),
  updateSaleItem: vi.fn(),
  deleteSaleItem: vi.fn(),
  getSaleItems: vi.fn(),
  getSalePayments: vi.fn(),
  addSalePayment: vi.fn(),
  deleteSalePayment: vi.fn(),
  getClients: vi.fn(),
  createClient: vi.fn(),
  getClientPayment: vi.fn(),
  getProducts: vi.fn(),
}))

vi.mock('@/hooks/useSale', () => ({
  useSale: mocks.useSale,
}))

vi.mock('@/lib/api/sales', () => ({
  salesApi: {
    createSale: mocks.createSale,
    updateSale: mocks.updateSale,
    deleteSale: mocks.deleteSale,
    addSaleItem: mocks.addSaleItem,
    updateSaleItem: mocks.updateSaleItem,
    deleteSaleItem: mocks.deleteSaleItem,
    getSaleItems: mocks.getSaleItems,
    getSalePayments: mocks.getSalePayments,
    addSalePayment: mocks.addSalePayment,
    deleteSalePayment: mocks.deleteSalePayment,
  },
}))

vi.mock('@/lib/api/clients', () => ({
  clientsApi: {
    getClients: mocks.getClients,
    createClient: mocks.createClient,
    getClientPayment: mocks.getClientPayment,
  },
}))

vi.mock('@/lib/api/inventory', () => ({
  inventoryApi: {
    getProducts: mocks.getProducts,
  },
}))

function sale(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    total_amount: 20,
    debt_amount: 10,
    amount_paid: 10,
    payment_status: 'partial',
    delivery_status: 'pending',
    client_id: null,
    created_at: '2026-01-02T03:04:05Z',
    updated_at: null,
    created_by_id: 2,
    created_by: { id: 2, full_name: 'Ana Pérez', email: 'ana@example.com', is_active: true, is_superuser: false },
    client: null,
    ...overrides,
  }
}

function payment(overrides: Record<string, unknown> = {}) {
  return {
    id: 31,
    sale_id: 1,
    amount: 5.25,
    payment_method: 'cash',
    created_at: '2026-01-03T15:07:00Z',
    created_by_id: 2,
    created_by: { id: 2, full_name: 'Ana Pérez', email: 'ana@example.com', is_active: true, is_superuser: false },
    client_payment_id: null,
    ...overrides,
  }
}

function apiError(code: string) {
  return Object.assign(new Error(`Request failed with status code 409`), {
    isAxiosError: true,
    response: { status: 409, data: { code, detail: 'conflict' } },
  })
}

function saleItem(overrides: Record<string, unknown> = {}) {
  return {
    id: 11,
    sale_id: 1,
    product_id: 3,
    quantity: 2,
    delivered_quantity: 1,
    unit_price: 10,
    subtotal: 20,
    product_name: 'Martillo',
    product_sku: 'SKU-3',
    brand_name: 'Truper',
    material_name: 'Acero',
    category_name: 'Herramientas',
    product_category: 'Herramientas',
    product_brand: 'Truper',
    product_material: 'Acero',
    ...overrides,
  }
}

function product(overrides: Record<string, unknown> = {}) {
  return {
    id: 5,
    name: 'Taladro',
    sku: 'SKU-5',
    price: 50,
    sale_price: 50,
    stock_quantity: 3,
    category: { id: 1, code: 'HER', name: 'Herramientas' },
    brand: { id: 1, name: 'Truper' },
    material: { id: 1, name: 'Acero' },
    ...overrides,
  }
}

function renderSale(path = '/sales/1', state?: unknown) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[{ pathname: path, state }]}>
        <Routes>
          <Route path="/sales" element={<div>sales-list</div>} />
          <Route path="/sales/create" element={<SaleForm />} />
          <Route path="/sales/:id" element={<SaleForm />} />
          <Route path="/clients/:id" element={<div>client-detail</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function editButtons() {
  return screen.getAllByRole('button', { name: 'Editar' })
}

async function addProduct() {
  fireEvent.change(
    screen.getByPlaceholderText('Buscar producto por nombre o SKU...'),
    { target: { value: 'tal' } },
  )
  await waitFor(
    () => expect(mocks.getProducts).toHaveBeenCalledWith({ search: 'tal', skip: 0, limit: 8 }),
    { timeout: 2000 },
  )
  fireEvent.click(await screen.findByText('Taladro'))
}

async function selectClient() {
  mocks.getClients.mockResolvedValue({
    data: { items: [{ id: 7, name: 'Ana Cliente' }], has_next: false, skip: 0, limit: 10 },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Cliente: Sin cliente' }))
  fireEvent.click(await screen.findByRole('option', { name: 'Ana Cliente' }))
}

function cssBlock(css: string, marker: string): string {
  const start = css.indexOf(marker)
  if (start < 0) return ''
  let depth = 0
  for (let i = start; i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}') {
      depth--
      if (depth === 0) return css.slice(start, i + 1)
    }
  }
  return ''
}

describe('SaleForm payload wiring', () => {
  beforeEach(() => {
    mocks.useSale.mockReset().mockReturnValue({
      sale: sale(),
      saleItems: [saleItem()],
      payments: [],
      paymentsHasNext: false,
      paymentsLoading: false,
      paymentsFetching: false,
      paymentsError: null,
      loadMorePayments: vi.fn(),
      retryPayments: vi.fn(),
      isLoading: false,
      error: null,
    })
    mocks.updateSale.mockReset().mockResolvedValue({ data: sale() })
    mocks.deleteSale.mockReset().mockResolvedValue({ data: sale() })
    mocks.addSaleItem.mockReset().mockResolvedValue({ data: sale() })
    mocks.updateSaleItem.mockReset().mockResolvedValue({ data: sale() })
    mocks.deleteSaleItem.mockReset().mockResolvedValue({ data: sale() })
    mocks.getSalePayments.mockReset()
    mocks.addSalePayment.mockReset()
    mocks.deleteSalePayment.mockReset()
    mocks.getSaleItems.mockReset().mockResolvedValue({
      data: { items: [saleItem({ id: 12, product_id: 5 })], has_next: false, skip: 0, limit: 100 },
    })
    mocks.getProducts.mockReset().mockResolvedValue({ data: { items: [product()], has_next: false, skip: 0, limit: 8 } })
    mocks.getClients.mockReset().mockResolvedValue({ data: { items: [], has_next: false, skip: 0, limit: 10 } })
    mocks.createClient.mockReset()
  })

  it('renders the detail view when the sale creator is null', () => {
    mocks.useSale.mockReturnValue({
      sale: sale({ created_by: null }),
      saleItems: [saleItem()],
      payments: [],
      paymentsHasNext: false,
      paymentsLoading: false,
      paymentsFetching: false,
      paymentsError: null,
      loadMorePayments: vi.fn(),
      retryPayments: vi.fn(),
      isLoading: false,
      error: null,
    })
    renderSale()

    expect(screen.getByText('Registrado por')).toBeTruthy()
    expect(screen.getAllByText('Sin usuario').length).toBeGreaterThan(0)
    expect(screen.getByText('Martillo')).toBeTruthy()
  })

  it('sends only client_id when saving a fully paid anonymous sale', async () => {
    mocks.useSale.mockReturnValue({
      sale: sale({ debt_amount: 0, amount_paid: 20, payment_status: 'paid', client_id: null, client: null }),
      saleItems: [saleItem()],
      payments: [],
      paymentsHasNext: false,
      paymentsLoading: false,
      paymentsFetching: false,
      paymentsError: null,
      loadMorePayments: vi.fn(),
      retryPayments: vi.fn(),
      isLoading: false,
      error: null,
    })
    renderSale()
    fireEvent.click(editButtons()[1])

    fireEvent.click(screen.getByRole('button', { name: /Guardar/ }))

    await waitFor(() => expect(mocks.updateSale).toHaveBeenCalledWith(1, {
      client_id: null,
    }))
  })

  it('rejects clearing the client on an indebted sale inline', async () => {
    renderSale()
    fireEvent.click(editButtons()[1])

    fireEvent.click(screen.getByRole('button', { name: /Guardar/ }))

    expect(await screen.findByText('Una venta con saldo pendiente requiere un cliente.')).toBeTruthy()
    expect(mocks.updateSale).not.toHaveBeenCalled()
  })

  it('does not expose amount paid or payment method in sale edit mode', () => {
    renderSale()
    fireEvent.click(editButtons()[1])

    expect(document.getElementById('edit-amount-paid')).toBeNull()
    expect(screen.queryByText('Método pago')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Efectivo' })).toBeNull()
    expect(screen.getByText('Los pagos se registran con «Pagar».')).toBeTruthy()
  })

  it('sends only the documented fields when updating an item', async () => {
    renderSale()
    fireEvent.click(editButtons()[0])

    fireEvent.change(document.getElementById('item-11-quantity')!, { target: { value: '4' } })
    fireEvent.change(document.getElementById('item-11-delivered')!, { target: { value: '2' } })
    fireEvent.change(document.getElementById('item-11-price')!, { target: { value: '12.50' } })
    fireEvent.click(screen.getByTitle('Guardar cambios'))

    await waitFor(() => expect(mocks.updateSaleItem).toHaveBeenCalledWith(1, 11, {
      quantity: 4,
      delivered_quantity: 2,
      unit_price: 12.5,
    }))
  })

  it('deletes an item through the sale item endpoint', async () => {
    renderSale()
    fireEvent.click(editButtons()[0])

    fireEvent.click(screen.getByTitle('Eliminar ítem'))

    await waitFor(() => expect(mocks.deleteSaleItem).toHaveBeenCalledWith(1, 11))
  })

  it('names the item action buttons for assistive tech', () => {
    renderSale()
    fireEvent.click(editButtons()[0])

    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Eliminar ítem' })).toBeTruthy()
  })

  it('adds an item with product_id, quantity, delivered_quantity and unit_price', async () => {
    renderSale()
    fireEvent.click(editButtons()[0])

    fireEvent.change(
      screen.getByPlaceholderText('Agregar producto por nombre o SKU...'),
      { target: { value: 'tal' } },
    )

    await waitFor(
      () => expect(mocks.getProducts).toHaveBeenCalledWith({ search: 'tal', skip: 0, limit: 8 }),
      { timeout: 2000 },
    )
    fireEvent.click(await screen.findByText('Taladro'))

    const saveButtons = screen.getAllByTitle('Guardar cambios')
    fireEvent.click(saveButtons[saveButtons.length - 1])

    await waitFor(() => expect(mocks.addSaleItem).toHaveBeenCalledWith(1, {
      product_id: 5,
      quantity: 1,
      delivered_quantity: 1,
      unit_price: 50,
    }))
  })
})

describe('SaleForm payments', () => {
  function renderWithPayments(overrides: Record<string, unknown> = {}) {
    mocks.useSale.mockReturnValue({
      sale: sale(),
      saleItems: [saleItem()],
      payments: [payment()],
      paymentsHasNext: false,
      paymentsLoading: false,
      paymentsFetching: false,
      paymentsError: null,
      loadMorePayments: vi.fn(),
      retryPayments: vi.fn(),
      isLoading: false,
      error: null,
      ...overrides,
    })
    renderSale()
  }

  it('renders the payment history newest first with method, user and amount', () => {
    renderWithPayments()

    expect(screen.getByRole('button', { name: /^Pagar$/ })).toBeTruthy()
    expect(screen.getByText('Historial de pagos')).toBeTruthy()
    expect(screen.getByText('Fecha y hora')).toBeTruthy()
    expect(screen.getByText('Método')).toBeTruthy()
    expect(screen.getAllByText('Registrado por').length).toBeGreaterThan(0)
    expect(screen.getByText('Monto')).toBeTruthy()
    expect(screen.getByText('Efectivo')).toBeTruthy()
    expect(screen.getAllByText('Ana Pérez').length).toBeGreaterThan(0)
    expect(screen.getByText('$ 5,25')).toBeTruthy()
    expect(screen.getByText(formatDateTime(payment().created_at))).toBeTruthy()
    expect(screen.getByText('Fecha')).toBeTruthy()
    expect(screen.getByText(formatDateTime(sale().created_at))).toBeTruthy()
  })

  it('falls back for legacy payments without method or user', () => {
    renderWithPayments({
      payments: [payment({ payment_method: null, created_by_id: null, created_by: null })],
    })

    expect(screen.getByText('Sin especificar')).toBeTruthy()
    expect(screen.getByText('Sin usuario')).toBeTruthy()
  })

  it('shows the empty history with the Pagar hint', () => {
    renderWithPayments({ payments: [] })

    expect(screen.getByText('Sin pagos registrados')).toBeTruthy()
    expect(screen.getByText('Registra el primer pago con «Pagar».')).toBeTruthy()
  })

  it('registers a payment from the modal with the required method', async () => {
    renderWithPayments()

    fireEvent.click(screen.getByRole('button', { name: /^Pagar$/ }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    const amount = screen.getByLabelText('Monto del pago') as HTMLInputElement
    expect(amount.value).toBe('10.00')

    fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }))
    await waitFor(() => expect(screen.getByText('Selecciona un método de pago.')).toBeTruthy())
    expect(mocks.addSalePayment).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Método de pago' }))
    fireEvent.click(screen.getByRole('option', { name: 'Efectivo' }))
    mocks.addSalePayment.mockResolvedValueOnce({
      data: sale({ debt_amount: 0, amount_paid: 20, payment_status: 'paid' }),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }))

    await waitFor(() => expect(mocks.addSalePayment).toHaveBeenCalledWith(1, {
      amount: 10,
      payment_method: 'cash',
    }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Pago de $ 10,00 registrado. Saldo pendiente: $ 0,00.'))
  })

  it('rejects zero and above-debt amounts before calling the API', async () => {
    renderWithPayments()
    fireEvent.click(screen.getByRole('button', { name: /^Pagar$/ }))

    const amount = screen.getByLabelText('Monto del pago') as HTMLInputElement
    fireEvent.change(amount, { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }))
    await waitFor(() => expect(screen.getByText('Ingresa un monto mayor a 0.')).toBeTruthy())

    fireEvent.change(amount, { target: { value: '10.01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }))
    await waitFor(() => expect(screen.getByText(/no puede superar el saldo pendiente/)).toBeTruthy())

    expect(mocks.addSalePayment).not.toHaveBeenCalled()
  })

  it('loads older payments with Ver más', () => {
    const loadMorePayments = vi.fn()
    renderWithPayments({ paymentsHasNext: true, loadMorePayments })

    fireEvent.click(screen.getByRole('button', { name: 'Ver más' }))

    expect(loadMorePayments).toHaveBeenCalled()
  })

  it('keeps the history frame and retries after a load error', () => {
    const retryPayments = vi.fn()
    renderWithPayments({ payments: [], paymentsError: new Error('failed'), retryPayments })

    expect(screen.getByText('No se pudieron cargar los pagos.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(retryPayments).toHaveBeenCalled()
  })

  it('deletes a payment after a confirmation naming the resulting balance', async () => {
    renderWithPayments()
    mocks.deleteSalePayment.mockResolvedValueOnce({ data: sale({ debt_amount: 15.25, amount_paid: 4.75 }) })

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar pago de $ 5,25' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/Saldo resultante: \$ 15,25/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Eliminar' }))

    await waitFor(() => expect(mocks.deleteSalePayment).toHaveBeenCalledWith(1, 31))
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Pago eliminado. Saldo pendiente: $ 15,25.'))
  })

  it('names an unspecified method in the delete confirmation', () => {
    renderWithPayments({ payments: [payment({ payment_method: null })] })

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar pago de $ 5,25' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/Sin especificar/)).toBeTruthy()
  })

  it('names the originating payment on linked rows and leaves direct payments unchanged', () => {
    renderWithPayments({
      sale: sale({ client_id: 12, client: { id: 12, name: 'Ana Pérez' } }),
      payments: [payment(), payment({ id: 32, client_payment_id: 7 })],
    })

    expect(screen.getByText('Pago de deuda #7')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ver pago de deuda #7' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Eliminar pago de $ 5,25' })).toHaveLength(1)
  })

  it('opens the linked payment detail with the sale client', async () => {
    mocks.getClientPayment.mockReset().mockResolvedValue({
      data: {
        id: 7,
        client_id: 12,
        amount: 5.25,
        payment_method: 'cash',
        paid_at: '2026-01-03T15:07:00Z',
        reference: 'Transferencia 8891',
        note: null,
        created_at: '2026-01-03T15:07:00Z',
        created_by_id: 2,
        created_by: null,
        allocation_count: 1,
        allocations: [payment({ id: 32, client_payment_id: 7 })],
      },
    })
    renderWithPayments({
      sale: sale({ client_id: 12, client: { id: 12, name: 'Ana Pérez' } }),
      payments: [payment({ id: 32, client_payment_id: 7 })],
    })

    fireEvent.click(screen.getByRole('button', { name: 'Ver pago de deuda #7' }))

    await waitFor(() => expect(mocks.getClientPayment).toHaveBeenCalledWith(12, 7))
    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByText('Cliente')).toBeTruthy()
    expect(await within(dialog).findByText('Ana Pérez')).toBeTruthy()
    expect(await within(dialog).findByText('1 venta · $ 5,25')).toBeTruthy()
  })

  it('renders no action when a linked row has no client', () => {
    renderWithPayments({
      payments: [payment({ id: 32, client_payment_id: 7 })],
    })

    expect(screen.getByText('Pago de deuda #7')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Ver pago de deuda #7' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Eliminar pago de $ 5,25' })).toBeNull()
  })

  it('shows Spanish copy when a linked payment cannot be deleted', async () => {
    renderWithPayments()
    mocks.deleteSalePayment.mockRejectedValueOnce(apiError('PAYMENT_LINKED_TO_CLIENT_PAYMENT'))

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar pago de $ 5,25' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Eliminar' }))

    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toContain(
      'Este pago forma parte de un pago de deuda y no se puede eliminar.',
    ))
    expect(within(dialog).getByRole('button', { name: 'Eliminar' })).toBeTruthy()
  })

  it('shows Spanish copy when a sale with linked client payments cannot be deleted', async () => {
    renderWithPayments()
    mocks.deleteSale.mockRejectedValueOnce(apiError('SALE_HAS_CLIENT_PAYMENTS'))

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Eliminar' }))

    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toContain(
      'Esta venta tiene pagos de deuda asociados; no se puede eliminar.',
    ))
    expect(screen.queryByText('sales-list')).toBeNull()
    expect(screen.getByText('Historial de pagos')).toBeTruthy()
  })

  it('keeps the confirmation open and shows an error when deleting fails', async () => {
    renderWithPayments()
    mocks.deleteSalePayment.mockRejectedValueOnce(new Error('No se pudo eliminar el pago.'))

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar pago de $ 5,25' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Eliminar' }))

    await waitFor(() => expect(mocks.deleteSalePayment).toHaveBeenCalledWith(1, 31))
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toContain('No se pudo eliminar el pago.'))
    expect(within(dialog).getByRole('button', { name: 'Eliminar' })).toBeTruthy()
  })
})

describe('SaleForm items load error', () => {
  function renderWithItems(overrides: Record<string, unknown>) {
    mocks.useSale.mockReturnValue({
      sale: sale({ client: { id: 12, name: 'Ana Pérez' } }),
      saleItems: [],
      payments: [],
      paymentsHasNext: false,
      paymentsLoading: false,
      paymentsFetching: false,
      paymentsError: null,
      loadMorePayments: vi.fn(),
      retryPayments: vi.fn(),
      isLoading: false,
      error: null,
      ...overrides,
    })
    renderSale()
  }

  it('keeps the sale detail and retries only the failed items request', () => {
    const retryItems = vi.fn()
    const retrySale = vi.fn()
    renderWithItems({ itemsError: new Error('failed'), retryItems, retrySale })

    expect(screen.getByRole('alert').textContent).toContain('No se pudieron cargar los productos.')
    expect(screen.queryByText('Sin productos registrados')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Ana Pérez' })).toBeTruthy()
    expect(screen.getByText('Historial de pagos')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(retryItems).toHaveBeenCalledTimes(1)
    expect(retrySale).not.toHaveBeenCalled()
  })

  it('still shows the empty state when the items request succeeds empty', () => {
    renderWithItems({})

    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText('Sin productos registrados')).toBeTruthy()
  })
})

describe('SaleForm create payload', () => {
  it('submits the create payload without payment_status or unknown fields', async () => {
    mocks.useSale.mockReturnValue({ sale: null, saleItems: [], isLoading: false, error: null })
    mocks.createSale.mockReset().mockResolvedValue({ data: sale() })
    renderSale('/sales/create')

    fireEvent.change(
      screen.getByPlaceholderText('Buscar producto por nombre o SKU...'),
      { target: { value: 'tal' } },
    )
    await waitFor(
      () => expect(mocks.getProducts).toHaveBeenCalledWith({ search: 'tal', skip: 0, limit: 8 }),
      { timeout: 2000 },
    )
    fireEvent.click(await screen.findByText('Taladro'))
    await selectClient()
    fireEvent.click(screen.getByRole('button', { name: /Guardar Venta/ }))

    await waitFor(() => expect(mocks.createSale).toHaveBeenCalledTimes(1))
    const payload = mocks.createSale.mock.calls[0][0] as Record<string, unknown>
    expect(payload).not.toHaveProperty('payment_status')
    expect(Object.keys(payload)).toEqual(['payment_method', 'amount_paid', 'client_id', 'items'])
    expect(payload).toEqual({
      payment_method: null,
      amount_paid: 0,
      client_id: 7,
      items: [{ product_id: 5, quantity: 1, delivered_quantity: 1, unit_price: 50 }],
    })
  })

  it('always shows the payment method and keeps the payload null at amount zero', async () => {
    mocks.useSale.mockReturnValue({ sale: null, saleItems: [], isLoading: false, error: null })
    mocks.createSale.mockReset().mockResolvedValue({ data: sale() })
    renderSale('/sales/create')

    expect(screen.getByText('Método de pago')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Método de pago' }) as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByRole('button', { name: /Guardar Venta/ }) as HTMLButtonElement).disabled).toBe(false)

    await addProduct()
    await selectClient()

    fireEvent.click(screen.getByRole('button', { name: /Guardar Venta/ }))

    await waitFor(() => expect(mocks.createSale).toHaveBeenCalledTimes(1))
    const payload = mocks.createSale.mock.calls[0][0] as Record<string, unknown>
    expect(payload.payment_method).toBeNull()
    expect(payload.amount_paid).toBe(0)
    expect(payload.client_id).toBe(7)
  })

  it('shows the amount paid before the payment method', () => {
    mocks.useSale.mockReturnValue({ sale: null, saleItems: [], isLoading: false, error: null })
    renderSale('/sales/create')

    const amount = screen.getByText('Monto pagado')
    const method = screen.getByText('Método de pago')
    expect(amount.compareDocumentPosition(method) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows the local payment status with no manual dropdown', async () => {
    mocks.useSale.mockReturnValue({ sale: null, saleItems: [], isLoading: false, error: null })
    renderSale('/sales/create')

    expect(screen.getByText(/Se calcula al guardar\./)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Pendiente' })).toBeNull()

    await addProduct()
    fireEvent.change(document.getElementById('create-amount-paid')!, { target: { value: '50' } })

    await waitFor(() => expect(screen.getByText('Pagado')).toBeTruthy())
  })

  it('shows the delivered-over-quantity error next to the field', async () => {
    mocks.useSale.mockReturnValue({ sale: null, saleItems: [], isLoading: false, error: null })
    renderSale('/sales/create')

    await addProduct()

    fireEvent.change(document.getElementById('create-item-5-delivered')!, { target: { value: '2' } })

    expect(screen.getByText('máx. 1')).toBeTruthy()
    expect((screen.getByRole('button', { name: /Guardar Venta/ }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('selects on focus, normalizes on blur and restores item defaults', async () => {
    mocks.useSale.mockReturnValue({ sale: null, saleItems: [], isLoading: false, error: null })
    renderSale('/sales/create')
    await addProduct()

    const quantity = document.getElementById('create-item-5-quantity') as HTMLInputElement
    const delivered = document.getElementById('create-item-5-delivered') as HTMLInputElement
    const price = document.getElementById('create-item-5-price') as HTMLInputElement
    const amount = document.getElementById('create-amount-paid') as HTMLInputElement

    expect(quantity.value).toBe('1')
    fireEvent.focus(quantity)
    expect(quantity.selectionStart).toBe(0)
    expect(quantity.selectionEnd).toBe(1)

    fireEvent.change(delivered, { target: { value: '03' } })
    fireEvent.blur(delivered)
    expect(delivered.value).toBe('3')

    fireEvent.change(delivered, { target: { value: '' } })
    fireEvent.blur(delivered)
    expect(delivered.value).toBe('0')

    fireEvent.change(price, { target: { value: '' } })
    fireEvent.blur(price)
    expect(price.value).toBe('')

    fireEvent.change(amount, { target: { value: '05.50' } })
    fireEvent.blur(amount)
    expect(amount.value).toBe('5.5')

    fireEvent.change(quantity, { target: { value: '' } })
    fireEvent.blur(quantity)
    expect(quantity.value).toBe('1')
  })

  it('shows the empty-sale error inline and moves focus to the product search', () => {
    mocks.useSale.mockReturnValue({ sale: null, saleItems: [], isLoading: false, error: null })
    renderSale('/sales/create')

    fireEvent.click(screen.getByRole('button', { name: /Guardar Venta/ }))

    const error = screen.getByText('Agrega al menos un producto a la venta.')
    expect(error).toBeTruthy()
    expect(document.getElementById('sale-product-search')).toBe(document.activeElement)
    expect(mocks.createSale).not.toHaveBeenCalled()
  })
})

describe('SaleForm create validation focus', () => {
  beforeEach(() => {
    mocks.useSale.mockReturnValue({ sale: null, saleItems: [], isLoading: false, error: null })
    mocks.createSale.mockReset().mockResolvedValue({ data: sale() })
  })

  it('focuses the delivered quantity of the offending item', async () => {
    renderSale('/sales/create')
    await addProduct()

    fireEvent.change(document.getElementById('create-item-5-delivered')!, { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: /Guardar Venta/ }))

    expect(document.getElementById('create-item-5-delivered')).toBe(document.activeElement)
    expect(screen.getByText('máx. 1')).toBeTruthy()
    expect(mocks.createSale).not.toHaveBeenCalled()
  })

  it('focuses the amount paid when it exceeds the total', async () => {
    renderSale('/sales/create')
    await addProduct()

    fireEvent.change(document.getElementById('create-amount-paid')!, { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: /Guardar Venta/ }))

    expect(document.getElementById('create-amount-paid')).toBe(document.activeElement)
    expect(screen.getByText('máx. $ 50.00')).toBeTruthy()
    expect(mocks.createSale).not.toHaveBeenCalled()
  })

  it('focuses the payment method when the amount is positive and no method is chosen', async () => {
    renderSale('/sales/create')
    await addProduct()

    fireEvent.change(document.getElementById('create-amount-paid')!, { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: /Guardar Venta/ }))

    expect(screen.getByRole('button', { name: 'Método de pago' })).toBe(document.activeElement)
    expect(screen.getByText('Selecciona un método de pago.')).toBeTruthy()
    expect(mocks.createSale).not.toHaveBeenCalled()
  })
})

describe('SaleForm create layout', () => {
  beforeEach(() => {
    mocks.useSale.mockReturnValue({ sale: null, saleItems: [], isLoading: false, error: null })
  })

  it('renders a single save button in the rail', () => {
    const { container } = renderSale('/sales/create')

    expect(screen.getAllByRole('button', { name: /Guardar Venta/ })).toHaveLength(1)
    const save = screen.getByRole('button', { name: /Guardar Venta/ })
    expect(container.querySelector(`.${saleStyles.saleGrid}`)).toBeTruthy()
    expect(save.closest(`.${formStyles.rightColumn}`)).toBeTruthy()
  })

  it('exposes the amount paid input as a textbox named Monto pagado', () => {
    renderSale('/sales/create')

    expect(screen.getByRole('textbox', { name: 'Monto pagado' })).toBe(
      document.getElementById('create-amount-paid'),
    )
  })

  it('announces the receipt total through a live region', () => {
    const { container } = renderSale('/sales/create')

    const total = container.querySelector('[aria-live="polite"]')
    expect(total).toBeTruthy()
    expect(total!.textContent).toBe('$ 0,00')
    expect(total!.parentElement!.className).toContain(saleStyles.receiptTotal)
  })

  it('keeps the rail at least 320px wide and stacks the receipt total', () => {
    expect(cssBlock(saleFormCss, '@media (min-width: 1024px)')).toContain(
      'grid-template-columns: minmax(0, 1fr) 320px;',
    )
    expect(cssBlock(saleFormCss, '@media (min-width: 1280px)')).toContain(
      'grid-template-columns: minmax(0, 1fr) 360px;',
    )

    const total = cssBlock(saleFormCss, '.receiptTotal {')
    expect(total).toContain('flex-direction: column;')
    expect(total).toContain('align-items: flex-end;')
  })
})

describe('SaleForm edit layout', () => {
  beforeEach(() => {
    mocks.useSale.mockReturnValue({
      sale: sale(),
      saleItems: [saleItem()],
      payments: [],
      paymentsHasNext: false,
      paymentsLoading: false,
      paymentsFetching: false,
      paymentsError: null,
      loadMorePayments: vi.fn(),
      retryPayments: vi.fn(),
      isLoading: false,
      error: null,
    })
  })

  it('drops the duplicated payment status and amount rows from the details card', () => {
    renderSale()

    expect(screen.queryByText('Estado pago')).toBeNull()
    expect(screen.queryByText('Monto pagado')).toBeNull()
  })

  it('shows the paid amount and the balance in the receipt', () => {
    renderSale()

    expect(screen.getByText('Pagado')).toBeTruthy()
    expect(screen.getByText('Saldo')).toBeTruthy()
    expect(screen.queryByText('Deuda')).toBeNull()
  })
})

describe('SaleForm combobox accessibility', () => {
  beforeEach(() => {
    mocks.useSale.mockReturnValue({ sale: null, saleItems: [], isLoading: false, error: null })
    mocks.getProducts.mockReset().mockResolvedValue({ data: { items: [product()], has_next: false, skip: 0, limit: 8 } })
  })

  it('moves aria-activedescendant and focus styling with the arrow keys', async () => {
    renderSale('/sales/create')

    const input = screen.getByRole('combobox', { name: 'Buscar producto' })
    fireEvent.change(input, { target: { value: 'tal' } })
    const option = await screen.findByRole('option', { name: /Taladro/ })
    expect(option.id).toBe('sale-product-option-0')
    expect(option.getAttribute('aria-selected')).toBe('false')
    expect(input.getAttribute('aria-activedescendant')).toBeNull()

    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input.getAttribute('aria-activedescendant')).toBe('sale-product-option-0')
    expect(option.className).toContain(saleStyles.productOptionFocused)

    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input.getAttribute('aria-expanded')).toBe('false')
    expect(input.getAttribute('aria-activedescendant')).toBeNull()

    fireEvent.change(input, { target: { value: 'tala' } })
    const reopened = await screen.findByRole('option', { name: /Taladro/ })
    expect(reopened.className).not.toContain(saleStyles.productOptionFocused)
  })

  it('keeps the listbox options out of the tab order', async () => {
    renderSale('/sales/create')

    fireEvent.change(screen.getByRole('combobox', { name: 'Buscar producto' }), { target: { value: 'tal' } })
    const option = await screen.findByRole('option', { name: /Taladro/ })

    expect(option.getAttribute('tabindex')).toBe('-1')
  })

  it('formats the discard modal total with the locale currency', async () => {
    renderSale('/sales/create')
    await addProduct()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(within(screen.getByRole('dialog')).getByText(/\$ 50,00/)).toBeTruthy()
  })
})

describe('SaleForm return navigation', () => {
  beforeEach(() => {
    mocks.useSale.mockReset().mockReturnValue({
      sale: sale(),
      saleItems: [saleItem()],
      payments: [],
      paymentsHasNext: false,
      paymentsLoading: false,
      paymentsFetching: false,
      paymentsError: null,
      loadMorePayments: vi.fn(),
      retryPayments: vi.fn(),
      isLoading: false,
      error: null,
    })
  })

  it('returns to the origin route from the back button', async () => {
    renderSale('/sales/1', { from: '/clients/12' })

    fireEvent.click(screen.getByTitle('Volver'))

    expect(await screen.findByText('client-detail')).toBeTruthy()
  })

  it('returns to the sales list when there is no origin', async () => {
    renderSale('/sales/1')

    fireEvent.click(screen.getByTitle('Volver a ventas'))

    expect(await screen.findByText('sales-list')).toBeTruthy()
  })

  it('returns to the origin when cancelling a new sale', async () => {
    mocks.useSale.mockReturnValue({ sale: null, saleItems: [], isLoading: false, error: null })
    renderSale('/sales/create', { from: '/clients/12' })

    fireEvent.click(screen.getByTitle('Volver'))

    expect(await screen.findByText('client-detail')).toBeTruthy()
  })
})
