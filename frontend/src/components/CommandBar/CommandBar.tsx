import { useId, type ReactNode } from 'react'
import { Search, XCircle } from 'lucide-react'
import styles from './CommandBar.module.css'

interface CommandBarProps {
  search?: string
  onSearchChange?: (val: string) => void
  placeholder?: string
  showSearch?: boolean
  hasActiveFilters?: boolean
  onClearFilters?: () => void
  searchFilterKey?: string
  children?: ReactNode
}

export default function CommandBar({ search = '', onSearchChange, placeholder = 'Buscar...', showSearch = true, hasActiveFilters, onClearFilters, searchFilterKey, children }: CommandBarProps) {
  const searchId = useId()

  return (
    <div className={styles.commandBar}>
      <div className={styles.controlsBar}>
        {showSearch && (
          <div className={styles.searchWrapper}>
            <label className={styles.fieldLabel} htmlFor={searchId}>Buscar</label>
            <div className={styles.inputWrapper}>
              <Search size={14} className={styles.searchIcon} />
              <input
                id={searchId}
                type="text"
                className={styles.searchInput}
                placeholder={placeholder}
                value={search}
                onChange={e => onSearchChange?.(e.target.value)}
                data-filter-key={searchFilterKey}
              />
            </div>
          </div>
        )}
        <div className={styles.actions}>
          {children}
          {hasActiveFilters && onClearFilters && (
            <button className={styles.clearFiltersBtn} onClick={onClearFilters}>
              <XCircle size={13} />
              Quitar filtros
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
