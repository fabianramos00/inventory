import type { ReactNode } from 'react'
import styles from './formPage.module.css'

interface FormPageSkeletonProps {
  label: string
  busy?: boolean
  className?: string
  children: ReactNode
}

export default function FormPageSkeleton({ label, busy, className, children }: FormPageSkeletonProps) {
  return (
    <div
      className={className ? `${styles.pageContainer} ${className}` : styles.pageContainer}
      role="status"
      aria-label={label}
      aria-busy={busy || undefined}
    >
      <div className={styles.skeletonHeader}>
        <span className={styles.skeletonBack} />
        <div className={styles.skeletonHeading}>
          <span className={styles.skeletonBreadcrumb} />
          <span className={styles.skeletonTitle} />
        </div>
        <span className={styles.skeletonAction} />
      </div>
      {children}
    </div>
  )
}
