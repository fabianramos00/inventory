import { describe, expect, it } from 'vitest'
import { normalizeNumericValue } from './numeric'

describe('normalizeNumericValue', () => {
  it('strips leading zeros', () => {
    expect(normalizeNumericValue('05')).toBe('5')
    expect(normalizeNumericValue('000')).toBe('0')
    expect(normalizeNumericValue('-05')).toBe('-5')
  })

  it('keeps the zero before a decimal separator', () => {
    expect(normalizeNumericValue('0.5')).toBe('0.5')
    expect(normalizeNumericValue('00.50')).toBe('0.5')
  })

  it('trims decimal noise but keeps real decimals', () => {
    expect(normalizeNumericValue('05.50')).toBe('5.5')
    expect(normalizeNumericValue('5.00')).toBe('5')
    expect(normalizeNumericValue('5.')).toBe('5')
    expect(normalizeNumericValue('5.500')).toBe('5.5')
    expect(normalizeNumericValue('2.5')).toBe('2.5')
    expect(normalizeNumericValue('05.00')).toBe('5')
  })

  it('accepts the es-CO comma as decimal separator', () => {
    expect(normalizeNumericValue('10,50')).toBe('10.5')
    expect(normalizeNumericValue('1,5')).toBe('1.5')
  })

  it('reads dots as thousands separators when a comma is present', () => {
    expect(normalizeNumericValue('1.234,56')).toBe('1234.56')
    expect(normalizeNumericValue('1.234.567,89')).toBe('1234567.89')
  })

  it('restores the fallback when empty or not numeric', () => {
    expect(normalizeNumericValue('', '0')).toBe('0')
    expect(normalizeNumericValue('   ', '0')).toBe('0')
    expect(normalizeNumericValue('abc', '0')).toBe('0')
  })

  it('stays empty when there is no fallback', () => {
    expect(normalizeNumericValue('')).toBe('')
    expect(normalizeNumericValue('abc')).toBe('')
  })
})
