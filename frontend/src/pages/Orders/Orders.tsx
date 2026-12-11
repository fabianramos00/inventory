import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Eye, Trash2 } from 'lucide-react'
import DataTable from '@/components/DataTable/DataTable'
import listStyles from '@/pages/listPage.module.css'
import styles from './Orders.module.css'
import PageHeader from '@/components/PageHeader/PageHeader'
import ProgressiveFilters from '@/components/ProgressiveFilters/ProgressiveFilters'
import DataCard from '@/components/DataCard/DataCard'
import DateFilterInput from '@/components/DateFilterInput/DateFilterInput'
import FilterSelect from '@/components/FilterSelect/FilterSelect'
import SearchSelect from '@/components/SearchSelect/SearchSelect'
import { PAGE_LIMIT, orderStatusLabel, orderStatusBadge, orderPaymentStatusLabel } from '@/lib/constants'
import { formatCurrency, formatDate } from '@/lib/utils'
import { providersApi } from '@/lib/api/providers'
import ConfirmDeleteModal from '@/components/ConfirmDeleteModal/ConfirmDeleteModal'
import { useOrders } from '@/hooks/useOrders'
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm'

const fetchProviders = (search: string) =>
  providersApi.getProviders({ search: search || undefined, skip: 0, limit: PAGE_LIMIT }).then(r => (r.data.items || []).map(p => ({ id: p.id, name: p.name })))

