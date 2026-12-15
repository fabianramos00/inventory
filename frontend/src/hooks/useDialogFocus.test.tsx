import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useDialogFocus } from './useDialogFocus'

function Harness({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialogRef = useDialogFocus(onClose, open)
  return (
    <div>
      <button type="button">outside</button>
      {open && (
        <div ref={dialogRef} role="dialog">
          <button type="button">first</button>
          <button type="button">last</button>
        </div>
      )}
    </div>
  )
}

describe('useDialogFocus', () => {
  it('keeps Tab inside, closes on Escape, and restores the previous focus', async () => {
    const onClose = vi.fn()
    const { rerender } = render(<Harness open={false} onClose={onClose} />)
    const outside = screen.getByRole('button', { name: 'outside' })
    outside.focus()

    rerender(<Harness open onClose={onClose} />)
    const first = screen.getByRole('button', { name: 'first' })
    const last = screen.getByRole('button', { name: 'last' })
    await waitFor(() => expect(document.activeElement).toBe(first))

    last.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(first)

    first.focus()
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    rerender(<Harness open={false} onClose={onClose} />)
    await waitFor(() => expect(document.activeElement).toBe(outside))
  })
})
