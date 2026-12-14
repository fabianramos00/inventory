import type { ReactNode } from 'react'
import { Loader, Inbox } from 'lucide-react'
import styles from './DataTable.module.css'
import Pagination from '@/components/Pagination'
import ErrorState from '@/components/ErrorState/ErrorState'

interface DataTableProps {
  children: ReactNode
  loading: boolean
  empty: boolean
  error?: boolean
  errorText?: string
  onRetry?: () => void
  loadingText?: string
  emptyText?: string
  emptyAction?: ReactNode
  minWidth?: string
  currentPage?: number
  hasNext?: boolean
  onPageChange?: (page: number) => void
  isPaginationLoading?: boolean
  skeletonRows?: number
  skeletonColumns?: number
  stickyFirstColumn?: boolean
  stickyLastColumn?: boolean
  fixedLayout?: boolean
  cardList?: ReactNode
  cardSkeleton?: ReactNode
}

export default function DataTable({
  children,
  loading,
  empty,
  error = false,
  errorText = 'No se pudieron cargar los datos.',
  onRetry,
  loadingText = 'Cargando datos...',
  emptyText = 'No se encontraron registros.',
  emptyAction,
  minWidth,
  currentPage,
  hasNext,
  onPageChange,
  isPaginationLoading,
  skeletonRows,
  skeletonColumns = 5,
  stickyFirstColumn = false,
  stickyLastColumn = false,
  fixedLayout = false,
  cardList,
  cardSkeleton,
}: DataTableProps) {
  const tableClass = `data-table${stickyFirstColumn ? ' sticky-first' : ''}${stickyLastColumn ? ' sticky-last' : ''}`
  const tableStyle = {
    ...(minWidth ? { minWidth } : {}),
    ...(fixedLayout ? { tableLayout: 'fixed' as const } : {}),
  }

  if (loading) {
    if (skeletonRows && skeletonRows > 0) {
      const skeleton = (
        <div className={styles.skeletonContainer} role="status" aria-busy="true" aria-label={loadingText}>
          <table className={tableClass} style={tableStyle}>
            <thead>
              <tr>
                {Array.from({ length: skeletonColumns }).map((_, i) => (
                  <th scope="col" key={i}><div className={styles.skeletonHead} /></th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: skeletonRows }).map((_, row) => (
                <tr key={row}>
                  {Array.from({ length: skeletonColumns }).map((_, col) => (
                    <td key={col}>
                      <div className={styles.skeletonCell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      if (cardSkeleton) {
        return (
          <div className={styles.cardAware}>
            <div className={styles.tableOnly}>{skeleton}</div>
            <div className={styles.cardOnly}>{cardSkeleton}</div>
          </div>
        )
      }
      return skeleton
    }
    return (
      <div className={styles.loadingState}>
        <Loader size={20} className={styles.spinner} />
        <p>{loadingText}</p>
      </div>
    )
  }

  if (error) {
    return <ErrorState message={errorText} onRetry={onRetry} bare />
  }

  if (empty) {
    return (
      <div className={styles.emptyState}>
        <Inbox size={24} className={styles.emptyIcon} />
        <p>{emptyText}</p>
        {emptyAction && <div className={styles.emptyAction}>{emptyAction}</div>}
      </div>
    )
  }

  const hasPagination =
    currentPage !== undefined &&
    onPageChange !== undefined &&
    hasNext !== undefined

  const table = (
    <div className={styles.tableScroll}>
      <table className={tableClass} style={tableStyle}>
        {children}
      </table>
    </div>
  )

  const pagination = hasPagination && (
    <Pagination
      currentPage={currentPage}
      hasNext={hasNext}
      onPageChange={onPageChange}
      isLoading={isPaginationLoading}
    />
  )

  if (cardList) {
    return (
      <div className={styles.cardAware}>
        <div className={styles.tableOnly}>{table}</div>
        <div className={styles.cardOnly}>{cardList}</div>
        {pagination}
      </div>
    )
  }

  return (
    <>
      {table}
      {pagination}
    </>
  )
}
