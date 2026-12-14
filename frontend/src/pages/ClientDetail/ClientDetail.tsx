import { useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import axios from 'axios'
import { ChevronLeft, Eye, Mail, Pencil, Phone, Wallet } from 'lucide-react'
import styles from './ClientDetail.module.css'
import formStyles from '@/pages/formPage.module.css'
import listStyles from '@/pages/listPage.module.css'
import ProgressiveFilters from '@/components/ProgressiveFilters/ProgressiveFilters'
import DataCard from '@/components/DataCard/DataCard'
import DataTable from '@/components/DataTable/DataTable'
import DateFilterInput from '@/components/DateFilterInput/DateFilterInput'
import ErrorState from '@/components/ErrorState/ErrorState'
import FilterSelect from '@/components/FilterSelect/FilterSelect'
import CreateFormModal from '@/components/CreateFormModal/CreateFormModal'
import ClientPaymentModal from '@/components/ClientPaymentModal/ClientPaymentModal'
import ClientPaymentDetailModal from '@/components/ClientPaymentDetailModal/ClientPaymentDetailModal'
import InlineNotice from '@/components/InlineNotice/InlineNotice'
import { clientsApi, type ClientPaymentInput } from '@/lib/api/clients'
import { CLIENT_FIELDS } from '@/lib/formFields'
import {
  deliveryStatusLabel,
  paymentMethodLabel,
  paymentStatusBadge,
  paymentStatusLabel,
} from '@/lib/constants'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/utils'
import { useClient } from '@/hooks/useClient'
import { useClientPayments } from '@/hooks/useClientPayments'
import { useSales } from '@/hooks/useSales'
import type { ClientPaymentResult } from '@/types'

const PAYMENT_STATUS_OPTIONS = [
  { value: 'pending', label: 'Pendiente' },
  { value: 'partial', label: 'Parcial' },
  { value: 'paid', label: 'Pagada' },
]

const DELIVERY_STATUS_OPTIONS = [
  { value: 'pending', label: 'Pendiente' },
  { value: 'partial', label: 'Parcial' },
  { value: 'delivered', label: 'Entregado' },
]

function coveredSalesLabel(count: number) {
  return `${count} ${count === 1 ? 'venta cubierta' : 'ventas cubiertas'}`
}

function paymentMethodName(method: string | null) {
  return method ? (paymentMethodLabel[method] ?? method) : 'Sin especificar'
}

export default function ClientDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const saleOrigin = { state: { from: location.pathname } }
  const { client, isLoading, error, refetch, invalidate, paymentMutation } = useClient(id)

  const [page, setPage] = useState(1)
  const [paymentStatus, setPaymentStatus] = useState('')
  const [deliveryStatus, setDeliveryStatus] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  const [isEditOpen, setIsEditOpen] = useState(false)
  const [isPaymentOpen, setIsPaymentOpen] = useState(false)
  const [paymentsPage, setPaymentsPage] = useState(1)
  const [selectedPaymentId, setSelectedPaymentId] = useState<number | null>(null)
  const [announcement, setAnnouncement] = useState<string | null>(null)
  const payButtonRef = useRef<HTMLButtonElement>(null)
  const editButtonRef = useRef<HTMLButtonElement>(null)
  const successRef = useRef<HTMLDivElement>(null)

  const dateRangeInvalid = !!startDate && !!endDate && startDate > endDate
  const hasActiveFilters = !!paymentStatus || !!deliveryStatus || !!startDate || !!endDate

  const {
    payments,
    hasNext: paymentsHasNext,
    isLoading: paymentsLoading,
    isFetching: paymentsFetching,
    isError: paymentsError,
    refetch: refetchPayments,
  } = useClientPayments(id, paymentsPage)

  const { sales, hasNext, isLoading: salesLoading, isFetching, isError: salesError, refetch: refetchSales } = useSales({
    page,
    filters: {
      client_id: id ? Number(id) : '',
      payment_status: paymentStatus,
      delivery_status: deliveryStatus,
      start_date: dateRangeInvalid ? '' : startDate,
      end_date: dateRangeInvalid ? '' : endDate,
    },
  })

  function clearFilters() {
    setPaymentStatus('')
    setDeliveryStatus('')
    setStartDate('')
    setEndDate('')
    setPage(1)
  }

  async function submitEditClient(values: Record<string, string>) {
    if (!client) throw new Error('Client not loaded')
    const response = await clientsApi.updateClient(client.id, {
      name: values.name,
      identity_card: values.identity_card || null,
      email: values.email || null,
      phone: values.phone || null,
    })
    return response.data
  }

  function handleClientEdited() {
    setIsEditOpen(false)
    invalidate()
    setAnnouncement('Cliente actualizado exitosamente.')
  }

  function handlePaymentSuccess(result: ClientPaymentResult) {
    setIsPaymentOpen(false)
    setPaymentsPage(1)
    setAnnouncement(`Pago registrado. Saldo pendiente: ${formatCurrency(result.remaining_debt)}.`)
    requestAnimationFrame(() => {
      if (result.remaining_debt > 0) payButtonRef.current?.focus()
      else successRef.current?.focus()
    })
  }

  function closeAnnouncement() {
    const active = document.activeElement
    const focusWasInNotice = active === document.body || !!successRef.current?.contains(active)
    setAnnouncement(null)
    // The notice unmounts on dismiss; keep focus out of <body>.
    if (focusWasInNotice) requestAnimationFrame(() => editButtonRef.current?.focus())
  }

  async function submitClientPayment(data: ClientPaymentInput) {
    try {
      const response = await paymentMutation.mutateAsync(data)
      return response.data
    } catch (error) {
      invalidate()
      throw error
    }
  }

  const notFound = axios.isAxiosError(error) && error.response?.status === 404

  const paymentCards = (
    <ul className={styles.paymentCards} role="list">
      {payments.map(payment => (
        <li key={payment.id} className={styles.paymentCard}>
          <div className={styles.paymentCardTop}>
            <div className={styles.paymentCardLead}>
              <span className={styles.paymentCardIdentity}>Pago de deuda #{payment.id}</span>
              <span className={styles.paymentCardDate}>{formatDateTime(payment.paid_at)}</span>
            </div>
            <span className={styles.paymentCardAmount}>{formatCurrency(payment.amount)}</span>
          </div>
          <p className={styles.paymentCardMeta}>
            {paymentMethodName(payment.payment_method)}
            {' · '}
            {coveredSalesLabel(payment.allocation_count)}
          </p>
          {payment.reference && (
            <p className={styles.paymentCardField}>
              <span className={styles.paymentCardLabel}>Referencia</span>
              <span className={styles.paymentCardValue}>{payment.reference}</span>
            </p>
          )}
          {payment.note && (
            <p className={styles.paymentCardField}>
              <span className={styles.paymentCardLabel}>Nota</span>
              <span className={styles.paymentCardValue}>{payment.note}</span>
            </p>
          )}
          <div className={styles.paymentCardAction}>
            <button
              type="button"
              className="action-btn"
              onClick={() => setSelectedPaymentId(payment.id)}
              title={`Ver detalle del pago de deuda #${payment.id}`}
              aria-label={`Ver detalle del pago de deuda #${payment.id}`}
            >
              <Eye size={14} />
            </button>
          </div>
        </li>
      ))}
    </ul>
  )

  const paymentCardsSkeleton = (
    <div className={styles.paymentCards} data-testid="payment-cards-skeleton" aria-hidden="true">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className={styles.paymentCard}>
          <div className={styles.paymentCardTop}>
            <div className={styles.skeletonCardShort} />
            <div className={styles.skeletonCardLong} />
          </div>
          <div className={styles.skeletonCardMeta} />
        </div>
      ))}
    </div>
  )

  const backControl = (
    <button type="button" className={styles.backLink} onClick={() => navigate('/clients')}>
      <ChevronLeft size={18} />
      Volver a clientes
    </button>
  )

  return (
    <div className={styles.container}>
      {isLoading ? (
        <section className={styles.headerCard} aria-label="Cargando cliente">
          <div className={styles.identity}>
            {backControl}
            <div className={styles.skeletonLineWide} />
            <div className={styles.skeletonLine} />
            <div className={styles.skeletonLineShort} />
          </div>
          <div className={styles.rail}>
            <div className={styles.skeletonAmount} />
          </div>
        </section>
      ) : notFound ? (
        <div className={styles.emptyPanel}>
          <h1 className={styles.emptyTitle}>Cliente no encontrado</h1>
          <button type="button" className="btn-ghost" onClick={() => navigate('/clients')}>
            Volver a clientes
          </button>
        </div>
      ) : !client ? (
        <ErrorState message="No se pudo cargar el cliente." onRetry={() => { void refetch() }} />
      ) : (        <>
          <section className={styles.headerCard}>
            <div className={styles.identity}>
              {backControl}
              <nav className={formStyles.breadcrumb} aria-label="Migas de pan">
                <span>Clientes</span>
                <span className={formStyles.breadcrumbDivider} aria-hidden="true">/</span>
                <span className={formStyles.breadcrumbActive} aria-current="page">Cliente</span>
              </nav>
              <h1 className={styles.title}>{client.name}</h1>
              <div className={styles.metaList}>
                <span className={styles.metaItem}>CC {client.identity_card || '—'}</span>
                <span className={styles.metaItem}><Phone size={13} />{client.phone ?? '—'}</span>
                <span className={styles.metaItem}><Mail size={13} />{client.email ?? '—'}</span>
                <span className={styles.metaItem}>Creado {formatDate(client.created_at)}</span>
              </div>
            </div>

            <div className={styles.rail}>
              <span className={styles.debtLabel}>Saldo pendiente</span>
              <span className={client.debt_amount > 0 ? styles.debtAmount : styles.debtSettled}>
                {client.debt_amount > 0 ? formatCurrency(client.debt_amount) : 'Sin deuda'}
              </span>
              <div className={styles.headerActions}>
                <button
                  ref={editButtonRef}
                  type="button"
                  className="btn-ghost"
                  onClick={() => setIsEditOpen(true)}
                >
                  <Pencil size={15} />
                  Editar cliente
                </button>
                {client.debt_amount > 0 ? (
                  <button
                    ref={payButtonRef}
                    type="button"
                    className="btn-primary"
                    onClick={() => setIsPaymentOpen(true)}
                  >
                    <Wallet size={15} />
                    Pagar deuda
                  </button>
                ) : (
                  // Reserve the primary's width so the edit button does not move when the debt settles.
                  <span className={`btn-primary ${styles.actionPlaceholder}`} aria-hidden="true">
                    <Wallet size={15} />
                    Pagar deuda
                  </span>
                )}
              </div>
            </div>
          </section>

          {announcement && (
            <InlineNotice ref={successRef} tone="success" onClose={closeAnnouncement}>
              {announcement}
            </InlineNotice>
          )}

          <section className={styles.salesSection} aria-labelledby="client-sales-heading">
            <h2 id="client-sales-heading" className={styles.sectionTitle}>Ventas del cliente</h2>

            <ProgressiveFilters
              showSearch={false}
               primary={<><FilterSelect filterKey="payment" label="Estado de pago" value={paymentStatus} onChange={value => { setPaymentStatus(value); setPage(1) }} options={PAYMENT_STATUS_OPTIONS} emptyLabel="Todas" /><FilterSelect filterKey="delivery" label="Estado de entrega" value={deliveryStatus} onChange={value => { setDeliveryStatus(value); setPage(1) }} options={DELIVERY_STATUS_OPTIONS} emptyLabel="Todos" /></>}
               secondary={<><DateFilterInput filterKey="start" value={startDate} onChange={value => { setStartDate(value); setPage(1) }} label="Desde" /><DateFilterInput filterKey="end" value={endDate} onChange={value => { setEndDate(value); setPage(1) }} label="Hasta" /></>}
               activeFilters={[
                ...(paymentStatus ? [{ key: 'payment', label: 'Estado de pago', value: paymentStatusLabel[paymentStatus] ?? paymentStatus, onRemove: () => { setPaymentStatus(''); setPage(1) } }] : []),
                ...(deliveryStatus ? [{ key: 'delivery', label: 'Estado de entrega', value: deliveryStatusLabel[deliveryStatus] ?? deliveryStatus, onRemove: () => { setDeliveryStatus(''); setPage(1) } }] : []),
                 ...(startDate ? [{ key: 'start', label: 'Desde', value: startDate.split('-').reverse().join('/'), onRemove: () => { setStartDate(''); setPage(1) } }] : []),
                 ...(endDate ? [{ key: 'end', label: 'Hasta', value: endDate.split('-').reverse().join('/'), onRemove: () => { setEndDate(''); setPage(1) } }] : []),
              ]}
              onClear={clearFilters}
            />

            {dateRangeInvalid && (
              <p className={styles.dateError} role="alert">
                La fecha inicial no puede ser posterior a la fecha final.
              </p>
            )}

            <DataCard>
              <DataTable
                loading={salesLoading}
                empty={sales.length === 0}
                error={salesError && sales.length === 0}
                errorText="No se pudieron cargar las ventas."
                onRetry={refetchSales}
                loadingText="Cargando ventas..."
                emptyText={hasActiveFilters
                  ? 'Este cliente no tiene ventas con estos filtros.'
                  : 'Este cliente aún no tiene ventas.'}
                emptyAction={hasActiveFilters
                  ? <button type="button" className="btn-ghost" onClick={clearFilters}>Quitar filtros</button>
                  : undefined}
                minWidth="920px"
                skeletonRows={5}
                skeletonColumns={7}
                stickyFirstColumn
                currentPage={page}
                hasNext={hasNext}
                onPageChange={setPage}
                isPaginationLoading={isFetching && !salesLoading}
              >
                <thead>
                  <tr>
                    <th scope="col" className={styles.colSale}>Venta</th>
                    <th scope="col" className={styles.colDate}>Fecha</th>
                    <th scope="col" className={`${styles.colMoney} num`}>Total</th>
                    <th scope="col" className={`${styles.colMoney} num`}>Pagado</th>
                    <th scope="col" className={`${styles.colMoney} num`}>Saldo</th>
                    <th scope="col" className={styles.colStatus}>Estado pago</th>
                    <th scope="col" className={styles.colStatus}>Estado entrega</th>
                    <th scope="col" className={`${styles.colActions} num`}>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map(sale => (
                    <tr
                      key={sale.id}
                      className={styles.saleRow}
                      onClick={() => navigate(`/sales/${sale.id}`, saleOrigin)}
                    >
                      <td className={styles.colSale}>
                        <button
                          type="button"
                          className={listStyles.identityLink}
                          onClick={event => { event.stopPropagation(); navigate(`/sales/${sale.id}`, saleOrigin) }}
                          aria-label={`Ver venta #${sale.id}`}
                        >
                          #{sale.id}
                        </button>
                      </td>
                      <td className={styles.colDate}>
                        <span className={listStyles.dateCell}>{formatDateTime(sale.created_at)}</span>
                      </td>
                      <td className={`${styles.colMoney} ${listStyles.totalCell}`}>{formatCurrency(sale.total_amount)}</td>
                      <td className={`${styles.colMoney} ${listStyles.totalCell}`}>{formatCurrency(sale.amount_paid)}</td>
                      <td className={`${styles.colMoney} ${sale.debt_amount > 0 ? styles.debtCell : listStyles.totalCell}`}>
                        {formatCurrency(sale.debt_amount)}
                      </td>
                      <td className={styles.colStatus}>
                        <span className={'badge ' + (paymentStatusBadge[sale.payment_status] ?? 'badge--neutral')}>
                          {paymentStatusLabel[sale.payment_status] ?? sale.payment_status}
                        </span>
                      </td>
                      <td className={styles.colStatus}>
                        <span className={styles.deliveryText} data-status={sale.delivery_status}>
                          {deliveryStatusLabel[sale.delivery_status] ?? sale.delivery_status}
                        </span>
                      </td>
                      <td className={`${styles.colActions} num`}>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className="action-btn"
                            onClick={event => { event.stopPropagation(); navigate(`/sales/${sale.id}`, saleOrigin) }}
                            title={`Abrir venta #${sale.id}`}
                            aria-label={`Abrir venta #${sale.id}`}
                          >
                            <Eye size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </DataCard>
          </section>

          <section className={styles.salesSection} aria-labelledby="client-payments-heading">
            <h2 id="client-payments-heading" className={styles.sectionTitle}>Historial de pagos</h2>
            <DataCard>
              <DataTable
                loading={paymentsLoading}
                empty={payments.length === 0}
                error={paymentsError && payments.length === 0}
                errorText="No se pudieron cargar los pagos."
                onRetry={refetchPayments}
                loadingText="Cargando pagos..."
                emptyText="Este cliente aún no tiene pagos."
                minWidth="704px"
                fixedLayout
                skeletonRows={3}
                skeletonColumns={6}
                stickyFirstColumn
                cardList={paymentCards}
                cardSkeleton={paymentCardsSkeleton}
                currentPage={paymentsPage}
                hasNext={paymentsHasNext}
                onPageChange={setPaymentsPage}
                isPaginationLoading={paymentsFetching && !paymentsLoading}
              >
                <thead>
                  <tr>
                    <th scope="col" className={styles.colPayment}>Pago</th>
                    <th scope="col" className={styles.colDate}>Fecha</th>
                    <th scope="col" className={`${styles.colPaymentAmount} num`}>Monto</th>
                    <th scope="col" className={styles.colMethod}>Método</th>
                    <th scope="col">Referencia / nota</th>
                    <th scope="col" className={`${styles.colActions} num`}>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map(payment => (
                    <tr key={payment.id}>
                      <td className={styles.colPayment}>
                        <button
                          type="button"
                          className={listStyles.identityLink}
                          onClick={() => setSelectedPaymentId(payment.id)}
                          aria-label={`Ver pago #${payment.id}`}
                        >
                          #{payment.id}
                        </button>
                      </td>
                      <td className={styles.colDate}>
                        <span className={listStyles.dateCell}>{formatDateTime(payment.paid_at)}</span>
                      </td>
                      <td className={`${styles.colPaymentAmount} num`}>
                        <span className={styles.paymentAmount}>{formatCurrency(payment.amount)}</span>
                        <span className={styles.paymentCoverage}>
                          {coveredSalesLabel(payment.allocation_count)}
                        </span>
                      </td>
                      <td className={styles.colMethod}>{paymentMethodName(payment.payment_method)}</td>
                      <td className={styles.paymentTextCell}>
                        {payment.reference || payment.note ? (
                          <>
                            {payment.reference && (
                              <span className={styles.paymentReference} title={payment.reference}>
                                {payment.reference}
                              </span>
                            )}
                            {payment.note && (
                              <span
                                className={payment.reference ? styles.paymentNote : styles.paymentReference}
                                title={payment.note}
                              >
                                {payment.note}
                              </span>
                            )}
                          </>
                        ) : '—'}
                      </td>
                      <td className={`${styles.colActions} num`}>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className="action-btn"
                            onClick={() => setSelectedPaymentId(payment.id)}
                            title={`Ver detalle del pago de deuda #${payment.id}`}
                            aria-label={`Ver detalle del pago de deuda #${payment.id}`}
                          >
                            <Eye size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </DataCard>
          </section>
        </>
      )}

      {isEditOpen && client && (
        <CreateFormModal
          title={`Editar Cliente: ${client.name}`}
          fields={CLIENT_FIELDS}
          initialValues={{
            name: client.name,
            identity_card: client.identity_card || '',
            email: client.email || '',
            phone: client.phone || '',
          }}
          onSubmit={submitEditClient}
          onClose={() => setIsEditOpen(false)}
          onCreated={handleClientEdited}
        />
      )}

      {isPaymentOpen && client && (
        <ClientPaymentModal
          client={client}
          onClose={() => setIsPaymentOpen(false)}
          onSubmit={submitClientPayment}
          onSuccess={handlePaymentSuccess}
        />
      )}

      {selectedPaymentId !== null && client && (
        <ClientPaymentDetailModal
          clientId={client.id}
          clientName={client.name}
          paymentId={selectedPaymentId}
          onClose={() => setSelectedPaymentId(null)}
          onViewSale={saleId => {
            setSelectedPaymentId(null)
            navigate(`/sales/${saleId}`, saleOrigin)
          }}
        />
      )}
    </div>
  )
}
