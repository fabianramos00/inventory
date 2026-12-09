import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import CommandBar from '@/components/CommandBar/CommandBar'
import { useClickOutside } from '@/hooks/useClickOutside'
import { useDialogFocus } from '@/hooks/useDialogFocus'
import { floatingMenuOwner } from '@/hooks/useFloatingMenu'
import styles from './ProgressiveFilters.module.css'

export interface ActiveFilter {
  key: string
  label: string
  value: string
  onRemove: () => void
}

interface ProgressiveFiltersProps {
  className?: string
  search?: string
  onSearchChange?: (value: string) => void
  placeholder?: string
  showSearch?: boolean
  searchFilterKey?: string
  primary: ReactNode
  secondary: ReactNode
  activeFilters: ActiveFilter[]
  onClear: () => void
}

export default function ProgressiveFilters({
  className,
  search,
  onSearchChange,
  placeholder,
  showSearch,
  searchFilterKey,
  primary,
  secondary,
  activeFilters,
  onClear,
}: ProgressiveFiltersProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const mobileTitleId = useId()
  const mobileDialogId = useId()
  const isMobile = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(max-width: 767px)').matches

  function close() {
    setOpen(false)
  }

  const mobileDialogRef = useDialogFocus(close, open && isMobile, () => triggerRef.current?.focus())
  useClickOutside(mobileDialogRef, close, open && isMobile)


  useEffect(() => {
    if (!open || !isMobile) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [open, isMobile])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
        return
      }
       const surface = mobileDialogRef.current
      if (event.key !== 'Tab' || !surface) return
      const menuOwner = floatingMenuOwner(event.target as Element | null)
      if (menuOwner && (!menuOwner.anchor || surface.contains(menuOwner.anchor))) return
      const focusable = Array.from(surface.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ))
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    requestAnimationFrame(() => {
              mobileDialogRef.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    })
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, isMobile, mobileDialogRef])

  function focusFilter(key: string) {
    const candidates = Array.from(document.querySelectorAll<HTMLElement>(`[data-filter-key="${key}"]`))
    const target = candidates.find(element => element.getClientRects().length > 0) ?? candidates[0]
    target?.focus()
    return Boolean(target)
  }

  function focusAfterFilterChange(key?: string) {
    requestAnimationFrame(() => {
      if (key && focusFilter(key)) return
      if (isMobile && open) {
        mobileDialogRef.current?.querySelector<HTMLElement>(
          'input:not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )?.focus()
      } else {
        triggerRef.current?.focus()
      }
    })
  }

  function clearFilters() {
    onClear()
    focusAfterFilterChange()
  }

  return (
    <>
      <div className={`${styles.desktop}${className ? ` ${className}` : ''}`}>
          <CommandBar
          search={search}
          onSearchChange={onSearchChange}
          placeholder={placeholder}
           showSearch={showSearch}
           searchFilterKey={searchFilterKey}
          hasActiveFilters={activeFilters.length > 0}
           onClearFilters={clearFilters}
          >
            <div className={styles.filterGrid}>
              {primary}
              {secondary}
            </div>
          </CommandBar>
      </div>
      <div className={styles.mobile}>
        {showSearch && (
           <CommandBar search={search} onSearchChange={onSearchChange} placeholder={placeholder} showSearch searchFilterKey={searchFilterKey} />
        )}
        <button
          type="button"
          className={styles.mobileTrigger}
          ref={triggerRef}
          onClick={() => setOpen(true)}
          aria-expanded={open}
           aria-controls={mobileDialogId}
        >
          Filtros{activeFilters.length ? `, ${activeFilters.length} activos` : ''}
        </button>
        {open && (
          <div className={styles.scrim} onMouseDown={event => { if (event.target === event.currentTarget) close() }}>
            <div ref={mobileDialogRef} id={mobileDialogId} className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby={mobileTitleId}>
               <div className={styles.surfaceHeader}>
                <h2 id={mobileTitleId}>Filtros</h2>
                <button type="button" className={styles.close} onClick={close}>Cerrar</button>
               </div>
                <div className={styles.fields}>{primary}{secondary}</div>
               {activeFilters.length > 0 && <button type="button" className={styles.clear} onClick={clearFilters}>Quitar filtros</button>}
            </div>
          </div>
        )}
      </div>
    </>
  )
}
