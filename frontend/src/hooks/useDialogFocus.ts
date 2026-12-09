import { useEffect, useRef } from 'react'
import { floatingMenuOwner } from './useFloatingMenu'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function useDialogFocus(
  onClose: () => void,
  enabled = true,
  restoreFocus?: () => void,
) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!enabled) return
    const previous = document.activeElement as HTMLElement | null
    const dialog = dialogRef.current
    if (!dialog) return

    const initial =
      dialog.querySelector<HTMLElement>('[data-autofocus]') ??
      dialog.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled]), select:not([disabled])',
      ) ??
      dialog.querySelector<HTMLElement>(FOCUSABLE)
    initial?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (!dialog) return

      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }

      if (event.key !== 'Tab') return

      // A portaled menu is outside the dialog DOM: the trap must not pull the
      // focus back while the menu that belongs to this dialog is open.
      const owner = floatingMenuOwner(document.activeElement)
      if (owner && (!owner.anchor || dialog.contains(owner.anchor))) return

      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (focusable.length === 0) {
        event.preventDefault()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement

      if (!dialog.contains(active)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      restoreFocus?.()
      if (!restoreFocus && previous && previous !== document.body) previous.focus()
    }
  }, [enabled, restoreFocus])

  return dialogRef
}
