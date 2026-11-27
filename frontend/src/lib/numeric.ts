/**
 * Normalizes a numeric input value on blur.
 *
 * es-CO writes `1.234,56`, so a comma means the dots are thousands separators
 * and the last comma is the decimal one; without a comma the value parses as
 * typed.
 */
export function normalizeNumericValue(raw: string, fallback?: string): string {
  const trimmed = raw.trim()
  const parsed = trimmed.includes(',') ? trimmed.replace(/\./g, '').replace(',', '.') : trimmed
  const value = Number(parsed)
  if (trimmed === '' || !Number.isFinite(value)) return fallback ?? ''
  return String(value)
}
