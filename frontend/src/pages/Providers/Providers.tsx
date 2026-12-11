import { useState } from 'react'
import { Plus, Phone, Mail, User, Edit, Trash2 } from 'lucide-react'
import styles from './Providers.module.css'
import listStyles from '@/pages/listPage.module.css'
import PageHeader from '@/components/PageHeader/PageHeader'
import CommandBar from '@/components/CommandBar/CommandBar'
import { providersApi } from '@/lib/api/providers'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import CreateFormModal from '@/components/CreateFormModal/CreateFormModal'
import ConfirmDeleteModal from '@/components/ConfirmDeleteModal/ConfirmDeleteModal'
import InlineNotice from '@/components/InlineNotice/InlineNotice'
import ErrorState from '@/components/ErrorState/ErrorState'
import CardGridSkeleton from '@/components/CardGridSkeleton/CardGridSkeleton'
import Pagination from '@/components/Pagination'
import { usePagedList } from '@/hooks/usePagedList'
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm'
import { PROVIDER_FIELDS, buildProviderCreatePayload } from '@/lib/formFields'
import type { Provider } from '@/types'

export default function Providers() {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [editingProvider, setEditingProvider] = useState<Provider | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const debouncedSearch = useDebouncedValue(search, 300, () => setPage(1))

  const { items: providers, hasNext, isLoading, isFetching, isError, refetch, deleteMutation, invalidate } =
    usePagedList<Provider, { search: string }>({
      key: 'providers',
      page,
      filters: { search: debouncedSearch },
      fetchPage: ({ skip, limit, search }) =>
        providersApi.getProviders({ skip, limit, ...(search.trim() && { search }) }).then(response => response.data),
      deleteItem: providersApi.deleteProvider,
    })

  const {
    target: providerToDelete,
    requestDelete: requestProviderDelete,
    close: closeProviderDelete,
    confirm: deleteProvider,
  } = useDeleteConfirm<{ id: number; name: string }>(deleteMutation.mutateAsync)

  async function confirmProviderDelete() {
    await deleteProvider()
    setNotice('Proveedor eliminado exitosamente.')
  }

  function openEditModal(provider: Provider) {
    setEditingProvider(provider)
    setIsEditModalOpen(true)
  }

  function handleProviderCreated() {
    setIsCreateModalOpen(false)
    invalidate()
    setNotice('Proveedor creado exitosamente.')
  }

  async function submitEditProvider(values: Record<string, string>) {
    if (!editingProvider) return editingProvider
    const payload = {
      name: values.name,
      contact_info: values.contact_info || null,
      email: values.email || null,
      phone: values.phone || null,
    }
    const response = await providersApi.updateProvider(editingProvider.id, payload)
    return response.data
  }

  function handleProviderEdited() {
    setIsEditModalOpen(false)
    setEditingProvider(null)
    invalidate()
    setNotice('Proveedor actualizado exitosamente.')
  }

  async function submitCreateProvider(values: Record<string, string>) {
    const response = await providersApi.createProvider(buildProviderCreatePayload(values))
    return response.data
  }

  const editFormValues: Record<string, string> = editingProvider
    ? {
        name: editingProvider.name,
        contact_info: editingProvider.contact_info || '',
        email: editingProvider.email || '',
        phone: editingProvider.phone || '',
      }
    : {
        name: '',
        contact_info: '',
        email: '',
        phone: '',
      }

  return (
    <div className={listStyles.container}>
      <PageHeader
        activeLabel="Gestión"
        title="Proveedores"
        action={
          <button className="btn-new" onClick={() => setIsCreateModalOpen(true)}>
            <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
            <span>Nuevo Proveedor</span>
          </button>
        }
      />

      <CommandBar
        search={search}
        onSearchChange={setSearch}
        placeholder="Buscar proveedor por nombre, correo o teléfono..."
      />

      {notice && (
        <InlineNotice tone="success" onClose={() => setNotice(null)}>
          {notice}
        </InlineNotice>
      )}

      {isLoading ? (
        <CardGridSkeleton label="Cargando proveedores..." />
      ) : isError && providers.length === 0 ? (
        <ErrorState message="No se pudieron cargar los proveedores." onRetry={refetch} />
      ) : (
        <>
          <div className={styles.gridContainer}>
            {providers.map(p => (
              <article key={p.id} className={styles.providerCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.identity}>
                    <span className={styles.monogram} aria-hidden="true">{p.name.charAt(0).toUpperCase()}</span>
                    <h2 className={styles.providerName}>{p.name}</h2>
                  </div>
                  <div className={styles.cardActions}>
                    <button
                      type="button"
                      className="action-btn"
                      onClick={() => openEditModal(p)}
                      title="Editar"
                      aria-label={`Editar proveedor ${p.name}`}
                    >
                      <Edit size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="action-btn action-btn--destructive"
                      onClick={() => requestProviderDelete({ id: p.id, name: p.name })}
                      title="Eliminar"
                      aria-label={`Eliminar proveedor ${p.name}`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className={styles.detailsList}>
                  <div className={styles.detailItem}>
                    <User size={14} className={styles.detailIcon} aria-hidden="true" />
                    <span className={styles.srOnly}>Contacto:</span>
                    <span className={styles.detailValue}>{p.contact_info || '—'}</span>
                  </div>
                  <div className={styles.detailItem}>
                    <Mail size={14} className={styles.detailIcon} aria-hidden="true" />
                    <span className={styles.srOnly}>Correo:</span>
                    <span className={styles.detailValue}>{p.email || '—'}</span>
                  </div>
                  <div className={styles.detailItem}>
                    <Phone size={14} className={styles.detailIcon} aria-hidden="true" />
                    <span className={styles.srOnly}>Teléfono:</span>
                    <span className={styles.detailValue}>{p.phone || '—'}</span>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {providers.length === 0 && (
            <div className={styles.emptyState}>
              <p className={styles.emptyMessage}>No se encontraron proveedores.</p>
              {search ? (
                <button className="btn-ghost" type="button" onClick={() => setSearch('')}>
                  Quitar filtros
                </button>
              ) : (
                <button className="btn-ghost" type="button" onClick={() => setIsCreateModalOpen(true)}>
                  Nuevo Proveedor
                </button>
              )}
            </div>
          )}

          <Pagination
            currentPage={page}
            onPageChange={setPage}
            isLoading={isFetching}
            hasNext={hasNext}
          />
        </>
      )}

      {isCreateModalOpen && (
        <CreateFormModal
          title="Crear Nuevo Proveedor"
          fields={PROVIDER_FIELDS}
          onSubmit={submitCreateProvider}
          onClose={() => setIsCreateModalOpen(false)}
          onCreated={handleProviderCreated}
        />
      )}

      {isEditModalOpen && editingProvider && (
        <CreateFormModal
          title={`Editar Proveedor: ${editingProvider.name}`}
          fields={PROVIDER_FIELDS}
          initialValues={editFormValues}
          onSubmit={submitEditProvider}
          onClose={() => {
            setIsEditModalOpen(false)
            setEditingProvider(null)
          }}
          onCreated={handleProviderEdited}
        />
      )}

      {providerToDelete && (
        <ConfirmDeleteModal
          title="Eliminar Proveedor"
          productName={providerToDelete.name}
          onConfirm={confirmProviderDelete}
          onClose={closeProviderDelete}
        />
      )}
    </div>
  )
}
