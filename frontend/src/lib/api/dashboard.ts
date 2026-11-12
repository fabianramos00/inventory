import { z } from 'zod'
import api from '@/lib/axios'

export interface DashboardSummary {
  inventory_value: number
  total_sales_today: number
  pending_orders: number
  delivered_orders: number
  pending_payment_sales: number
}

export interface SalesTrendData {
  date: string
  sales_amount: number
  orders_cost: number
}

export interface SalesTrendResponse {
  data: SalesTrendData[]
}

export interface TopProduct {
  product_id: number
  product_name: string
  product_sku: string
  brand_name: string | null
  category_name: string | null
  material_name: string | null
  total_quantity_sold: number
  total_sales_amount: number
}

export interface TopProductsResponse {
  products: TopProduct[]
}

export interface OrderStatusData {
  status: string
  count: number
  percentage: number
}

export interface OrderStatusResponse {
  data: OrderStatusData[]
}

// ponytail: runtime-checked per the frozen top-debtors contract while the endpoint lands in parallel; other dashboard responses stay plain types — migrate them too or drop this if the contract proves stable
export const topDebtorsSchema = z.object({
  clients: z.array(
    z.object({
      client_id: z.number(),
      client_name: z.string(),
      debt_amount: z.number(),
    }),
  ),
})

export type TopDebtor = z.infer<typeof topDebtorsSchema>['clients'][number]
export type TopDebtorsResponse = z.infer<typeof topDebtorsSchema>

export const dashboardApi = {
  getSummary: () => api.get<DashboardSummary>('/dashboard/summary'),
  getSalesTrend: () => api.get<SalesTrendResponse>('/dashboard/sales-trend'),
  getTopProducts: () => api.get<TopProductsResponse>('/dashboard/top-products'),
  getOrderStatusDistribution: () =>
    api.get<OrderStatusResponse>('/dashboard/order-status-distribution'),
  getTopDebtors: (limit = 5) =>
    api.get<TopDebtorsResponse>('/dashboard/top-debtors', { params: { limit } }),
}
