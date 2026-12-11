import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Plus, Eye, Trash2 } from 'lucide-react'
import DataTable from '@/components/DataTable/DataTable'
import KpiStrip from '@/components/KpiStrip/KpiStrip'
import styles from './Sales.module.css'
import listStyles from '@/pages/listPage.module.css'
import PageHeader from '@/components/PageHeader/PageHeader'
import ProgressiveFilters from '@/components/ProgressiveFilters/ProgressiveFilters'
import DataCard from '@/components/DataCard/DataCard'
import InlineNotice from '@/components/InlineNotice/InlineNotice'
import DateFilterInput from '@/components/DateFilterInput/DateFilterInput'
import FilterSelect from '@/components/FilterSelect/FilterSelect'
import SearchSelect from '@/components/SearchSelect/SearchSelect'
import { clientsApi } from '@/lib/api/clients'
import { PAGE_LIMIT, paymentStatusLabel, paymentStatusBadge, deliveryStatusLabel, paymentMethodLabel } from '@/lib/constants'
import { formatCurrency, formatDateTime, formatNumber } from '@/lib/utils'
import { usersApi } from '@/lib/api/users'
import { useSales } from '@/hooks/useSales'
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm'
import ConfirmDeleteModal from '@/components/ConfirmDeleteModal/ConfirmDeleteModal'

const fetchUsers = (search: string) =>
  usersApi.getUserOptions({ search: search || undefined, skip: 0, limit: PAGE_LIMIT }).then(r => (r.data.items || []).map(u => ({ id: u.id, name: u.full_name })))

const fetchClients = (search: string) =>
  clientsApi.getClients({ search: search || undefined, skip: 0, limit: PAGE_LIMIT }).then(r => r.data.items || [])

