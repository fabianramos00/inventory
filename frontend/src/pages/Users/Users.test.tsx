import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Users from './Users'

const mocks = vi.hoisted(() => ({
  getUsers: vi.fn(),
  updateUser: vi.fn(),
}))

vi.mock('@/lib/api/users', () => ({
  usersApi: {
    getUsers: mocks.getUsers,
    updateUser: mocks.updateUser,
  },
}))

function user(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    full_name: 'Ana Torres',
    email: 'ana@example.com',
    is_superuser: false,
    is_active: true,
    ...overrides,
  }
}

function pageOf(items: ReturnType<typeof user>[]) {
  return { data: { items, has_next: false, skip: 0, limit: 10 } }
}

function renderUsers() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <Users />
    </QueryClientProvider>,
  )
  return queryClient
}

describe('Users', () => {
  beforeEach(() => {
    mocks.getUsers.mockReset()
    mocks.getUsers.mockResolvedValue(pageOf([user()]))
    mocks.updateUser.mockReset()
  })

  it('renders the state column as a switch with its state text and contextual name', async () => {
    mocks.getUsers.mockResolvedValue(pageOf([
      user({ id: 1, full_name: 'Ana Torres', is_active: true }),
      user({ id: 2, full_name: 'Beto Ruiz', email: 'beto@example.com', is_active: false }),
    ]))
    renderUsers()

    const active = await screen.findByRole('switch', { name: 'Desactivar usuario Ana Torres' })
    expect(active.getAttribute('aria-checked')).toBe('true')
    expect(active.getAttribute('title')).toBe('Desactivar usuario')
    expect(screen.getByText('Activo')).toBeTruthy()

    const inactive = screen.getByRole('switch', { name: 'Activar usuario Beto Ruiz' })
    expect(inactive.getAttribute('aria-checked')).toBe('false')
    expect(inactive.getAttribute('title')).toBe('Activar usuario')
    expect(screen.getByText('Inactivo')).toBeTruthy()
  })

  it('keeps the switch state on failure and retries the mutation from Reintentar', async () => {
    let rejectToggle!: (reason?: unknown) => void
    mocks.updateUser.mockImplementationOnce(() => new Promise((_, reject) => {
      rejectToggle = reject
    }))
    renderUsers()

    const toggle = await screen.findByRole('switch', { name: 'Desactivar usuario Ana Torres' })
    fireEvent.click(toggle)
    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledTimes(1))

    // No optimistic flip while the request is in flight.
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    expect(toggle.getAttribute('aria-busy')).toBe('true')
    expect(screen.getByText('Activo')).toBeTruthy()

    await act(async () => {
      rejectToggle(Object.assign(new Error('Request failed with status code 500'), {
        isAxiosError: true,
        response: { status: 500, data: { detail: 'No se pudo actualizar el usuario.' } },
      }))
    })

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('No se pudo actualizar el usuario.')
    const retry = within(alert).getByRole('button', { name: 'Reintentar' })
    expect(screen.getByRole('switch', { name: 'Desactivar usuario Ana Torres' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText('Activo')).toBeTruthy()

    mocks.updateUser.mockResolvedValueOnce({ data: user({ is_active: false }) })
    fireEvent.click(retry)

    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledTimes(2))
    expect(mocks.updateUser).toHaveBeenLastCalledWith(1, { is_active: false })
    await screen.findByText('Usuario desactivado exitosamente.')
  })

  it('names the row actions after the user', async () => {
    renderUsers()
    await screen.findByText('Ana Torres')

    expect(screen.getByRole('button', { name: 'Editar usuario Ana Torres' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Eliminar usuario Ana Torres' })).toBeTruthy()
  })

  it('shows the users error copy with a working Reintentar', async () => {
    mocks.getUsers.mockRejectedValueOnce(new Error('API down'))
    renderUsers()

    await screen.findByText('No se pudieron cargar los usuarios.')
    expect(screen.queryByText('No se encontraron usuarios.')).toBeNull()

    mocks.getUsers.mockResolvedValue(pageOf([user()]))
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))

    await screen.findByText('Ana Torres')
    expect(screen.queryByText('No se pudieron cargar los usuarios.')).toBeNull()
  })

  it('offers Nuevo Usuario in the empty state when there is no search', async () => {
    mocks.getUsers.mockResolvedValue(pageOf([]))
    renderUsers()

    await screen.findByText('No se encontraron usuarios.')
    expect(screen.queryByRole('button', { name: 'Quitar filtros' })).toBeNull()
    const emptyState = screen.getByText('No se encontraron usuarios.').parentElement as HTMLElement
    fireEvent.click(within(emptyState).getByRole('button', { name: 'Nuevo Usuario' }))

    expect(await screen.findByRole('dialog', { name: 'Nuevo Usuario' })).toBeTruthy()
  })

  it('offers Quitar filtros while searching and restores the create action', async () => {
    mocks.getUsers.mockResolvedValue(pageOf([]))
    renderUsers()
    await screen.findByText('No se encontraron usuarios.')

    const search = screen.getByPlaceholderText('Buscar usuario...')
    fireEvent.change(search, { target: { value: 'ana' } })
    await waitFor(() => expect(mocks.getUsers).toHaveBeenCalledWith({ skip: 0, limit: 10, search: 'ana' }))

    const emptyState = screen.getByText('No se encontraron usuarios.').parentElement as HTMLElement
    fireEvent.click(within(emptyState).getByRole('button', { name: 'Quitar filtros' }))

    expect((search as HTMLInputElement).value).toBe('')
    expect(screen.queryByRole('button', { name: 'Quitar filtros' })).toBeNull()
    const refreshedEmptyState = screen.getByText('No se encontraron usuarios.').parentElement as HTMLElement
    expect(within(refreshedEmptyState).getByRole('button', { name: 'Nuevo Usuario' })).toBeTruthy()
  })

  it('keeps Nuevo Usuario as the only filled primary action', async () => {
    mocks.getUsers.mockResolvedValue(pageOf([]))
    renderUsers()
    await screen.findByText('No se encontraron usuarios.')

    const filled = screen.getAllByRole('button')
      .filter(button => /(^|\s)btn-(new|primary|accent)(\s|$)/.test(button.className))
    expect(filled).toHaveLength(1)
    expect(filled[0].textContent).toBe('Nuevo Usuario')

    const newUserButtons = screen.getAllByRole('button', { name: 'Nuevo Usuario' })
    expect(newUserButtons).toHaveLength(2)
    expect(newUserButtons.filter(button => button.className.includes('btn-ghost'))).toHaveLength(1)
  })
})