export default function Orders() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)

  const [selectedProvider, setSelectedProvider] = useState<number | ''>('')
  const [selectedProviderLabel, setSelectedProviderLabel] = useState('')
  const [selectedPaymentStatus, setSelectedPaymentStatus] = useState('')
  const [selectedStatus, setSelectedStatus] = useState('')
  const [minDate, setMinDate] = useState('')
  const [maxDate, setMaxDate] = useState('')

  const { orders, hasNext, isLoading, isFetching, isError, refetch, deleteMutation } = useOrders({
    page,
    filters: {
      provider_id: selectedProvider,
      payment_status: selectedPaymentStatus,
      status: selectedStatus,
      min_date: minDate,
      max_date: maxDate,
    },
  })

  const {
    target: orderToDelete,
    requestDelete: requestOrderDelete,
    close: closeOrderDelete,
    confirm: confirmOrderDelete,
  } = useDeleteConfirm<{ id: number; label: string }>(deleteMutation.mutateAsync)

  function clearFilters() {
    setSelectedProvider('')
    setSelectedProviderLabel('')
    setSelectedPaymentStatus('')
    setSelectedStatus('')
    setMinDate('')
    setMaxDate('')
    setPage(1)
  }

  const activeFilters = [
    ...(selectedProvider ? [{ key: 'provider', label: 'Proveedor', value: selectedProviderLabel || `#${selectedProvider}`, onRemove: () => { setSelectedProvider(''); setSelectedProviderLabel(''); setPage(1) } }] : []),
    ...(selectedStatus ? [{ key: 'status', label: 'Estado', value: orderStatusLabel[selectedStatus] ?? selectedStatus, onRemove: () => { setSelectedStatus(''); setPage(1) } }] : []),
    ...(selectedPaymentStatus ? [{ key: 'payment', label: 'Estado de pago', value: orderPaymentStatusLabel[selectedPaymentStatus] ?? selectedPaymentStatus, onRemove: () => { setSelectedPaymentStatus(''); setPage(1) } }] : []),
    ...(minDate ? [{ key: 'min', label: 'Desde', value: minDate.split('-').reverse().join('/'), onRemove: () => { setMinDate(''); setPage(1) } }] : []),
    ...(maxDate ? [{ key: 'max', label: 'Hasta', value: maxDate.split('-').reverse().join('/'), onRemove: () => { setMaxDate(''); setPage(1) } }] : []),
  ]
  const hasActiveFilters = activeFilters.length > 0

  return (
    <div className={listStyles.container}>
      <PageHeader
        activeLabel="Gestión"
        title="Pedidos de Compra"
        action={
          <button className="btn-new" onClick={() => navigate('/orders/create')}>
            <Plus size={16} strokeWidth={2.5} />
            <span>Nuevo Pedido</span>
          </button>
        }
      />

      <div className={listStyles.tableSection}>
         <ProgressiveFilters className={styles.orderFilters} showSearch={false}
           primary={<><SearchSelect label="Proveedor" filterKey="provider" value={selectedProvider} onChange={(v, option) => { setSelectedProvider(v); setSelectedProviderLabel(option?.name ?? ''); setPage(1) }} fetchOptions={fetchProviders} emptyLabel="Todos" /><FilterSelect filterKey="status" label="Estado" value={selectedStatus} onChange={v => { setSelectedStatus(v); setPage(1) }} options={Object.entries(orderStatusLabel).filter(([value]) => value !== 'delivered').map(([value, label]) => ({ value, label }))} emptyLabel="Todos" /></>}
           secondary={<><FilterSelect filterKey="payment" label="Estado pago" value={selectedPaymentStatus} onChange={v => { setSelectedPaymentStatus(v); setPage(1) }} options={Object.entries(orderPaymentStatusLabel).map(([value, label]) => ({ value, label }))} /><DateFilterInput filterKey="min" value={minDate} onChange={v => { setMinDate(v); setPage(1) }} label="Fecha inicio" /><DateFilterInput filterKey="max" value={maxDate} onChange={v => { setMaxDate(v); setPage(1) }} label="Fecha fin" /></>}
           activeFilters={activeFilters}
           onClear={clearFilters}
        />

        <DataCard>
          <DataTable
            loading={isLoading}
            empty={orders.length === 0}
            error={isError && orders.length === 0}
            errorText="No se pudieron cargar los pedidos."
            onRetry={refetch}
            loadingText="Cargando pedidos..."
            emptyText="No se encontraron pedidos."
            emptyAction={hasActiveFilters ? (
              <button className="btn-ghost" onClick={clearFilters}>Quitar filtros</button>
            ) : undefined}
            minWidth="720px"
            skeletonRows={5}
            skeletonColumns={6}
            stickyFirstColumn
            currentPage={page}
            hasNext={hasNext}
            onPageChange={setPage}
            isPaginationLoading={isFetching && !isLoading}
          >
            <thead>
              <tr>
                <th scope="col" className={styles.colOrder}>Pedido</th>
                <th scope="col" className={styles.colDate}>Fecha</th>
                <th scope="col" className={styles.colProvider}>Proveedor</th>
                <th scope="col" className={`${styles.colTotal} num`}>Total</th>
                <th scope="col" className={styles.colStatus}>Estado</th>
                <th scope="col" className={`${styles.colActions} num`}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {orders.map(o => (
                <tr key={o.id}>
                  <td className={styles.colOrder}>
                    <button
                      className={listStyles.identityLink}
                      onClick={() => navigate(`/orders/${o.id}`)}
                      title="Ver pedido"
                      aria-label={`Ver pedido #${o.id}`}
                    >
                      #{o.id}
                    </button>
                  </td>
                  <td className={styles.colDate}>
                    <span className={listStyles.dateCell}>{formatDate(o.order_date)}</span>
                  </td>
                  <td className={styles.colProvider}><span className={listStyles.customerCell}>{o.provider.name}</span></td>
                  <td className={`${styles.colTotal} num`}><span className={listStyles.totalCell}>{formatCurrency(o.total_amount)}</span></td>
                  <td className={styles.colStatus}>
                    <div className={styles.statusCell}>
                      <span className={'badge ' + (orderStatusBadge[o.status] ?? 'badge--neutral')}>
                        {orderStatusLabel[o.status] ?? o.status}
                      </span>
                      <span className={`${styles.payLine} ${o.payment_status === 'paid' ? styles.payPaid : ''}`}>
                        Pago: {orderPaymentStatusLabel[o.payment_status] ?? o.payment_status}
                      </span>
                    </div>
                  </td>
                  <td className={`${styles.colActions} num`}>
                    <div className={styles.rowActions}>
                      <button
                        className="action-btn"
                        onClick={() => navigate(`/orders/${o.id}`)}
                        title="Ver pedido"
                        aria-label={`Abrir pedido #${o.id}`}
                      >
                        <Eye size={14} aria-hidden="true" />
                      </button>
                      <button
                        className="action-btn action-btn--destructive"
                        onClick={() => requestOrderDelete({ id: o.id, label: `Pedido #${o.id} — ${o.provider.name}` })}
                        title="Eliminar pedido"
                        aria-label={`Eliminar pedido #${o.id}`}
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
      {orderToDelete && (
        <ConfirmDeleteModal
          title="Eliminar Pedido"
          productName={orderToDelete.label}
          onConfirm={confirmOrderDelete}
          onClose={closeOrderDelete}
        />
      )}
    </div>
  )
}
