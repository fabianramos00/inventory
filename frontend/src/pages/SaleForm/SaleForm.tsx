import { useState, useEffect, useRef, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft, Search, X, Loader, Package, Plus, Pencil, Check, Trash2, Wallet } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import styles from '../formPage.module.css'
import saleStyles from './SaleForm.module.css'
import FormPageSkeleton from '../FormPageSkeleton'
import { salesApi } from '@/lib/api/sales'
import { getAPIErrorMessage, getApiErrorCode } from '@/lib/apiError'
import { clientsApi } from '@/lib/api/clients'
import { inventoryApi } from '@/lib/api/inventory'
import CreateFormModal from '@/components/CreateFormModal/CreateFormModal'
import ConfirmDeleteModal from '@/components/ConfirmDeleteModal/ConfirmDeleteModal'
import SearchSelect from '@/components/SearchSelect/SearchSelect'
import Dropdown from '@/components/Dropdown/Dropdown'
import SalePaymentModal from '@/components/SalePaymentModal/SalePaymentModal'
import ClientPaymentDetailModal from '@/components/ClientPaymentDetailModal/ClientPaymentDetailModal'
import InlineNotice from '@/components/InlineNotice/InlineNotice'
import ErrorState from '@/components/ErrorState/ErrorState'
import NumericInput from '@/components/NumericInput/NumericInput'
import DiscardChangesModal from './DiscardChangesModal'
import { paymentStatusLabel, paymentStatusBadge, deliveryStatusLabel, deliveryStatusBadge, paymentMethodLabel } from '@/lib/constants'
import { formatDateTime, formatCurrency, safeNumber } from '@/lib/utils'
import { invalidateSaleData } from '@/lib/saleCache'
import { useSale, type SaleItemView } from '@/hooks/useSale'
import { useDebouncedFetch } from '@/hooks/useDebouncedFetch'
import { useClickOutside } from '@/hooks/useClickOutside'
import { useFloatingMenu } from '@/hooks/useFloatingMenu'
import { CLIENT_FIELDS, buildClientCreatePayload } from '@/lib/formFields'
import { buildCreateSalePayload } from './salePayload'
import type { Product, FilterOption, PaymentStatus, Sale, SalePayment } from '@/types'

interface SaleItemDraft {
  id?: number
  product_id: number
  product_name: string
  product_sku: string
  product_default_price: number
  product_stock: number
  product_category: string
  product_brand: string
  product_material: string
  quantity: string
  delivered_quantity: string
  unit_price: string
}

const PAYMENT_METHOD_OPTIONS = [
  { value: 'cash', label: 'Efectivo' },
  { value: 'debit', label: 'Débito' },
  { value: 'credit', label: 'Crédito' },
]

function paymentMethodName(method: string | null): string {
  return (method && paymentMethodLabel[method]) || 'Sin especificar'
}

function itemFieldPrefix(isCreateMode: boolean, item: SaleItemDraft): string {
  if (isCreateMode) return `create-item-${item.product_id}`
  return item.id ? `item-${item.id}` : `pending-${item.product_id}`
}

function fieldClass(error: unknown): string {
  return `form-input${error ? ` ${styles.inputError}` : ''}`
}

function itemSubtotal(item: SaleItemDraft): number {
  const price = item.unit_price !== '' ? parseFloat(item.unit_price) || 0 : item.product_default_price
  return price * Number(item.quantity)
}

