import { useQuery } from '@tanstack/react-query'
import { clientsApi } from '@/lib/api/clients'

export const CLIENT_PAYMENT_PAGE_LIMIT = 10

export function useClientPayments(clientId: string | undefined, page: number) {
  const id = Number(clientId)
  const limit = CLIENT_PAYMENT_PAGE_LIMIT
  const skip = (page - 1) * limit

  const query = useQuery({
    queryKey: ['clientPayments', id, { page, limit }],
    queryFn: () => clientsApi.getClientPayments(id, { skip, limit }).then(response => response.data),
    enabled: !!clientId,
  })

  return {
    payments: query.data?.items ?? [],
    hasNext: query.data?.has_next ?? false,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  }
}

export function useClientPaymentDetail(clientId: number | null, paymentId: number | null) {
  const query = useQuery({
    queryKey: ['clientPayment', clientId, paymentId],
    queryFn: () =>
      clientsApi.getClientPayment(clientId as number, paymentId as number).then(response => response.data),
    enabled: clientId !== null && paymentId !== null,
  })

  return {
    payment: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  }
}
