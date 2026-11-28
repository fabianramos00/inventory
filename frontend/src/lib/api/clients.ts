import api from '@/lib/axios'
import type {
  CursorPaginatedResponse,
  Client,
  ClientPaymentDetail,
  ClientPaymentHistoryItem,
  ClientPaymentResult,
  PaymentMethod,
} from '@/types'

export interface ClientPaymentInput {
  amount: number
  payment_method: Exclude<PaymentMethod, null>
  reference?: string
  note?: string
}

export interface ClientsParams {
  search?: string
  skip?: number
  limit?: number
}

export const clientsApi = {
  getClients: (params?: ClientsParams) =>
    api.get<CursorPaginatedResponse<Client>>('/sales/clients', { params }),

  getClient: (id: number) =>
    api.get<Client>(`/sales/clients/${id}`),

  addClientPayment: (id: number, data: ClientPaymentInput) =>
    api.post<ClientPaymentResult>(`/sales/clients/${id}/payments`, data),

  getClientPayments: (id: number, params?: { skip?: number; limit?: number }) =>
    api.get<CursorPaginatedResponse<ClientPaymentHistoryItem>>(`/sales/clients/${id}/payments`, { params }),

  getClientPayment: (id: number, paymentId: number) =>
    api.get<ClientPaymentDetail>(`/sales/clients/${id}/payments/${paymentId}`),

  createClient: (data: { name: string; identity_card?: string; email?: string; phone?: string }) =>
    api.post<Client>('/sales/clients', data),

  updateClient: (id: number, data: { name?: string; identity_card?: string | null; email?: string | null; phone?: string | null }) =>
    api.put<Client>(`/sales/clients/${id}`, data),

  deleteClient: (id: number) =>
    api.delete(`/sales/clients/${id}`),
}