export default function SaleForm() {
  const navigate = useNavigate()
  const location = useLocation()
  const returnTo = (location.state as { from?: string } | null)?.from ?? '/sales'
  const { id } = useParams<{ id?: string }>()
  const isCreateMode = !id
  const queryClient = useQueryClient()

  const { sale, saleItems, payments, paymentsHasNext, paymentsLoading, paymentsFetching, paymentsError, loadMorePayments, retryPayments, retrySale, retryItems, isLoading: pageLoading, error: saleError, itemsError: saleItemsError } = useSale(id)

  const [items, setItems] = useState<SaleItemDraft[]>([])
  const [isEditingItems, setIsEditingItems] = useState(false)
  const itemsEditable = isCreateMode || isEditingItems

  const [isEditingDetails, setIsEditingDetails] = useState(false)
  const detailsEditable = isCreateMode || isEditingDetails
  const [isSaving, setIsSaving] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [savingItemId, setSavingItemId] = useState<number | null>(null)
  const [deletingItemId, setDeletingItemId] = useState<number | null>(null)
  const [itemError, setItemError] = useState<{ productId: number; message: string } | null>(null)

  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [showDiscardModal, setShowDiscardModal] = useState(false)
  const [showCreateClient, setShowCreateClient] = useState(false)
  const [showPaymentModal, setShowPaymentModal] = useState(false)
  const [paymentToDelete, setPaymentToDelete] = useState<SalePayment | null>(null)
  const [paymentDetailId, setPaymentDetailId] = useState<number | null>(null)
  const [deletingPaymentId, setDeletingPaymentId] = useState<number | null>(null)
  const [successNotice, setSuccessNotice] = useState<string | null>(null)
  const payButtonRef = useRef<HTMLButtonElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const amountPaidRef = useRef<HTMLInputElement>(null)
  const paymentMethodFieldRef = useRef<HTMLDivElement>(null)

  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('pending')
  const [paymentMethod, setPaymentMethod] = useState<string>('')
  const [amountPaid, setAmountPaid] = useState('0')

  const [clientId, setClientId] = useState<number | ''>('')
  const [selectedClient, setSelectedClient] = useState<FilterOption | null>(null)
  const [clientError, setClientError] = useState<string | null>(null)
  const clientFieldRef = useRef<HTMLDivElement>(null)

  const [productSearch, setProductSearch] = useState('')
  const [productSearchOpen, setProductSearchOpen] = useState(false)
  const productSearchRef = useRef<HTMLDivElement>(null)
  const productSearchInputRef = useRef<HTMLInputElement>(null)
  const productResultsRef = useRef<HTMLDivElement>(null)
  const [productFocusedIndex, setProductFocusedIndex] = useState(-1)

  const [apiError, setApiError] = useState<string | null>(null)
  const [itemsError, setItemsError] = useState<string | null>(null)

  const { data: productResults, loading: productLoading } = useDebouncedFetch(
    () => inventoryApi.getProducts({ search: productSearch, skip: 0, limit: 8 }).then(res => res.data.items || []),
    [productSearch],
    300,
    itemsEditable && productSearch.trim() !== '',
  )

  useClickOutside(productSearchRef, () => setProductSearchOpen(false), productSearchOpen, productResultsRef)

  const { panelProps: productResultsPanelProps } = useFloatingMenu({
    open: productSearchOpen,
    anchor: productSearchInputRef,
    panel: productResultsRef,
    width: 'trigger',
  })

  useEffect(() => {
    if (!productSearchOpen || productFocusedIndex < 0) return
    const option = productResultsRef.current
      ?.querySelector<HTMLElement>(`[data-index="${productFocusedIndex}"]`)
    if (option && typeof option.scrollIntoView === 'function') {
      option.scrollIntoView({ block: 'nearest' })
    }
  }, [productSearchOpen, productFocusedIndex])

  useEffect(() => {
    if (!isCreateMode) return
    const handler = (e: BeforeUnloadEvent) => {
      if (items.length > 0) e.preventDefault()
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [isCreateMode, items.length])

  function handleStartEditItems() {
    if (!sale) return
    setItems(saleItems.map(item => ({
      id: item.id,
      product_id: item.product_id,
      product_name: item.product_name,
      product_sku: item.product_sku,
      product_default_price: item.unit_price,
      product_stock: 0,
      product_category: item.product_category,
      product_brand: item.product_brand,
      product_material: item.product_material,
      quantity: String(item.quantity),
      delivered_quantity: String(item.delivered_quantity),
      unit_price: String(item.unit_price),
    })))
    setIsEditingItems(true)
    setItemError(null)
  }

  function handleCancelEditItems() {
    setIsEditingItems(false)
    setItems([])
    setProductSearch('')
    setProductSearchOpen(false)
    setProductFocusedIndex(-1)
    setItemError(null)
  }

  function handleStartEditDetails() {
    if (!sale) return
    setClientId(sale.client?.id ?? '')
    setSelectedClient(sale.client ? { id: sale.client.id, name: sale.client.name } : null)
    setClientError(null)
    setIsEditingDetails(true)
  }

  function handleCancelEditDetails() {
    setIsEditingDetails(false)
    setClientError(null)
  }

  async function handleSaveDetails() {
    if (!sale) return
    if (sale.debt_amount > 0 && !clientId) {
      setClientError('Una venta con saldo pendiente requiere un cliente.')
      clientFieldRef.current?.querySelector('button')?.focus()
      return
    }
    setIsSaving(true)
    setApiError(null)
    try {
      const res = await salesApi.updateSale(sale.id, {
        client_id: clientId || null,
      })
      queryClient.setQueryData(['sale', sale.id], res.data)
      invalidateSaleData(queryClient, sale.id)
      setClientError(null)
      setIsEditingDetails(false)
      setSuccessNotice('Venta actualizada exitosamente.')
    } catch (err) {
      setApiError(getAPIErrorMessage(err, 'Error al guardar los detalles de la venta. Intenta de nuevo.'))
    } finally {
      setIsSaving(false)
    }
  }

  function handlePaymentSuccess(updatedSale: Sale, amount: number) {
    setShowPaymentModal(false)
    setApiError(null)
    queryClient.setQueryData(['sale', updatedSale.id], updatedSale)
    invalidateSaleData(queryClient, updatedSale.id)
    setSuccessNotice(`Pago de ${formatCurrency(amount)} registrado. Saldo pendiente: ${formatCurrency(updatedSale.debt_amount)}.`)
    requestAnimationFrame(() => {
      if (payButtonRef.current) payButtonRef.current.focus()
      else titleRef.current?.focus()
    })
  }

  async function handleDeletePayment() {
    if (!sale || !paymentToDelete) return
    setDeletingPaymentId(paymentToDelete.id)
    try {
      const res = await salesApi.deleteSalePayment(sale.id, paymentToDelete.id)
      queryClient.setQueryData(['sale', sale.id], res.data)
      invalidateSaleData(queryClient, sale.id)
      setSuccessNotice(`Pago eliminado. Saldo pendiente: ${formatCurrency(res.data.debt_amount)}.`)
      setApiError(null)
      setPaymentToDelete(null)
    } catch (err) {
      if (getApiErrorCode(err) === 'PAYMENT_LINKED_TO_CLIENT_PAYMENT') {
        const message = 'Este pago forma parte de un pago de deuda y no se puede eliminar.'
        setApiError(message)
        throw new Error(message, { cause: err })
      }
      setApiError(getAPIErrorMessage(err, 'No se pudo eliminar el pago. Intenta de nuevo.'))
      throw err
    } finally {
      setDeletingPaymentId(null)
    }
  }

  async function handleDeleteSale() {
    if (!sale) return
    try {
      await salesApi.deleteSale(sale.id)
    } catch (err) {
      if (getApiErrorCode(err) === 'SALE_HAS_CLIENT_PAYMENTS') {
        throw new Error('Esta venta tiene pagos de deuda asociados; no se puede eliminar.', { cause: err })
      }
      throw err
    }
    invalidateSaleData(queryClient)
    navigate(returnTo, { state: { successMessage: 'Venta eliminada exitosamente.' } })
  }

  async function submitCreateClient(values: Record<string, string>) {
    const res = await clientsApi.createClient(buildClientCreatePayload(values))
    return res.data
  }

  function handleClientCreated(client: { id: number; name: string }) {
    setSelectedClient(client)
    setClientId(client.id)
    setShowCreateClient(false)
  }

  function handleAddItem(product: Product) {
    setProductSearch('')
    setProductSearchOpen(false)
    setProductFocusedIndex(-1)
    // Combobox pattern: focus stays on the input after selecting an option.
    productSearchInputRef.current?.focus()
    if ((product.stock_quantity ?? 0) === 0) return
    if (items.some(i => i.product_id === product.id)) return
    const defaultPrice = product.sale_price ?? product.price ?? 0
    setItems(prev => [...prev, {
      product_id: product.id,
      product_name: product.name,
      product_sku: product.sku,
      product_default_price: defaultPrice,
      product_stock: product.stock_quantity ?? 0,
      product_category: product.category?.name ?? '',
      product_brand: product.brand?.name ?? '',
      product_material: product.material?.name ?? '',
      quantity: '1',
      delivered_quantity: '1',
      unit_price: defaultPrice > 0 ? String(defaultPrice) : '',
    }])
  }

  function updateItem(productId: number, field: 'quantity' | 'delivered_quantity' | 'unit_price', value: string) {
    setItems(prev => prev.map(item => {
      if (item.product_id !== productId) return item
      if (field === 'quantity' && (isCreateMode || !item.id)) {
        // Empty is valid while editing; the input restores the default on blur.
        if (value.trim() === '') {
          return { ...item, quantity: '', ...(isCreateMode && { delivered_quantity: '' }) }
        }
        const limited = Math.min(parseFloat(value) || 0, item.product_stock)
        return {
          ...item,
          quantity: String(limited),
          ...(isCreateMode && { delivered_quantity: String(limited) }),
        }
      }
      return { ...item, [field]: value }
    }))
  }

  function stockErrorMessage(err: unknown, fallback: string) {
    const detail = getAPIErrorMessage(err, fallback)
    if (detail.includes('Insufficient stock')) {
      const match = detail.match(/Available: (\d+), Requested: (\d+)/)
      if (match) return `Stock insuficiente. Disponible: ${match[1]}, solicitado: ${match[2]}`
    }
    return detail
  }

  async function handleRemoveItem(productId: number) {
    const item = items.find(i => i.product_id === productId)
    if (!item) return
    if (!item.id) {
      setItems(prev => prev.filter(i => i.product_id !== productId))
      return
    }
    if (!sale) return
    setDeletingItemId(item.id)
    try {
      await salesApi.deleteSaleItem(sale.id, item.id)
      invalidateSaleData(queryClient, sale.id)
      setItems(prev => prev.filter(i => i.product_id !== productId))
    } catch (err) {
      setItemError({ productId, message: getAPIErrorMessage(err, 'Error al eliminar el artículo') })
    } finally {
      setDeletingItemId(null)
    }
  }

  async function handleSaveItem(productId: number) {
    const item = items.find(i => i.product_id === productId)
    if (!item || !sale) return

    if (item.id) {
      setSavingItemId(item.id)
      try {
        await salesApi.updateSaleItem(sale.id, item.id, {
          quantity: parseFloat(item.quantity) || 1,
          delivered_quantity: parseFloat(item.delivered_quantity) || 0,
          unit_price: item.unit_price !== '' ? parseFloat(item.unit_price) || null : null,
        })
        invalidateSaleData(queryClient, sale.id)
        setItemError(null)
      } catch (err) {
        setItemError({ productId, message: stockErrorMessage(err, 'Error al actualizar el artículo') })
      } finally {
        setSavingItemId(null)
      }
      return
    }

    try {
      const res = await salesApi.addSaleItem(sale.id, {
        product_id: item.product_id,
        quantity: parseFloat(item.quantity) || 1,
        delivered_quantity: parseFloat(item.delivered_quantity) || 0,
        unit_price: item.unit_price !== '' ? parseFloat(item.unit_price) || null : null,
      })
      queryClient.setQueryData(['sale', sale.id], res.data)
      invalidateSaleData(queryClient, sale.id)
      const freshItems = await queryClient.fetchQuery<SaleItemView[]>({
        queryKey: ['saleItems', sale.id],
        queryFn: () =>
          salesApi
            .getSaleItems(sale.id, { skip: 0, limit: 100 })
            .then(r =>
              r.data.items.map(saleItem => ({
                ...saleItem,
                product_category: saleItem.category_name ?? '',
                product_brand: saleItem.brand_name ?? '',
                product_material: saleItem.material_name ?? '',
              }))
            ),
        staleTime: 0,
      })
      const newItem = freshItems?.find(i => i.product_id === productId)
      if (newItem) {
        setItems(prev => prev.map(i => i.product_id === productId ? { ...i, id: newItem.id } : i))
      }
      setItemError(null)
    } catch (err) {
      setItemError({ productId, message: stockErrorMessage(err, 'Error al agregar el artículo') })
    }
  }

  const draftTotal = items.reduce((acc, item) => acc + itemSubtotal(item), 0)

  useEffect(() => {
    if (!isCreateMode) return
    const paid = parseFloat(amountPaid) || 0
    if (paid === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- derive payment status from the amount paid
      setPaymentStatus('pending')
    } else if (paid >= draftTotal && draftTotal > 0) {
      setPaymentStatus('paid')
    } else if (paid > 0) {
      setPaymentStatus('partial')
    }
  }, [isCreateMode, amountPaid, draftTotal])

  const displayTotal = isCreateMode ? draftTotal : isEditingItems ? draftTotal : sale?.total_amount ?? 0
  const displayDebt = displayTotal - (isCreateMode ? safeNumber(amountPaid, 0) : sale?.amount_paid ?? 0)
  const amountPaidError = (() => {
    if (!isCreateMode) return null
    const paid = parseFloat(amountPaid)
    if (!isNaN(paid) && paid > displayTotal) return `máx. $ ${displayTotal.toFixed(2)}`
    return null
  })()
  const missingPaymentMethod = isCreateMode && (parseFloat(amountPaid) || 0) > 0 && !paymentMethod

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!isCreateMode) return
    setApiError(null)
    setItemsError(null)

    if (items.length === 0) {
      setItemsError('Agrega al menos un producto a la venta.')
      productSearchInputRef.current?.focus()
      return
    }
    for (const item of items) {
      const quantity = Number(item.quantity)
      if (!Number.isFinite(quantity) || quantity < 1) {
        document.getElementById(`${itemFieldPrefix(isCreateMode, item)}-quantity`)?.focus()
        return
      }
      const delivered = Number(item.delivered_quantity)
      if (!Number.isFinite(delivered) || delivered > quantity) {
        document.getElementById(`${itemFieldPrefix(isCreateMode, item)}-delivered`)?.focus()
        return
      }
    }
    const paid = parseFloat(amountPaid) || 0
    if (paid > draftTotal) {
      amountPaidRef.current?.focus()
      return
    }
    if (paid > 0 && !paymentMethod) {
      paymentMethodFieldRef.current?.querySelector('button')?.focus()
      return
    }
    if (paid < draftTotal && !clientId) {
      setClientError('Una venta con saldo pendiente requiere un cliente.')
      clientFieldRef.current?.querySelector('button')?.focus()
      return
    }
    setClientError(null)

    setIsSubmitting(true)
    try {
      const payload = buildCreateSalePayload({
        paymentMethod,
        amountPaid,
        clientId,
        items,
      })
      await salesApi.createSale(payload)
      invalidateSaleData(queryClient)
      navigate(returnTo, { state: { successMessage: 'Venta creada exitosamente.' } })
    } catch (error) {
      setApiError(getAPIErrorMessage(error, 'Error al crear la venta.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleCancelCreate = useCallback(() => {
    if (items.length > 0) {
      setShowDiscardModal(true)
      return
    }
    navigate(returnTo)
  }, [items.length, navigate, returnTo])

  function handleDropdownKeyDown(
    e: React.KeyboardEvent,
    optionsCount: number,
    currentIndex: number,
    onMove: (index: number) => void,
    onSelect: (index: number) => void,
    onClose: () => void
  ) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      onMove(Math.min(currentIndex + 1, optionsCount - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      onMove(Math.max(currentIndex - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (currentIndex >= 0 && currentIndex < optionsCount) {
        onSelect(currentIndex)
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      // The menu may live inside a modal: only the menu closes.
      e.stopPropagation()
      onClose()
    }
  }

  const canPay = !isCreateMode && !!sale && sale.debt_amount > 0 && sale.payment_status !== 'paid'

  if (!isCreateMode && pageLoading) {
    return (
      <FormPageSkeleton label="Cargando venta" className={saleStyles.salePage}>
        <div className={saleStyles.saleGrid}>
          <div className={saleStyles.leftColumn}>
            <section className={styles.card}>
              <span className={styles.skeletonCardTitle} />
              <span className={styles.skeletonSearch} />
              {[1, 2].map(item => <span key={item} className={styles.skeletonItem} />)}
            </section>
          </div>
          <div className={styles.rightColumn}>
            <section className={styles.card}>
              <span className={styles.skeletonCardTitle} />
              <span className={styles.skeletonRow} />
              <span className={styles.skeletonRow} />
              <span className={styles.skeletonTotal} />
            </section>
            <section className={styles.card}>
              <span className={styles.skeletonCardTitle} />
              {[1, 2, 3].map(item => <span key={item} className={styles.skeletonField} />)}
            </section>
          </div>
        </div>
      </FormPageSkeleton>
    )
  }

  if (!isCreateMode && !sale) {
    return (
      <div className={`${styles.pageContainer} ${saleStyles.salePage}`}>
        <section className={`${styles.card} ${styles.emptyState}`}>
          <h1 className={styles.pageTitle}>Venta no disponible</h1>
          <ErrorState
            message={saleError ? 'No se pudo cargar la venta.' : 'La venta ya no existe.'}
            onRetry={saleError ? retrySale : undefined}
            bare
          />
          <button type="button" className="btn-ghost" onClick={() => navigate(returnTo)}>
            <ChevronLeft size={15} />
            Volver a ventas
          </button>
        </section>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className={`${styles.pageContainer} ${saleStyles.salePage}`}>
      <div className={styles.pageHeader}>
        <div className={styles.headerLeft}>
          <button
            type="button"
            onClick={isCreateMode ? handleCancelCreate : () => navigate(returnTo)}
            className={`${styles.backButton} ${saleStyles.saleBackButton}`}
            title={returnTo === '/sales' ? 'Volver a ventas' : 'Volver'}
            aria-label={returnTo === '/sales' ? 'Volver a ventas' : 'Volver'}
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <div className={styles.headerContent}>
            <div className={styles.breadcrumb}>
              <span>Ventas</span>
              <span className={styles.breadcrumbDivider}>/</span>
              <span className={styles.breadcrumbActive}>
                {isCreateMode ? 'Nueva venta' : `Venta #${sale?.id}`}
              </span>
            </div>
            <div className={styles.titleRow}>
              <h1 ref={titleRef} tabIndex={-1} className={styles.pageTitle}>
                {isCreateMode ? 'Crear venta' : (sale?.client?.name ?? 'Sin cliente')}
              </h1>
              {!isCreateMode && sale && (
                <span className={`badge ${paymentStatusBadge[sale.payment_status] ?? 'badge--neutral'}`}>
                  {paymentStatusLabel[sale.payment_status] ?? sale.payment_status}
                </span>
              )}
            </div>
          </div>
        </div>
        {isCreateMode && (
          <div className={styles.headerActions}>
            <button type="button" onClick={handleCancelCreate} className="btn-ghost">
              Cancelar
            </button>
          </div>
        )}
        {canPay && (
          <div className={styles.headerActions}>
            <button
              ref={payButtonRef}
              type="button"
              className="btn-primary"
              onClick={() => setShowPaymentModal(true)}
            >
              <Wallet size={15} />
              Pagar
            </button>
          </div>
        )}
      </div>

      {successNotice && (
        <InlineNotice tone="success" onClose={() => setSuccessNotice(null)}>
          {successNotice}
        </InlineNotice>
      )}

      {apiError && <div className={styles.errorBox} role="alert">{apiError}</div>}

      <div className={saleStyles.saleGrid}>
        <div className={saleStyles.leftColumn}>
          <section className={styles.card}>
            {isCreateMode ? (
              <h2 className={styles.cardTitle}>Productos</h2>
            ) : (
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>Productos</h2>
                <div className={styles.cardActions}>
                  {isEditingItems ? (
                    <button type="button" onClick={handleCancelEditItems} className="btn-ghost">
                      <X size={15} />
                      Cancelar
                    </button>
                  ) : (
                    <button type="button" onClick={handleStartEditItems} className="btn-ghost">
                      <Pencil size={15} />
                      Editar
                    </button>
                  )}
                </div>
              </div>
            )}

            {itemsEditable && (
              <div className={styles.productSearchWrapper} ref={productSearchRef}>
                <label className={saleStyles.productSearchLabel} htmlFor="sale-product-search">
                  Buscar producto
                </label>
                <div className={styles.productSearchField}>
                  <Search size={14} className={styles.searchIcon} />
                  <input
                    id="sale-product-search"
                    ref={productSearchInputRef}
                    type="text"
                    className={`${styles.productSearchInput} ${itemsError ? styles.inputError : ''}`}
                    placeholder={isCreateMode ? 'Buscar producto por nombre o SKU...' : 'Agregar producto por nombre o SKU...'}
                    aria-label="Buscar producto"
                    aria-invalid={itemsError ? true : undefined}
                    aria-describedby={itemsError ? 'sale-items-error' : undefined}
                    value={productSearch}
                    onChange={e => {
                      setProductSearch(e.target.value)
                      setProductSearchOpen(e.target.value.trim() !== '')
                      setProductFocusedIndex(-1)
                    }}
                    onKeyDown={e => handleDropdownKeyDown(
                      e,
                      productResults.length,
                      productFocusedIndex,
                      setProductFocusedIndex,
                      (idx) => {
                        const product = productResults[idx]
                        if (product) handleAddItem(product)
                      },
                      () => {
                        setProductSearchOpen(false)
                        setProductFocusedIndex(-1)
                      }
                    )}
                    autoComplete="off"
                    aria-expanded={productSearchOpen}
                    aria-controls={isCreateMode ? 'product-search-listbox' : 'product-results-list'}
                    aria-activedescendant={
                      productSearchOpen && productFocusedIndex >= 0
                        ? `sale-product-option-${productFocusedIndex}`
                        : undefined
                    }
                    aria-autocomplete="list"
                    role="combobox"
                  />
                  {productLoading && <Loader size={13} className={styles.searchSpinner} />}
                </div>
                {itemsError && (
                  <span className={styles.fieldError} id="sale-items-error">{itemsError}</span>
                )}
                {productSearchOpen && createPortal(
                  <div
                    {...productResultsPanelProps}
                    ref={productResultsRef}
                    className={styles.productResults}
                    id={isCreateMode ? 'product-search-listbox' : 'product-results-list'}
                    role="listbox"
                    onKeyDown={e => handleDropdownKeyDown(
                      e,
                      productResults.length,
                      productFocusedIndex,
                      setProductFocusedIndex,
                      (idx) => {
                        const product = productResults[idx]
                        if (product) handleAddItem(product)
                      },
                      () => {
                        setProductSearchOpen(false)
                        setProductFocusedIndex(-1)
                      }
                    )}
                  >
                    {productLoading ? (
                      <div
                        className={`${styles.productOption} ${styles.optionLoading}`}
                        role="option"
                        aria-disabled="true"
                      >
                        <Loader size={14} className={styles.spinner} aria-hidden="true" />
                        <span className={saleStyles.srOnly}>Cargando…</span>
                      </div>
                    ) : productResults.length === 0 ? (
                      <div
                        className={`${styles.productOption} ${styles.productOptionEmpty}`}
                        role="option"
                        aria-disabled="true"
                      >
                        Sin resultados
                      </div>
                    ) : (
                      productResults.map((product, idx) => {
                        const isAdded = items.some(i => i.product_id === product.id)
                        const hasNoStock = (product.stock_quantity ?? 0) === 0
                        return (
                          <button
                            key={product.id}
                            type="button"
                            disabled={hasNoStock}
                            role="option"
                            aria-selected={isAdded}
                            aria-disabled={hasNoStock || undefined}
                            id={`sale-product-option-${idx}`}
                            tabIndex={-1}
                            className={`${styles.productOption} ${styles.productOptionStacked} ${isAdded ? styles.productOptionAdded : ''} ${hasNoStock ? styles.productOptionDisabled : ''} ${idx === productFocusedIndex ? saleStyles.productOptionFocused : ''}`}
                            onClick={() => handleAddItem(product)}
                            title={hasNoStock ? 'Sin stock disponible' : ''}
                            data-index={idx}
                          >
                            <div className={styles.productOptionName} title={product.name}>{product.name}</div>
                            <div className={styles.productOptionRow}>
                              <div className={styles.productOptionInfo}>
                                <span className={styles.productOptionSku}>{product.sku}</span>
                                {product.size_value && <span className={styles.productOptionSize}>{product.size_value} {product.measurement_unit?.abbreviation}</span>}
                                <div className={styles.productOptionTags}>
                                  {product.category?.name && <span className={styles.productOptionTag}>{product.category.name}</span>}
                                  {product.brand?.name && <span className={styles.productOptionTag}>{product.brand.name}</span>}
                                  {product.material?.name && <span className={styles.productOptionTag}>{product.material.name}</span>}
                                </div>
                              </div>
                              <div className={styles.productOptionMeta}>
                                <span className={styles.productOptionPrice}>{formatCurrency(product.sale_price ?? product.price ?? 0)}</span>
                                <span className={hasNoStock ? styles.stockInfoWarning : styles.stockInfo}>
                                  Stock: <span className={hasNoStock ? styles.stockInfoWarning : styles.stockInfoValue}>{product.stock_quantity ?? 0}</span>
                                </span>
                              </div>
                            </div>
                          </button>
                        )
                      })
                    )}
                  </div>,
                  document.body,
                )}
              </div>
            )}

            {!isCreateMode && saleItemsError && saleItems.length === 0 && items.length === 0 ? (
              <ErrorState
                message="No se pudieron cargar los productos."
                onRetry={() => { void retryItems() }}
                bare
              />
            ) : (isCreateMode ? items.length === 0 : saleItems.length === 0 && items.length === 0) ? (
              <div className={styles.emptyItems}>
                <Package size={28} className={styles.emptyIcon} />
                <p>{isCreateMode ? 'Busca y selecciona productos para agregar a la venta' : 'Sin productos registrados'}</p>
              </div>
            ) : (
              <div className={styles.itemsList}>
                {itemsEditable ? items.map(item => {
                  const delivered = Number(item.delivered_quantity)
                  const quantity = Number(item.quantity)
                  const deliveredError = (isCreateMode || item.id) && (!Number.isFinite(delivered) || delivered > quantity)
                    ? `máx. ${item.quantity}`
                    : null
                  const quantityError = isCreateMode && !(quantity >= 1) ? 'mín. 1' : null
                  const isPending = !isCreateMode && !item.id
                  const fieldPrefix = itemFieldPrefix(isCreateMode, item)
                  return (
                    <div
                      key={item.product_id}
                      className={`${styles.itemCard} ${isPending ? styles.itemCardPending : ''} ${itemError?.productId === item.product_id ? styles.itemCardError : ''}`}
                    >
                      {itemError?.productId === item.product_id && (
                        <div className={styles.errorBanner} role="alert">{itemError.message}</div>
                      )}
                      <div className={styles.itemHeader}>
                        <div className={styles.itemIdentity}>
                          <div className={styles.itemNameRow}>
                            <span className={styles.itemName}>{item.product_name}</span>
                            {item.product_sku && <span className={styles.itemSku}>{item.product_sku}</span>}
                          </div>
                          <div className={styles.itemTags}>
                            {item.product_category && <span className={styles.itemTag}>{item.product_category}</span>}
                            {item.product_brand && <span className={styles.itemTag}>{item.product_brand}</span>}
                            {item.product_material && <span className={styles.itemTag}>{item.product_material}</span>}
                          </div>
                          {(isCreateMode || isPending) && (
                            <div className={styles.stockInfo}>
                              Stock disponible: <span className={styles.stockInfoValue}>{item.product_stock}</span>
                            </div>
                          )}
                        </div>
                        <div className={styles.itemEditActions}>
                          {!isCreateMode && (
                            <button
                              type="button"
                              className={`${styles.itemSaveBtn} ${saleStyles.touchTarget}`}
                              onClick={() => handleSaveItem(item.product_id)}
                              disabled={savingItemId === item.id || deletingItemId === item.id}
                              title="Guardar cambios"
                              aria-label="Guardar cambios"
                            >
                              {savingItemId === item.id
                                ? <Loader size={13} className={styles.spinner} />
                                : <Check size={13} />}
                            </button>
                          )}
                          <button
                            type="button"
                            className={`${styles.removeBtn} ${saleStyles.touchTarget}`}
                            onClick={() => handleRemoveItem(item.product_id)}
                            disabled={deletingItemId === item.id || savingItemId === item.id}
                            title={isCreateMode ? 'Quitar producto' : item.id ? 'Eliminar ítem' : 'Descartar'}
                            aria-label={isCreateMode ? 'Quitar producto' : item.id ? 'Eliminar ítem' : 'Descartar'}
                          >
                            {deletingItemId === item.id
                              ? <Loader size={13} className={styles.spinner} />
                              : <X size={14} />}
                          </button>
                        </div>
                      </div>
                      <div className={styles.itemFieldsRowFour}>
                        <div className={styles.itemField}>
                          <label className={styles.itemFieldLabel} htmlFor={`${fieldPrefix}-quantity`}>Cantidad</label>
                          <NumericInput
                            id={`${fieldPrefix}-quantity`}
                            variant="quantity"
                            className={fieldClass(quantityError)}
                            aria-invalid={quantityError ? true : undefined}
                            aria-describedby={quantityError ? `${fieldPrefix}-quantity-error` : undefined}
                            value={item.quantity}
                            onChange={e => updateItem(item.product_id, 'quantity', e.target.value)}
                          />
                          {quantityError && (
                            <span className={styles.fieldError} id={`${fieldPrefix}-quantity-error`}>{quantityError}</span>
                          )}
                        </div>
                        <div className={styles.itemField}>
                          <label className={styles.itemFieldLabel} htmlFor={`${fieldPrefix}-delivered`}>Cant. entregada</label>
                          <NumericInput
                            id={`${fieldPrefix}-delivered`}
                            variant="integer"
                            className={fieldClass(deliveredError)}
                            aria-invalid={deliveredError ? true : undefined}
                            aria-describedby={deliveredError ? `${fieldPrefix}-delivered-error` : undefined}
                            value={item.delivered_quantity}
                            onChange={e => updateItem(item.product_id, 'delivered_quantity', e.target.value)}
                          />
                          {deliveredError && (
                            <span className={styles.fieldError} id={`${fieldPrefix}-delivered-error`}>{deliveredError}</span>
                          )}
                        </div>
                        <div className={styles.itemField}>
                          <label className={styles.itemFieldLabel} htmlFor={`${fieldPrefix}-price`}>Precio unit.</label>
                          <NumericInput
                            id={`${fieldPrefix}-price`}
                            variant="money"
                            fallback=""
                            className="form-input"
                            placeholder={isCreateMode
                              ? item.product_default_price.toFixed(2)
                              : isPending ? (item.product_default_price > 0 ? String(item.product_default_price) : '0.00') : undefined}
                            value={item.unit_price}
                            onChange={e => updateItem(item.product_id, 'unit_price', e.target.value)}
                          />
                        </div>
                        <div className={styles.itemField}>
                          <span className={styles.itemFieldLabel}>Subtotal</span>
                          <span className={styles.mono}>{formatCurrency(itemSubtotal(item))}</span>
                        </div>
                      </div>
                    </div>
                  )
                }) : saleItems.map(item => (
                  <div key={item.id} className={styles.itemCard}>
                    <div className={styles.itemHeader}>
                      <div className={styles.itemIdentity}>
                        <div className={styles.itemNameRow}>
                          <span className={styles.itemName}>{item.product_name}</span>
                          {item.product_sku && <span className={styles.itemSku}>{item.product_sku}</span>}
                        </div>
                        <div className={styles.itemTags}>
                          {item.product_category && <span className={styles.itemTag}>{item.product_category}</span>}
                          {item.product_brand && <span className={styles.itemTag}>{item.product_brand}</span>}
                          {item.product_material && <span className={styles.itemTag}>{item.product_material}</span>}
                        </div>
                      </div>
                    </div>
                    <div className={styles.itemFieldsRowFour}>
                      <div className={styles.itemField}>
                        <span className={styles.itemFieldLabel}>Cantidad</span>
                        <span className={styles.mono}>{item.quantity}</span>
                      </div>
                      <div className={styles.itemField}>
                        <span className={styles.itemFieldLabel}>Entregado</span>
                        <span className={styles.mono}>{item.delivered_quantity}</span>
                      </div>
                      <div className={styles.itemField}>
                        <span className={styles.itemFieldLabel}>P. unit.</span>
                        <span className={styles.mono}>{formatCurrency(item.unit_price)}</span>
                      </div>
                      <div className={styles.itemField}>
                        <span className={styles.itemFieldLabel}>Subtotal</span>
                        <span className={styles.mono}>{formatCurrency(item.subtotal)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
          {!isCreateMode && sale && (
            <section className={styles.card}>
              <div className={styles.historyHeader}>
                <h2 className={styles.cardTitle}>Historial de pagos</h2>
              </div>
              {paymentsLoading ? (
                <div className={styles.historySkeleton} aria-label="Cargando pagos">
                  <div className={styles.historySkeletonRow} />
                  <div className={styles.historySkeletonRow} />
                  <div className={styles.historySkeletonRow} />
                </div>
              ) : paymentsError ? (
                <div className={styles.historyError}>
                  <p className={styles.historyErrorMessage}>No se pudieron cargar los pagos.</p>
                  <button type="button" className="btn-ghost" onClick={() => { void retryPayments() }}>
                    Reintentar
                  </button>
                </div>
              ) : payments.length === 0 ? (
                <div>
                  <p className={styles.historyEmpty}>Sin pagos registrados</p>
                  {sale.debt_amount > 0 && (
                    <p className={styles.historyEmptyHint}>Registra el primer pago con «Pagar».</p>
                  )}
                </div>
              ) : (
                <div className={styles.historyTableWrapper}>
                  <table className={styles.historyTable}>
                    <thead>
                      <tr>
                        <th scope="col">Fecha y hora</th>
                        <th scope="col">Método</th>
                        <th scope="col">Registrado por</th>
                        <th scope="col" className={styles.historyAmount}>Monto</th>
                        <th scope="col" className={styles.historyAction}>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map(payment => {
                        const linkedPaymentId = payment.client_payment_id
                        return (
                          <tr key={payment.id}>
                            <td data-label="Fecha y hora" className={styles.historyDate}>
                              <div className={saleStyles.paymentOrigin}>
                                <span>{formatDateTime(payment.created_at)}</span>
                                {linkedPaymentId != null && (
                                  <span className="badge badge--blue">Pago de deuda #{linkedPaymentId}</span>
                                )}
                              </div>
                            </td>
                            <td data-label="Método">{paymentMethodName(payment.payment_method)}</td>
                            <td data-label="Registrado por">{payment.created_by?.full_name ?? 'Sin usuario'}</td>
                            <td data-label="Monto" className={styles.historyAmount}>{formatCurrency(payment.amount)}</td>
                            <td data-label="Acciones" className={styles.historyAction}>
                              {linkedPaymentId != null ? (
                                sale.client_id != null && (
                                  <button
                                    type="button"
                                    className="btn-ghost"
                                    onClick={() => setPaymentDetailId(linkedPaymentId)}
                                    aria-label={`Ver pago de deuda #${linkedPaymentId}`}
                                  >
                                    Ver pago
                                  </button>
                                )
                              ) : (
                                <button
                                  type="button"
                                  className={styles.historyDelete}
                                  onClick={() => { setApiError(null); setPaymentToDelete(payment) }}
                                  disabled={deletingPaymentId === payment.id}
                                  title="Eliminar pago"
                                  aria-label={`Eliminar pago de ${formatCurrency(payment.amount)}`}
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {paymentsHasNext && !paymentsLoading && !paymentsError && (
                <button
                  type="button"
                  className={`btn-ghost ${styles.historyLoadMore}`}
                  onClick={() => { void loadMorePayments() }}
                  disabled={paymentsFetching}
                >
                  {paymentsFetching ? 'Cargando…' : 'Ver más'}
                </button>
              )}
            </section>
          )}
        </div>

        <div className={styles.rightColumn}>
          <section className={styles.receipt}>
            <div className={styles.receiptHead}>
              <h2 className={styles.receiptTitle}>Resumen</h2>
              <span className={styles.receiptMeta}>{isCreateMode ? 'Borrador' : `Venta #${sale?.id}`}</span>
            </div>
            <dl className={styles.receiptRows}>
              {(!isCreateMode || items.length > 0) && (
                <div className={styles.receiptRow}>
                  <dt className={styles.receiptLabel}>Ítems</dt>
                  <dd className={styles.receiptValue}>
                    {isCreateMode ? items.length : saleItems.length}
                  </dd>
                </div>
              )}
              {!isCreateMode && sale && (
                <div className={styles.receiptRow}>
                  <dt className={styles.receiptLabel}>Pagado</dt>
                  <dd className={styles.receiptValue}>{formatCurrency(sale.amount_paid)}</dd>
                </div>
              )}
              <div className={styles.receiptRow}>
                <dt className={styles.receiptLabel}>{isCreateMode ? 'Saldo por cobrar' : 'Saldo'}</dt>
                <dd className={`${styles.receiptValue} ${displayDebt > 0 ? styles.receiptDebtPositive : styles.receiptDebtSettled}`}>
                  {formatCurrency(displayDebt)}
                </dd>
              </div>
            </dl>
            {isCreateMode && items.length === 0 && (
              <p className={styles.receiptHint}>Agrega productos para ver el resumen</p>
            )}
            <div className={saleStyles.receiptTotal}>
              <span className={styles.receiptTotalLabel}>{isCreateMode ? 'Total estimado' : 'Total'}</span>
              <span className={styles.receiptTotalValue} aria-live="polite">{formatCurrency(displayTotal)}</span>
            </div>
          </section>

          <section className={styles.card}>
            {isCreateMode ? (
              <h2 className={styles.cardTitle}>Pago y detalles</h2>
            ) : (
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>Detalles de venta</h2>
                <div className={styles.cardActions}>
                  {isEditingDetails ? (
                    <>
                      <button type="button" onClick={handleCancelEditDetails} className="btn-ghost">
                        <X size={15} />
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveDetails}
                        disabled={isSaving}
                        className={`btn-ghost ${styles.btnDisabled}`}
                      >
                        {isSaving ? <><Loader size={15} className={styles.spinner} /> Guardando...</> : <><Check size={15} /> Guardar</>}
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={handleStartEditDetails} className="btn-ghost">
                      <Pencil size={15} />
                      Editar
                    </button>
                  )}
                </div>
              </div>
            )}
            {!isCreateMode && (
              <p className={styles.cardHint}>Los pagos se registran con «Pagar».</p>
            )}
            <dl className={styles.fieldList}>
              {isCreateMode ? (
                <>
                  <div className={styles.fieldRowEditing}>
                    <dt className={styles.fieldLabel} id="create-amount-paid-label">Monto pagado</dt>
                    <dd className={styles.fieldValueFull}>
                      <NumericInput
                        id="create-amount-paid"
                        ref={amountPaidRef}
                        variant="money"
                        className={fieldClass(amountPaidError)}
                        placeholder="0.00"
                        aria-labelledby="create-amount-paid-label"
                        aria-invalid={amountPaidError ? true : undefined}
                        aria-describedby={amountPaidError ? 'create-amount-paid-error' : undefined}
                        value={amountPaid}
                        onChange={e => {
                          setAmountPaid(e.target.value)
                          if ((parseFloat(e.target.value) || 0) === 0) setPaymentMethod('')
                        }}
                      />
                      {amountPaidError && (
                        <span className={styles.fieldError} id="create-amount-paid-error">{amountPaidError}</span>
                      )}
                    </dd>
                  </div>

                  <div className={styles.fieldRowEditing}>
                    <dt className={styles.fieldLabel}>Método de pago</dt>
                    <dd className={styles.fieldValueFull}>
                      <div ref={paymentMethodFieldRef}>
                        <Dropdown
                          value={paymentMethod}
                          options={PAYMENT_METHOD_OPTIONS}
                          onChange={setPaymentMethod}
                          placeholder="Selecciona un método"
                          ariaLabel="Método de pago"
                        />
                      </div>
                      {missingPaymentMethod && (
                        <span className={styles.fieldError} id="create-payment-method-error">Selecciona un método de pago.</span>
                      )}
                    </dd>
                  </div>

                  <div className={styles.fieldRowEditing}>
                    <dt className={styles.fieldLabel}>Estado pago</dt>
                    <dd className={styles.fieldValueFull}>
                      <div className={saleStyles.statusRow}>
                        <span className={`badge ${paymentStatusBadge[paymentStatus]}`}>
                          {paymentStatusLabel[paymentStatus]}
                        </span>
                        <span className={styles.summaryMuted}>Se calcula al guardar.</span>
                      </div>
                    </dd>
                  </div>

                  <div className={styles.fieldRowEditing}>
                    <dt className={styles.fieldLabel}>Cliente</dt>
                    <dd className={styles.fieldValueFull}>
                      <div className={styles.selectWithAction} ref={clientFieldRef}>
                        <SearchSelect
                          label="Cliente"
                          placeholder="Sin cliente"
                          emptyLabel="Sin cliente"
                          className={styles.formSelect}
                          value={clientId}
                          onChange={(value, option) => {
                            setClientId(value)
                            setSelectedClient(option ?? null)
                            setClientError(null)
                          }}
                          fetchOptions={search =>
                            clientsApi.getClients({ search: search || undefined, skip: 0, limit: 10 })
                              .then(res => res.data.items || [])
                          }
                          selectedOption={selectedClient ?? undefined}
                          ariaLabel={`Cliente: ${selectedClient?.name ?? 'Sin cliente'}`}
                        />
                        <button
                          type="button"
                          className={styles.addClientBtn}
                          onClick={() => setShowCreateClient(true)}
                          title="Crear nuevo cliente"
                          aria-label="Crear nuevo cliente"
                        >
                          <Plus size={14} aria-hidden="true" />
                        </button>
                      </div>
                      {clientError && <span className={styles.fieldError} role="alert">{clientError}</span>}
                    </dd>
                  </div>
                </>
              ) : (
                <>
                  <div className={detailsEditable ? styles.fieldRowEditing : styles.fieldRow}>
                    <dt className={styles.fieldLabel}>Cliente</dt>
                    {detailsEditable ? (
                      <dd className={styles.fieldValueFull}>
                        <div className={styles.selectWithAction} ref={clientFieldRef}>
                          <SearchSelect
                            label="Cliente"
                            placeholder="Sin cliente"
                            emptyLabel="Sin cliente"
                            className={styles.formSelect}
                            value={clientId}
                            onChange={(value, option) => {
                              setClientId(value)
                              setSelectedClient(option ?? null)
                              setClientError(null)
                            }}
                            fetchOptions={search =>
                              clientsApi.getClients({ search: search || undefined, skip: 0, limit: 10 })
                                .then(res => res.data.items || [])
                            }
                            selectedOption={selectedClient ?? undefined}
                            ariaLabel={`Cliente: ${selectedClient?.name ?? 'Sin cliente'}`}
                          />
                        </div>
                        {clientError && <span className={styles.fieldError} role="alert">{clientError}</span>}
                      </dd>
                    ) : (
                      <dd className={styles.fieldValue}>{sale?.client?.name ?? <span className={styles.summaryMuted}>Sin cliente</span>}</dd>
                    )}
                  </div>

                  <div className={styles.fieldRow}>
                    <dt className={styles.fieldLabel}>Estado entrega</dt>
                    <dd className={styles.fieldValue}>
                      <span className={`badge ${deliveryStatusBadge[sale?.delivery_status ?? 'pending'] ?? 'badge--neutral'}`}>
                        {deliveryStatusLabel[sale?.delivery_status ?? 'pending'] ?? sale?.delivery_status}
                      </span>
                    </dd>
                  </div>

                  {sale && (
                    <>
                      <div className={styles.fieldRow}>
                        <dt className={styles.fieldLabel}>Registrado por</dt>
                        <dd className={styles.fieldValue}>{sale.created_by?.full_name ?? 'Sin usuario'}</dd>
                      </div>
                      <div className={styles.fieldRow}>
                        <dt className={styles.fieldLabel}>Fecha</dt>
                        <dd className={`${styles.fieldValue} ${styles.mono}`}>{formatDateTime(sale.created_at)}</dd>
                      </div>
                    </>
                  )}
                </>
              )}
            </dl>
            {isCreateMode && (
              <button
                type="submit"
                disabled={isSubmitting}
                className={`btn-primary ${saleStyles.saveButton}`}
              >
                {isSubmitting ? <><Loader size={15} className={styles.spinnerDark} /> Guardando...</> : 'Guardar Venta'}
              </button>
            )}
          </section>
        </div>
      </div>

      {!isCreateMode && (
        <section className={styles.dangerZone}>
          <div>
            <h2 className={styles.cardTitle}>Zona de riesgo</h2>
            <p className={styles.dangerZoneText}>
              Eliminar esta venta la quita del historial y borra sus pagos. Esta acción no se puede deshacer.
            </p>
          </div>
          <button type="button" onClick={() => setShowDeleteModal(true)} className={styles.dangerButton}>
            <Trash2 size={15} />
            Eliminar
          </button>
        </section>
      )}

      {showPaymentModal && sale && (
        <SalePaymentModal
          sale={sale}
          onClose={() => setShowPaymentModal(false)}
          onSuccess={handlePaymentSuccess}
        />
      )}
      {paymentDetailId !== null && sale?.client_id != null && (
        <ClientPaymentDetailModal
          clientId={sale.client_id}
          clientName={sale.client?.name ?? '—'}
          paymentId={paymentDetailId}
          onClose={() => setPaymentDetailId(null)}
          onViewSale={saleId => {
            setPaymentDetailId(null)
            navigate(`/sales/${saleId}`)
          }}
        />
      )}
      {paymentToDelete && sale && (
        <ConfirmDeleteModal
          title="Eliminar pago"
          productName={`el pago de ${formatCurrency(paymentToDelete.amount)} (${paymentMethodName(paymentToDelete.payment_method)}) del ${formatDateTime(paymentToDelete.created_at)}. Saldo resultante: ${formatCurrency(sale.debt_amount + paymentToDelete.amount)}`}
          onConfirm={handleDeletePayment}
          onClose={() => setPaymentToDelete(null)}
        />
      )}

      {showCreateClient && (
        <CreateFormModal
          title="Agregar Cliente"
          fields={CLIENT_FIELDS}
          onSubmit={submitCreateClient}
          onClose={() => setShowCreateClient(false)}
          onCreated={handleClientCreated}
        />
      )}
      {showDeleteModal && sale && (
        <ConfirmDeleteModal
          title="Eliminar Venta"
          productName={`Venta #${sale.id}`}
          onConfirm={handleDeleteSale}
          onClose={() => setShowDeleteModal(false)}
        />
      )}
      <DiscardChangesModal
        open={showDiscardModal}
        itemCount={items.length}
        totalAmount={formatCurrency(draftTotal)}
        onStay={() => setShowDiscardModal(false)}
        onDiscard={() => {
          setShowDiscardModal(false)
          navigate(returnTo)
        }}
      />
    </form>
  )
}
