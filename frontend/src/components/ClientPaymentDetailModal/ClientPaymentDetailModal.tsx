import { useId } from 'react'
import { createPortal } from 'react-dom'
import { Loader, X } from 'lucide-react'
import styles from './ClientPaymentDetailModal.module.css'
import { useDialogFocus } from '@/hooks/useDialogFocus'
import { useClientPaymentDetail } from '@/hooks/useClientPayments'
import { paymentMethodLabel } from '@/lib/constants'
import { formatCurrency, formatDateTime } from '@/lib/utils'

interface ClientPaymentDetailModalProps {
  clientId: number
  clientName: string
  paymentId: number
  onClose: () => void
  onViewSale: (saleId: number) => void
}

export default function ClientPaymentDetailModal({
  clientId,
  clientName,
  paymentId,
  onClose,
  onViewSale,
}: ClientPaymentDetailModalProps) {
  const { payment, isLoading, error, refetch } = useClientPaymentDetail(clientId, paymentId)
  const titleId = useId()
  const dialogRef = useDialogFocus(onClose)
  const allocationCount = payment?.allocations.length ?? 0
  const allocatedTotal = payment?.allocations.reduce((sum, allocation) => sum + allocation.amount, 0) ?? 0

  return createPortal(
    <div className={styles.backdrop} data-scrim onClick={onClose}>
      <div
        ref={dialogRef}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={event => event.stopPropagation()}
      >
        <div className={styles.header}>
          <div>
            <h2 id={titleId} className={styles.title}>Detalle del pago</h2>
            <p className={styles.subline}>Pago de deuda #{paymentId}</p>
          </div>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Cerrar"
            data-autofocus
          >
            <X size={20} />
          </button>
        </div>

        {isLoading ? (
          <div className={styles.state} aria-label="Cargando pago">
            <Loader size={18} className={styles.spinner} />
            <p>Cargando pago...</p>
          </div>
        ) : error || !payment ? (
          <div className={styles.error} role="alert">
            <p>No se pudo cargar el pago.</p>
            <button type="button" className="btn-ghost" onClick={() => { void refetch() }}>
              Reintentar
            </button>
          </div>
        ) : (
          <>
            <dl className={styles.summary}>
              <div>
                <dt>Cliente</dt>
                <dd>{clientName}</dd>
              </div>
              <div>
                <dt>Monto</dt>
                <dd className={styles.mono}>{formatCurrency(payment.amount)}</dd>
              </div>
              <div>
                <dt>Método</dt>
                <dd>{payment.payment_method ? (paymentMethodLabel[payment.payment_method] ?? payment.payment_method) : 'Sin especificar'}</dd>
              </div>
              <div>
                <dt>Fecha de pago</dt>
                <dd>{formatDateTime(payment.paid_at)}</dd>
              </div>
              <div>
                <dt>Registrado por</dt>
                <dd>{payment.created_by?.full_name ?? 'Sin usuario'}</dd>
              </div>
              <div>
                <dt>Referencia</dt>
                <dd>{payment.reference || '—'}</dd>
              </div>
              <div>
                <dt>Nota</dt>
                <dd>{payment.note || '—'}</dd>
              </div>
            </dl>

            <section>
              <h3 className={styles.sectionTitle}>Aplicado a</h3>
              <p className={styles.allocationsMeta}>
                {allocationCount} {allocationCount === 1 ? 'venta' : 'ventas'} · {formatCurrency(allocatedTotal)}
              </p>
              {allocationCount === 0 ? (
                <p className={styles.allocationsEmpty}>Este pago no tiene ventas aplicadas.</p>
              ) : (
                <div className={styles.tableWrapper}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th scope="col">Venta</th>
                        <th scope="col" className={styles.amount}>Monto aplicado</th>
                        <th scope="col">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payment.allocations.map(allocation => (
                        <tr key={allocation.id}>
                          <td data-label="Venta">#{allocation.sale_id}</td>
                          <td data-label="Monto aplicado" className={styles.amount}>
                            {formatCurrency(allocation.amount)}
                          </td>
                          <td data-label="Acciones">
                            <button
                              type="button"
                              className="btn-ghost"
                              onClick={() => onViewSale(allocation.sale_id)}
                              aria-label={`Ver venta #${allocation.sale_id}`}
                            >
                              Ver venta
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}

        <div className={styles.actions}>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
