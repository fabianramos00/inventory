import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ProgressiveFilters, { type ActiveFilter } from './ProgressiveFilters'

function renderFilters(activeFilters: ActiveFilter[] = []) {
  return render(
    <ProgressiveFilters
      primary={<button data-filter-key="primary" data-autofocus>Primario</button>}
      secondary={<input data-filter-key="secondary" aria-label="Secundario" />}
      activeFilters={activeFilters}
      onClear={vi.fn()}
    />,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.style.overflow = ''
})

describe('ProgressiveFilters', () => {
  it('renders the desktop filter grid without a progressive trigger', () => {
    render(
      <ProgressiveFilters
        primary={<button data-filter-key="primary">Primario</button>}
        secondary={<button data-filter-key="secondary">Secundario</button>}
        activeFilters={[]}
        onClear={vi.fn()}
      />,
    )

    const desktop = document.querySelector('[class*="desktop"]') as HTMLElement
    expect(desktop.querySelectorAll('[data-filter-key]')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Más filtros' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens the mobile sheet with aria-controls and locks body scrolling', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: true, addListener: vi.fn(), removeListener: vi.fn() }),
    })
    renderFilters()

    const trigger = screen.getByRole('button', { name: 'Filtros', hidden: true })
    const dialogId = trigger.getAttribute('aria-controls')
    expect(dialogId).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()

    trigger.focus()
    fireEvent.click(trigger)

    const dialog = screen.getByRole('dialog', { name: 'Filtros', hidden: true })
    expect(dialog.id).toBe(dialogId)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(document.body.style.overflow).toBe('hidden')
    expect(dialog.querySelector('[data-autofocus]')).not.toBeNull()

    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Filtros', hidden: true })).toBeNull())
    expect(document.body.style.overflow).toBe('')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  })

  it('shows active filters and clears them from the desktop command bar', async () => {
    function Harness() {
      const [active, setActive] = useState(true)
      return (
        <ProgressiveFilters
          primary={<button data-filter-key="status">Estado: Parcial</button>}
          secondary={<span />}
          activeFilters={active ? [{
            key: 'status',
            label: 'Estado',
            value: 'Parcial',
            onRemove: () => setActive(false),
          }] : []}
          onClear={() => setActive(false)}
        />
      )
    }

    render(<Harness />)
    expect(screen.getByRole('button', { name: 'Estado: Parcial' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Quitar filtros' })).toBeNull())
  })
})