export default function Sales() {
  const navigate = useNavigate()
  const location = useLocation()
  const [page, setPage] = useState(1)
  const routeMessage = (location.state as { successMessage?: string } | null)?.successMessage
  const [notice, setNotice] = useState<string | null>(routeMessage ?? null)

  useEffect(() => {
    if (!routeMessage) return
    navigate(location.pathname, { replace: true, state: null })
  }, [routeMessage, location.pathname, navigate])

  const [selectedUser, setSelectedUser] = useState<number | ''>('')
  const [selectedClient, setSelectedClient] = useState<number | ''>('')
  const [selectedClientLabel, setSelectedClientLabel] = useState('')
  const [selectedUserLabel, setSelectedUserLabel] = useState('')
  const [noClient, setNoClient] = useState(false)
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('')
  const [selectedDeliveryStatus, setSelectedDeliveryStatus] = useState('')
  const [selectedPaymentStatus, setSelectedPaymentStatus] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  const { sales, hasNext, stats, statsLoading, isLoading, isFetching, isError, refetch, deleteMutation } = useSales({
    page,
    filters: {
      user_id: selectedUser,
      client_id: selectedClient,
      no_client: noClient,
      payment_method: selectedPaymentMethod,
      delivery_status: selectedDeliveryStatus,
      payment_status: selectedPaymentStatus,
      start_date: startDate,
      end_date: endDate,
    },
  })

  const {
    target: saleToDelete,
    requestDelete: requestSaleDelete,
    close: closeSaleDelete,
    confirm: deleteSale,
  } = useDeleteConfirm<{ id: number; label: string }>(deleteMutation.mutateAsync)

  async function confirmSaleDelete() {
    await deleteSale()
    setNotice('Venta eliminada exitosamente.')
  }

  function clearFilters() {
    setSelectedUser('')
    setSelectedClient('')
    setSelectedClientLabel('')
    setNoClient(false)
    setSelectedPaymentMethod('')
    setSelectedUserLabel('')
    setSelectedDeliveryStatus('')
    setSelectedPaymentStatus('')
    setStartDate('')
    setEndDate('')
    setPage(1)
  }

  function renderCobroCell(debtAmount: number, totalAmount: number) {
    return (
      <div className={styles.cobroCell}>
        <span className={styles.cobroTotal}>
          {Number.isFinite(totalAmount) ? formatCurrency(totalAmount) : '—'}
        </span>
        {debtAmount > 0 && <span className={styles.cobroDebt}>Debe {formatCurrency(debtAmount)}</span>}
      </div>
    )
  }

  const porCobrar = Math.max(stats.totalAmountSum - stats.amountPaidSum, 0)

  const activeFilters = [
    ...(selectedClient || noClient ? [{ key: 'client', label: 'Cliente', value: noClient ? 'Sin cliente' : selectedClientLabel || `#${selectedClient}`, onRemove: () => { setSelectedClient(''); setSelectedClientLabel(''); setNoClient(false); setPage(1) } }] : []),
    ...(selectedPaymentStatus ? [{ key: 'payment', label: 'Estado de pago', value: paymentStatusLabel[selectedPaymentStatus] ?? selectedPaymentStatus, onRemove: () => { setSelectedPaymentStatus(''); setPage(1) } }] : []),
    ...(selectedUser ? [{ key: 'user', label: 'Usuario', value: selectedUserLabel || `#${selectedUser}`, onRemove: () => { setSelectedUser(''); setSelectedUserLabel(''); setPage(1) } }] : []),
    ...(selectedPaymentMethod ? [{ key: 'method', label: 'Método de pago', value: paymentMethodLabel[selectedPaymentMethod] ?? selectedPaymentMethod, onRemove: () => { setSelectedPaymentMethod(''); setPage(1) } }] : []),
    ...(selectedDeliveryStatus ? [{ key: 'delivery', label: 'Entrega', value: deliveryStatusLabel[selectedDeliveryStatus] ?? selectedDeliveryStatus, onRemove: () => { setSelectedDeliveryStatus(''); setPage(1) } }] : []),
    ...(startDate ? [{ key: 'start', label: 'Desde', value: startDate.split('-').reverse().join('/'), onRemove: () => { setStartDate(''); setPage(1) } }] : []),
    ...(endDate ? [{ key: 'end', label: 'Hasta', value: endDate.split('-').reverse().join('/'), onRemove: () => { setEndDate(''); setPage(1) } }] : []),
  ]
  const hasActiveFilters = activeFilters.length > 0

  return (
    <div className={listStyles.container}>
      <PageHeader
        activeLabel="Gestión"
        title="Ventas"
        action={
          <button className="btn-new" onClick={() => navigate('/sales/create')}>
            <Plus size={16} strokeWidth={2.5} />
            <span>Nueva Venta</span>
          </button>
        }
      />

      {notice && (
        <InlineNotice tone="success" onClose={() => setNotice(null)}>
          {notice}
        </InlineNotice>
      )}

      <KpiStrip loading={statsLoading} cards={[
        { label: 'Total vendido', value: formatCurrency(stats.totalAmountSum), kind: 'money' },
        { label: 'Cobrado', value: formatCurrency(stats.amountPaidSum), kind: 'money' },
        { label: 'Por cobrar', value: formatCurrency(porCobrar), kind: 'money', tone: porCobrar > 0 ? 'negative' : undefined },
        { label: 'Sin entregar', value: formatNumber(stats.undeliveredCount), kind: 'count' },
      ]} />

      <div className={listStyles.tableSection}>
        <ProgressiveFilters
          showSearch={false}
          primary={<><SearchSelect label="Cliente" filterKey="client" value={noClient ? -1 : selectedClient} onChange={(v, option) => { setNoClient(v === -1); setSelectedClient(v === -1 ? '' : v); setSelectedClientLabel(option?.name ?? ''); setPage(1) }} fetchOptions={fetchClients} emptyLabel="Todos" specialOption={{ value: -1, label: 'Sin cliente' }} /><FilterSelect filterKey="payment" label="Estado pago" value={selectedPaymentStatus} onChange={v => { setSelectedPaymentStatus(v); setPage(1) }} options={Object.entries(paymentStatusLabel).map(([value, label]) => ({ value, label }))} emptyLabel="Todos" /></>}
          secondary={<><SearchSelect label="Usuario" filterKey="user" value={selectedUser} onChange={(v, option) => { setSelectedUser(v); setSelectedUserLabel(option?.name ?? ''); setPage(1) }} fetchOptions={fetchUsers} emptyLabel="Todos" /><FilterSelect filterKey="method" label="Método pago" value={selectedPaymentMethod} onChange={v => { setSelectedPaymentMethod(v); setPage(1) }} options={Object.entries(paymentMethodLabel).map(([value, label]) => ({ value, label }))} emptyLabel="Todos" /><FilterSelect filterKey="delivery" label="Entrega" value={selectedDeliveryStatus} onChange={v => { setSelectedDeliveryStatus(v); setPage(1) }} options={Object.entries(deliveryStatusLabel).map(([value, label]) => ({ value, label }))} emptyLabel="Todos" /><DateFilterInput filterKey="start" value={startDate} onChange={v => { setStartDate(v); setPage(1) }} label="Fecha inicio" /><DateFilterInput filterKey="end" value={endDate} onChange={v => { setEndDate(v); setPage(1) }} label="Fecha fin" /></>}
          activeFilters={activeFilters}
          onClear={clearFilters}
        />

        <DataCard>
          <DataTable
            loading={isLoading}
            empty={sales.length === 0}
            error={isError && sales.length === 0}
            errorText="No se pudieron cargar las ventas."
            onRetry={refetch}
            loadingText="Cargando ventas..."
            emptyText="No se encontraron ventas."
            emptyAction={hasActiveFilters ? (
              <button className="btn-ghost" onClick={clearFilters}>Quitar filtros</button>
            ) : undefined}
            minWidth="940px"
            skeletonRows={5}
            skeletonColumns={8}
            stickyFirstColumn
            currentPage={page}
            hasNext={hasNext}
            onPageChange={setPage}
            isPaginationLoading={isFetching && !isLoading}
          >
            <thead>
              <tr>
                <th scope="col" className={styles.colSale}>Venta</th>
                <th scope="col" className={styles.colDate}>Fecha</th>
                <th scope="col" className={styles.colClient}>Cliente</th>
                <th scope="col" className={`${styles.colCobro} num`}>Total / Cobro</th>
                <th scope="col" className={styles.colPayment}>Estado pago</th>
                <th scope="col" className={styles.colDelivery}>Entrega</th>
                <th scope="col" className={styles.colUser}>Usuario</th>
                <th scope="col" className={`${styles.colActions} num`}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {sales.map(s => (
                <tr key={s.id}>
                  <td className={styles.colSale}>
                    <button
                      className={listStyles.identityLink}
                      onClick={() => navigate(`/sales/${s.id}`)}
                      title="Ver venta"
                      aria-label={`Ver venta #${s.id}`}
                    >
                      #{s.id}
                    </button>
                  </td>
                  <td className={styles.colDate}>
                    <span className={listStyles.dateCell}>{formatDateTime(s.created_at)}</span>
                  </td>
                  <td><span className={listStyles.customerCell}>{s.client?.name ?? <span className={styles.emptyCell}>Sin cliente</span>}</span></td>
                  <td className={`${styles.colCobro} num`}>{renderCobroCell(s.debt_amount, s.total_amount)}</td>
                  <td className={styles.colPayment}>
                    <span className={'badge ' + (paymentStatusBadge[s.payment_status] ?? 'badge--neutral')}>
                      {paymentStatusLabel[s.payment_status] ?? s.payment_status}
                    </span>
                  </td>
                  <td className={styles.colDelivery}>
                    <span className={styles.deliveryText} data-status={s.delivery_status}>
                      {deliveryStatusLabel[s.delivery_status] ?? s.delivery_status}
                    </span>
                  </td>
                  <td className={styles.colUser}><span className={styles.userCell}>{s.created_by?.full_name ?? 'Sin usuario'}</span></td>
                  <td className={`${styles.colActions} num`}>
                    <div className={styles.rowActions}>
                      <button
                        className="action-btn"
                        onClick={() => navigate(`/sales/${s.id}`)}
                        title="Ver venta"
                        aria-label={`Abrir venta #${s.id}`}
                      >
                        <Eye size={14} aria-hidden="true" />
                      </button>
                      <button
                        className="action-btn action-btn--destructive"
                        onClick={() => requestSaleDelete({ id: s.id, label: `Venta #${s.id}${s.client ? ` — ${s.client.name}` : ''}` })}
                        title="Eliminar venta"
                        aria-label={`Eliminar venta #${s.id}`}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </DataCard>
      </div>
      {saleToDelete && (
        <ConfirmDeleteModal
          title="Eliminar Venta"
          productName={saleToDelete.label}
          onConfirm={confirmSaleDelete}
          onClose={closeSaleDelete}
        />
      )}
    </div>
  )
}
