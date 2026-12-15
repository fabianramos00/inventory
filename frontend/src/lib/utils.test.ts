import { describe, expect, it } from 'vitest'
import { formatCurrency, formatDate, formatDateTime, formatIsoDate, formatNumber, getProductStatus } from './utils'

describe('formatCurrency', () => {
  it('formats COP with Colombian separators and two decimals', () => {
    expect(formatCurrency(1234.56)).toBe('$ 1.234,56')
    expect(formatCurrency(0)).toBe('$ 0,00')
  })

  it('falls back to zero for non-finite values', () => {
    expect(formatCurrency(Number.NaN)).toBe('$ 0,00')
  })
})

describe('formatNumber', () => {
  it('formats counts with Colombian thousands separators and no decimals', () => {
    expect(formatNumber(1234)).toBe('1.234')
    expect(formatNumber(0)).toBe('0')
  })
})

describe('formatDate', () => {
  it('formats dates as DD/MM/YYYY in Bogota time', () => {
    expect(formatDate('2026-10-24T12:00:00Z')).toBe('24/10/2026')
    // 02:00 UTC is still the previous day in Bogota (UTC-5).
    expect(formatDate('2026-10-24T02:00:00Z')).toBe('23/10/2026')
  })

  it('returns a dash for a missing or unparseable date', () => {
    expect(formatDate('')).toBe('—')
    expect(formatDate('not-a-date')).toBe('—')
  })
})

describe('formatIsoDate', () => {
  it('formats date-only ISO values as DD/MM/YYYY without shifting the day', () => {
    expect(formatIsoDate('2026-10-24')).toBe('24/10/2026')
  })
})

describe('formatDateTime', () => {
  it('formats dates as DD/MM/YYYY plus 24-hour time in Bogota', () => {
    expect(formatDateTime('2026-10-24T20:07:00Z')).toBe('24/10/2026 15:07')
  })

  it('renders midnight as 00:00, never 24:00', () => {
    expect(formatDateTime('2026-11-27T05:00:00Z')).toBe('27/11/2026 00:00')
  })

  it('returns a dash for a missing or unparseable timestamp', () => {
    expect(formatDateTime('')).toBe('—')
    expect(formatDateTime('not-a-date')).toBe('—')
  })
})

describe('getProductStatus', () => {
  it('classifies stock against the threshold', () => {
    expect(getProductStatus(0, 5)).toBe('out_of_stock')
    expect(getProductStatus(5, 5)).toBe('low_stock')
    expect(getProductStatus(6, 5)).toBe('in_stock')
  })
})
