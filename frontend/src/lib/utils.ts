const DISPLAY_TIME_ZONE = 'America/Bogota'

function parseDisplayDate(iso: string | null | undefined) {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDate(iso: string) {
  const date = parseDisplayDate(iso)
  if (!date) return '—'
  return date.toLocaleDateString('es-CO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: DISPLAY_TIME_ZONE,
  })
}

/** Date-only `YYYY-MM-DD` values: `formatDate` would parse them as UTC and shift the day in Bogota. */
export function formatIsoDate(iso: string) {
  return iso.split('-').reverse().join('/')
}

export function formatDateTime(iso: string) {
  const date = parseDisplayDate(iso)
  if (!date) return '—'
  const day = date.toLocaleDateString('es-CO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: DISPLAY_TIME_ZONE,
  })
  const time = date.toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: DISPLAY_TIME_ZONE,
  })
  return `${day} ${time}`
}

const numberFormatter = new Intl.NumberFormat('es-CO')
const currencyFormatter = new Intl.NumberFormat('es-CO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatNumber(value: number) {
  return numberFormatter.format(Number.isFinite(value) ? value : 0)
}

export function formatCurrency(value: number) {
  return `$ ${currencyFormatter.format(Number.isFinite(value) ? value : 0)}`
}

export function safeNumber(value: string, fallback: number = 0): number {
  const n = parseFloat(value)
  return Number.isFinite(n) ? n : fallback
}

export function getProductStatus(stock: number, threshold: number) {
  if (stock === 0) return 'out_of_stock'
  return stock <= threshold ? 'low_stock' : 'in_stock'
}
