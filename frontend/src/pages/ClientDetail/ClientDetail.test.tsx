import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ClientDetail from './ClientDetail'
import { formatCurrency, formatDateTime } from '@/lib/utils'

const dataTableCss = import.meta.glob('../../components/DataTable/DataTable.module.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})['../../components/DataTable/DataTable.module.css'] as string

const clientDetailCss = import.meta.glob('./ClientDetail.module.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})['./ClientDetail.module.css'] as string

const mocks = vi.hoisted(() => ({
  useClient: vi.fn(),
  useSales: vi.fn(),
  useClientPayments: vi.fn(),
  useClientPaymentDetail: vi.fn(),
  updateClient: vi.fn(),
}))

vi.mock('@/hooks/useClient', () => ({ useClient: mocks.useClient }))
vi.mock('@/hooks/useSales', () => ({ useSales: mocks.useSales }))
vi.mock('@/hooks/useClientPayments', () => ({
  useClientPayments: mocks.useClientPayments,
  useClientPaymentDetail: mocks.useClientPaymentDetail,
}))
vi.mock('@/lib/api/clients', () => ({
  clientsApi: { updateClient: mocks.updateClient },
}))

function client(debt = 150.5, overrides: Record<string, unknown> = {}) {
  return {
    id: 12,
    name: 'Ana Pérez',
    identity_card: '1020304050',
    email: 'ana@example.com',
    phone: '3001234567',
    debt_amount: debt,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: null,
    ...overrides,
  }
}

function sale(overrides: Record<string, unknown> = {}) {
  return {
    id: 41,
    total_amount: 120,
    amount_paid: 20,
    debt_amount: 100,
    payment_status: 'partial',
    delivery_status: 'pending',
    client_id: 12,
    created_at: '2026-01-02T03:04:05Z',
    updated_at: null,
    created_by_id: 1,
    created_by: null,
    client: null,
    ...overrides,
  }
}

function defaultSales(overrides: Record<string, unknown> = {}) {
  return {
    sales: [],
    hasNext: false,
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
    ...overrides,
  }
}

function clientPayment(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    client_id: 12,
    amount: 150,
    payment_method: 'cash',
    paid_at: '2026-01-03T15:07:00Z',
    reference: 'Transferencia 8891',
    note: null,
    created_at: '2026-01-03T15:07:00Z',
    created_by_id: 2,
    created_by: { id: 2, full_name: 'Ana Pérez', email: 'ana@example.com', is_active: true, is_superuser: false },
    allocation_count: 2,
    ...overrides,
  }
}

function paymentAllocation(overrides: Record<string, unknown> = {}) {
  return {
    id: 31,
    sale_id: 41,
    amount: 100,
    payment_method: 'cash',
    created_at: '2026-01-03T15:07:00Z',
    created_by_id: 2,
    created_by: { id: 2, full_name: 'Ana Pérez', email: 'ana@example.com', is_active: true, is_superuser: false },
    client_payment_id: 7,
    ...overrides,
  }
}

function defaultPayments(overrides: Record<string, unknown> = {}) {
  return {
    payments: [],
    hasNext: false,
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
    ...overrides,
  }
}

function SaleRoute() {
  const location = useLocation()
  return (
    <div>
      <span>sale-detail</span>
      <span data-testid="sale-from">{(location.state as { from?: string } | null)?.from}</span>
    </div>
  )
}

function renderDetail() {
  return render(
    <MemoryRouter initialEntries={['/clients/12']}>
      <Routes>
        <Route path="/clients" element={<div>clients-list</div>} />
        <Route path="/clients/:id" element={<ClientDetail />} />
        <Route path="/sales/:id" element={<SaleRoute />} />
      </Routes>
    </MemoryRouter>,
  )
}

function setup(
  clientValue = client(),
  salesValue = defaultSales(),
  paymentsValue = defaultPayments(),
) {
  mocks.useClient.mockReturnValue({
    client: clientValue,
    isLoading: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
    invalidate: vi.fn(),
    paymentMutation: { mutateAsync: vi.fn() },
  })
  mocks.useSales.mockReturnValue(salesValue)
  mocks.useClientPayments.mockReturnValue(paymentsValue)
  mocks.useClientPaymentDetail.mockReturnValue({
    payment: null,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  })
  mocks.updateClient.mockReset()
}

function lastSalesParam() {
  const calls = mocks.useSales.mock.calls
  return calls[calls.length - 1][0] as {
    page: number
    filters: Record<string, unknown>
  }
}

function lastPaymentsPage() {
  const calls = mocks.useClientPayments.mock.calls
  return calls[calls.length - 1][1] as number
}

function payWithCash() {
  fireEvent.click(screen.getByRole('button', { name: /Pagar deuda/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Método de pago' }))
  fireEvent.click(screen.getByRole('option', { name: 'Efectivo' }))
  fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }))
}

describe('ClientDetail', () => {
  beforeEach(() => {
    mocks.useClient.mockReset()
    mocks.useSales.mockReset()
    mocks.useClientPayments.mockReset()
    mocks.useClientPaymentDetail.mockReset()
    setup()
  })

  it('places the back control inside the identity card and names both sections', () => {
    setup(client(), defaultSales({ sales: [sale()] }), defaultPayments({ payments: [clientPayment()] }))
    renderDetail()

    const identity = screen.getByRole('heading', { name: 'Ana Pérez' }).closest('section')
    expect(identity).not.toBeNull()
    expect(within(identity as HTMLElement).getByRole('button', { name: /Volver a clientes/ })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Ventas del cliente' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Historial de pagos' })).toBeTruthy()
  })

  it('shows the Clientes / Cliente breadcrumb with only the leaf marked as current', () => {
    renderDetail()

    const breadcrumb = screen.getByRole('navigation', { name: 'Migas de pan' })
    expect(within(breadcrumb).getByText('Clientes')).toBeTruthy()
    const active = within(breadcrumb).getByText('Cliente')
    expect(active.getAttribute('aria-current')).toBe('page')
    expect(within(breadcrumb).getByText('Clientes').getAttribute('aria-current')).toBeNull()
    expect(breadcrumb.querySelector('[aria-hidden="true"]')?.textContent).toBe('/')
  })

  it('shows the header, contact data and debt in red, or Sin deuda at zero', () => {
    const { unmount } = renderDetail()

    expect(screen.getByRole('heading', { name: 'Ana Pérez' })).toBeTruthy()
    expect(screen.getByText('CC 1020304050')).toBeTruthy()
    expect(screen.getByText('ana@example.com')).toBeTruthy()
    expect(screen.getByText('3001234567')).toBeTruthy()
    expect(screen.getByText('Saldo pendiente')).toBeTruthy()
    expect(screen.getByText(formatCurrency(150.5)).className).toContain('debtAmount')
    expect(screen.getByRole('button', { name: /Pagar deuda/ })).toBeTruthy()

    unmount()
    setup(client(0))
    renderDetail()

    expect(screen.getByText('Sin deuda')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Pagar deuda/ })).toBeNull()
  })

  it('groups the balance and actions in one right-hand rail', () => {
    const { unmount } = renderDetail()

    const rail = screen.getByText('Saldo pendiente').parentElement as HTMLElement
    expect(within(rail).getByText(formatCurrency(150.5))).toBeTruthy()
    expect(within(rail).getByRole('button', { name: /Editar cliente/ })).toBeTruthy()
    expect(within(rail).getByRole('button', { name: /Pagar deuda/ })).toBeTruthy()

    unmount()
    setup(client(0))
    renderDetail()

    const settledRail = screen.getByText('Saldo pendiente').parentElement as HTMLElement
    expect(within(settledRail).getByText('Sin deuda')).toBeTruthy()
    expect(within(settledRail).getByRole('button', { name: /Editar cliente/ })).toBeTruthy()
    expect(within(settledRail).queryByRole('button', { name: /Pagar deuda/ })).toBeNull()
    // The primary's slot stays reserved so the edit button does not move.
    const placeholder = settledRail.querySelector('[aria-hidden="true"].btn-primary')
    expect(placeholder?.textContent).toContain('Pagar deuda')
  })

  it('declares the two-column rail at 1024px and the single column below it', () => {
    expect(clientDetailCss).toContain('@media (min-width: 1024px)')
    expect(clientDetailCss).toContain('grid-template-columns: minmax(0, 1fr) max-content')
    expect(clientDetailCss).toContain('@media (max-width: 767px)')
    expect(clientDetailCss).toContain('.headerActions button')
  })

  it('renders the sales columns and forwards each filter with client_id', async () => {
    setup(client(), defaultSales({ sales: [sale()] }))
    renderDetail()

    for (const heading of ['Venta', 'Fecha', 'Total', 'Pagado', 'Saldo', 'Estado pago', 'Estado entrega', 'Acciones']) {
      expect(screen.getByRole('columnheader', { name: heading })).toBeTruthy()
    }
    expect(screen.getByRole('columnheader', { name: 'Acciones' }).classList.contains('num')).toBe(true)
    const identity = screen.getByRole('button', { name: 'Ver venta #41' })
    expect(identity.textContent).toBe('#41')
    expect(screen.getAllByRole('button', { name: 'Ver venta #41' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Abrir venta #41' })).toHaveLength(1)
    expect(screen.getByText(formatDateTime('2026-01-02T03:04:05Z'))).toBeTruthy()
    expect(screen.getByText(formatCurrency(120))).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Estado de pago/ }))
    fireEvent.click(screen.getByRole('option', { name: 'Parcial' }))
    await waitFor(() => expect(lastSalesParam().filters.payment_status).toBe('partial'))

    fireEvent.click(screen.getByRole('button', { name: /Estado de entrega/ }))
    fireEvent.click(screen.getByRole('option', { name: 'Entregado' }))
    await waitFor(() => expect(lastSalesParam().filters.delivery_status).toBe('delivered'))

    fireEvent.change(screen.getAllByLabelText('Desde día')[0], { target: { value: '02' } })
    fireEvent.change(screen.getAllByLabelText('Desde mes')[0], { target: { value: '01' } })
    fireEvent.change(screen.getAllByLabelText('Desde año')[0], { target: { value: '2026' } })
    await waitFor(() => expect(lastSalesParam().filters.start_date).toBe('2026-01-02'))

    fireEvent.change(screen.getAllByLabelText('Hasta día')[0], { target: { value: '05' } })
    fireEvent.change(screen.getAllByLabelText('Hasta mes')[0], { target: { value: '01' } })
    fireEvent.change(screen.getAllByLabelText('Hasta año')[0], { target: { value: '2026' } })
    await waitFor(() => expect(lastSalesParam().filters.end_date).toBe('2026-01-05'))

    const filters = lastSalesParam().filters
    expect(filters.client_id).toBe(12)
    expect(filters.payment_status).toBe('partial')
    expect(filters.delivery_status).toBe('delivered')

    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }))
    await waitFor(() => {
      const cleared = lastSalesParam()
      expect(cleared.page).toBe(1)
      expect(cleared.filters.payment_status).toBe('')
      expect(cleared.filters.delivery_status).toBe('')
      expect(cleared.filters.start_date).toBe('')
      expect(cleared.filters.end_date).toBe('')
    })
  })

  it('pages through client sales', async () => {
    setup(client(), defaultSales({ sales: [sale()], hasNext: true }))
    renderDetail()

    fireEvent.click(screen.getByRole('button', { name: 'Ir a página siguiente' }))

    await waitFor(() => expect(lastSalesParam().page).toBe(2))
  })

  it('opens sale detail from the row action and from the identity link', async () => {
    setup(client(), defaultSales({ sales: [sale()] }))
    const { unmount } = renderDetail()

    fireEvent.click(screen.getByRole('button', { name: 'Abrir venta #41' }))
    expect(await screen.findByText('sale-detail')).toBeTruthy()
    expect(screen.getByTestId('sale-from').textContent).toBe('/clients/12')

    unmount()
    setup(client(), defaultSales({ sales: [sale()] }))
    renderDetail()

    fireEvent.click(screen.getByRole('button', { name: 'Ver venta #41' }))
    expect(await screen.findByText('sale-detail')).toBeTruthy()
    expect(screen.getByTestId('sale-from').textContent).toBe('/clients/12')
  })

  it('submits a client payment and announces success', async () => {
    const mutateAsync = vi.fn().mockResolvedValue({
      data: { client_id: 12, amount: 150, remaining_debt: 0, allocations: [] },
    })
    mocks.useClient.mockReturnValue({
      client: client(),
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
      invalidate: vi.fn(),
      paymentMutation: { mutateAsync },
    })
    renderDetail()

    fireEvent.click(screen.getByRole('button', { name: /Pagar deuda/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Método de pago' }))
    fireEvent.click(screen.getByRole('option', { name: 'Efectivo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }))

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ amount: 150.5, payment_method: 'cash' }))
    expect(await screen.findByText(/Pago registrado\./)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar notificación' }))
    expect(screen.queryByText(/Pago registrado\./)).toBeNull()
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Editar cliente' }))
    })
  })

  it('auto-dismisses the payment confirmation after five seconds', async () => {
    vi.useFakeTimers()
    try {
      const mutateAsync = vi.fn().mockResolvedValue({
        data: { client_id: 12, amount: 150, remaining_debt: 0, allocations: [] },
      })
      mocks.useClient.mockReturnValue({
        client: client(),
        isLoading: false,
        isFetching: false,
        error: null,
        refetch: vi.fn(),
        invalidate: vi.fn(),
        paymentMutation: { mutateAsync },
      })
      renderDetail()

      fireEvent.click(screen.getByRole('button', { name: /Pagar deuda/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Método de pago' }))
      fireEvent.click(screen.getByRole('option', { name: 'Efectivo' }))
      fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }))

      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(screen.getByRole('status').textContent).toMatch(/Pago registrado\./)

      act(() => vi.advanceTimersByTime(4999))
      expect(screen.getByRole('status')).toBeTruthy()

      act(() => vi.advanceTimersByTime(1))
      expect(screen.queryByRole('status')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('renders the client payment history with six columns and the covered-sales second line', async () => {
    setup(client(), defaultSales(), defaultPayments({
      payments: [clientPayment({ note: 'Pago parcial de la cuenta' })],
      hasNext: true,
    }))
    renderDetail()

    expect(screen.getByText('Historial de pagos')).toBeTruthy()
    const table = screen.getByRole('columnheader', { name: 'Referencia / nota' }).closest('table') as HTMLTableElement
    for (const heading of ['Pago', 'Fecha', 'Monto', 'Método', 'Referencia / nota', 'Acciones']) {
      expect(within(table).getByRole('columnheader', { name: heading })).toBeTruthy()
    }
    expect(within(table).queryByRole('columnheader', { name: 'Nota' })).toBeNull()
    expect(within(table).queryByRole('columnheader', { name: 'Ventas cubiertas' })).toBeNull()
    expect(table.classList.contains('sticky-last')).toBe(false)
    expect(within(table).getAllByRole('columnheader').at(-1)?.textContent).toBe('Acciones')
    expect(within(table).getByRole('columnheader', { name: 'Acciones' }).classList.contains('num')).toBe(true)

    expect(within(table).getByText('#7')).toBeTruthy()
    expect(within(table).getByText(formatDateTime('2026-01-03T15:07:00Z'))).toBeTruthy()
    expect(within(table).getByText('$ 150,00')).toBeTruthy()
    expect(within(table).getByText('2 ventas cubiertas')).toBeTruthy()
    expect(within(table).getByText('Efectivo')).toBeTruthy()
    expect(within(table).getByText('Transferencia 8891').getAttribute('title')).toBe('Transferencia 8891')
    expect(within(table).getByText('Pago parcial de la cuenta').getAttribute('title')).toBe('Pago parcial de la cuenta')
    const actionButton = within(table).getAllByRole('button', { name: 'Ver detalle del pago de deuda #7' }).at(-1)!
    expect(actionButton).toBeTruthy()
    expect(actionButton.textContent).toBe('')
    expect(actionButton.getAttribute('title')).toBe('Ver detalle del pago de deuda #7')
    expect(within(table).getAllByRole('button', { name: 'Ver detalle del pago de deuda #7' })).toHaveLength(1)
    expect(within(table).getAllByRole('button', { name: 'Ver pago #7' })).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Ir a página siguiente' }))

    await waitFor(() => expect(lastPaymentsPage()).toBe(2))
  })

  it('renders payment cards for the narrow layout and hides the table below 1024px', () => {
    setup(client(), defaultSales(), defaultPayments({
      payments: [clientPayment({ note: 'Pago parcial de la cuenta' })],
    }))
    renderDetail()

    const card = screen
      .getAllByText('Transferencia 8891')
      .map(element => element.closest('li'))
      .find((element): element is HTMLLIElement => element !== null) as HTMLLIElement
    expect(card).toBeTruthy()
    expect(within(card).getByText('Efectivo · 2 ventas cubiertas')).toBeTruthy()
    expect(within(card).getByText('Referencia')).toBeTruthy()
    expect(within(card).getByText('Nota')).toBeTruthy()
    expect(within(card).getByText('Pago parcial de la cuenta')).toBeTruthy()
    expect(within(card).getByText('Pago de deuda #7')).toBeTruthy()
    expect(within(card).getByLabelText('Ver detalle del pago de deuda #7')).toBeTruthy()

    expect(dataTableCss).toContain('@media (max-width: 1023px)')
    expect(dataTableCss).toContain('.cardAware .tableOnly')
    expect(dataTableCss).toContain('.cardOnly')
  })

  it('renders three card skeletons while the payment history loads', () => {
    setup(client(), defaultSales(), defaultPayments({ isLoading: true }))
    const { container } = renderDetail()

    const skeleton = container.querySelector('[data-testid="payment-cards-skeleton"]')
    expect(skeleton?.children).toHaveLength(3)
  })

  it('keeps the action column as a normal column on both client tables', () => {
    setup(client(), defaultSales({ sales: [sale()] }), defaultPayments({ payments: [clientPayment()] }))
    renderDetail()

    const salesTable = screen.getByRole('button', { name: 'Ver venta #41' }).closest('table') as HTMLTableElement
    const paymentsTable = screen.getByRole('button', { name: 'Ver pago #7' }).closest('table') as HTMLTableElement
    expect(salesTable.classList.contains('sticky-last')).toBe(false)
    expect(paymentsTable.classList.contains('sticky-last')).toBe(false)
    for (const table of [salesTable, paymentsTable]) {
      const actions = within(table).getByRole('columnheader', { name: 'Acciones' })
      expect(actions.classList.contains('num')).toBe(true)
    }
  })

  it('shows the empty payment history and retries a failed load', async () => {
    const first = renderDetail()
    expect(screen.getByText('Este cliente aún no tiene pagos.')).toBeTruthy()
    first.unmount()

    const refetch = vi.fn()
    setup(client(), defaultSales(), defaultPayments({ isError: true, refetch }))
    renderDetail()

    expect(screen.getByText('No se pudieron cargar los pagos.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('opens the payment detail with the client, the allocation count and its sales', () => {
    setup(client(), defaultSales(), defaultPayments({ payments: [clientPayment()] }))
    mocks.useClientPaymentDetail.mockReturnValue({
      payment: {
        ...clientPayment(),
        allocations: [paymentAllocation(), paymentAllocation({ id: 32, sale_id: 44, amount: 50 })],
      },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    })
    renderDetail()

    const table = screen.getByRole('columnheader', { name: 'Referencia / nota' }).closest('table') as HTMLTableElement
    fireEvent.click(within(table).getAllByRole('button', { name: 'Ver detalle del pago de deuda #7' }).at(-1)!)

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Detalle del pago')).toBeTruthy()
    expect(within(dialog).getByText('Pago de deuda #7')).toBeTruthy()
    expect(within(dialog).getByText('Cliente')).toBeTruthy()
    expect(within(dialog).getAllByText('Ana Pérez').length).toBeGreaterThan(0)
    expect(within(dialog).getByText('Aplicado a')).toBeTruthy()
    expect(within(dialog).getByText('2 ventas · $ 150,00')).toBeTruthy()
    expect(within(dialog).queryByRole('columnheader', { name: 'Fecha' })).toBeNull()
    expect(within(dialog).getByText('#41')).toBeTruthy()
    expect(within(dialog).getByText('#44')).toBeTruthy()
    expect(within(dialog).getByText('$ 100,00')).toBeTruthy()
    expect(within(dialog).getByText('$ 50,00')).toBeTruthy()
    expect(within(dialog).getByText('Transferencia 8891')).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Ver venta #41' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Ver venta #44' })).toBeTruthy()
  })

  it('shows the empty allocations message with a zero count', () => {
    setup(client(), defaultSales(), defaultPayments({ payments: [clientPayment()] }))
    mocks.useClientPaymentDetail.mockReturnValue({
      payment: { ...clientPayment({ allocation_count: 0 }), allocations: [] },
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    })
    renderDetail()

    const table = screen.getByRole('columnheader', { name: 'Referencia / nota' }).closest('table') as HTMLTableElement
    fireEvent.click(within(table).getAllByRole('button', { name: 'Ver detalle del pago de deuda #7' }).at(-1)!)

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('0 ventas · $ 0,00')).toBeTruthy()
    expect(within(dialog).getByText('Este pago no tiene ventas aplicadas.')).toBeTruthy()
  })

  it('submits the optional reference and note with the payment', async () => {
    const mutateAsync = vi.fn().mockResolvedValue({
      data: { client_id: 12, amount: 150, remaining_debt: 0, allocations: [] },
    })
    mocks.useClient.mockReturnValue({
      client: client(),
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
      invalidate: vi.fn(),
      paymentMutation: { mutateAsync },
    })
    renderDetail()

    fireEvent.click(screen.getByRole('button', { name: /Pagar deuda/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Método de pago' }))
    fireEvent.click(screen.getByRole('option', { name: 'Efectivo' }))

    const reference = screen.getByLabelText('Referencia (opcional)') as HTMLInputElement
    const note = screen.getByLabelText('Nota (opcional)') as HTMLTextAreaElement
    expect(reference.maxLength).toBe(255)
    expect(note.maxLength).toBe(1000)
    fireEvent.change(reference, { target: { value: '  Transferencia 8891  ' } })
    fireEvent.change(note, { target: { value: 'Abono de noviembre' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }))

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({
      amount: 150.5,
      payment_method: 'cash',
      reference: 'Transferencia 8891',
      note: 'Abono de noviembre',
    }))
  })

  it('shows Cliente no encontrado for a missing client', () => {
    mocks.useClient.mockReturnValue({
      client: null,
      isLoading: false,
      isFetching: false,
      error: Object.assign(new Error('Request failed with status code 404'), {
        isAxiosError: true,
        response: { status: 404, data: { detail: 'Client not found' } },
      }),
      refetch: vi.fn(),
      invalidate: vi.fn(),
      paymentMutation: { mutateAsync: vi.fn() },
    })
    renderDetail()

    expect(screen.getByRole('heading', { name: 'Cliente no encontrado' })).toBeTruthy()
  })

  it('shows CC with the identity card and a dash when it is absent or empty', () => {
    const first = renderDetail()
    expect(screen.getByText('CC 1020304050')).toBeTruthy()
    first.unmount()

    setup(client(150.5, { identity_card: null }))
    const second = renderDetail()
    expect(screen.getByText('CC —')).toBeTruthy()
    second.unmount()

    setup(client(150.5, { identity_card: '' }))
    renderDetail()
    expect(screen.getByText('CC —')).toBeTruthy()
  })

  it('removes Pagar deuda from the accessibility tree at zero balance while reserving the slot', () => {
    setup(client(0))
    renderDetail()

    expect(screen.queryByRole('button', { name: /Pagar deuda/ })).toBeNull()
    const rail = screen.getByText('Saldo pendiente').parentElement as HTMLElement
    expect(within(rail).getByRole('button', { name: 'Editar cliente' })).toBeTruthy()
    // jsdom does not apply CSS modules; the primary-styled aria-hidden slot is
    // the observable proxy for the reserved width.
    const placeholder = rail.querySelector('.btn-primary[aria-hidden="true"]')
    expect(placeholder).not.toBeNull()
    expect(placeholder?.textContent).toContain('Pagar deuda')
  })

  it('returns focus to Pagar deuda while the debt remains', async () => {
    const mutateAsync = vi.fn().mockResolvedValue({
      data: { client_id: 12, amount: 50, remaining_debt: 100.5, allocations: [] },
    })
    mocks.useClient.mockReturnValue({
      client: client(),
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
      invalidate: vi.fn(),
      paymentMutation: { mutateAsync },
    })
    renderDetail()

    payWithCash()

    await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
    await waitFor(() => expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /Pagar deuda/ }),
    ))
  })

  it('focuses the notice when the debt is settled', async () => {
    const mutateAsync = vi.fn().mockResolvedValue({
      data: { client_id: 12, amount: 150.5, remaining_debt: 0, allocations: [] },
    })
    mocks.useClient.mockReturnValue({
      client: client(),
      isLoading: false,
      isFetching: false,
      error: null,
      refetch: vi.fn(),
      invalidate: vi.fn(),
      paymentMutation: { mutateAsync },
    })
    renderDetail()

    payWithCash()

    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('status')))
  })
})
