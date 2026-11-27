import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import NumericInput, { type NumericInputVariant } from './NumericInput'

function Harness({
  variant = 'integer',
  fallback,
}: {
  variant?: NumericInputVariant
  fallback?: string
}) {
  const [value, setValue] = useState('0')
  return (
    <NumericInput
      aria-label="valor"
      fallback={fallback}
      variant={variant}
      value={value}
      onChange={event => setValue(event.target.value)}
    />
  )
}

function input() {
  return screen.getByLabelText('valor') as HTMLInputElement
}

describe('NumericInput', () => {
  it('uses inputMode instead of type=number', () => {
    const { rerender } = render(<Harness variant="money" />)
    expect(input().getAttribute('type')).toBe('text')
    expect(input().inputMode).toBe('decimal')

    rerender(<Harness variant="integer" />)
    expect(input().inputMode).toBe('numeric')
  })

  it('selects the current value on focus so typing replaces the zero', () => {
    render(<Harness />)
    const field = input()

    fireEvent.focus(field)
    expect(field.selectionStart).toBe(0)
    expect(field.selectionEnd).toBe(field.value.length)

    fireEvent.change(field, { target: { value: '5' } })
    expect(field.value).toBe('5')
  })

  it('keeps the selection on the focusing click and leaves later clicks alone', () => {
    render(<Harness />)
    const field = input()

    fireEvent.focus(field)
    expect(fireEvent.mouseUp(field)).toBe(false)
    expect(fireEvent.mouseUp(field)).toBe(true)
  })

  it('strips leading zeros on blur', () => {
    render(<Harness />)
    const field = input()

    fireEvent.change(field, { target: { value: '05' } })
    fireEvent.blur(field)

    expect(field.value).toBe('5')
  })

  it('restores the fallback when the field is empty on blur', () => {
    render(<Harness fallback="0" />)
    const field = input()

    fireEvent.change(field, { target: { value: '' } })
    fireEvent.blur(field)

    expect(field.value).toBe('0')
  })

  it('leaves an optional field empty on blur', () => {
    render(<Harness variant="money" fallback="" />)
    const field = input()

    fireEvent.change(field, { target: { value: '' } })
    fireEvent.blur(field)

    expect(field.value).toBe('')
  })

  it('normalizes money to at most its decimal noise but keeps integer decimals', () => {
    const { rerender } = render(<Harness variant="money" />)
    fireEvent.change(input(), { target: { value: '05.50' } })
    fireEvent.blur(input())
    expect(input().value).toBe('5.5')

    rerender(<Harness variant="integer" />)
    fireEvent.change(input(), { target: { value: '2.5' } })
    fireEvent.blur(input())
    expect(input().value).toBe('2.5')
  })

  it('derives inputMode and fallback from the variant', () => {
    const { rerender } = render(<Harness variant="money" />)
    expect(input().inputMode).toBe('decimal')
    fireEvent.change(input(), { target: { value: '' } })
    fireEvent.blur(input())
    expect(input().value).toBe('0')

    rerender(<Harness variant="quantity" />)
    expect(input().inputMode).toBe('numeric')
    fireEvent.change(input(), { target: { value: '' } })
    fireEvent.blur(input())
    expect(input().value).toBe('1')

    rerender(<Harness variant="integer" />)
    fireEvent.change(input(), { target: { value: '' } })
    fireEvent.blur(input())
    expect(input().value).toBe('0')
  })

  it('lets an explicit fallback win over the variant', () => {
    render(<Harness variant="money" fallback="9" />)
    expect(input().inputMode).toBe('decimal')
    fireEvent.change(input(), { target: { value: '' } })
    fireEvent.blur(input())
    expect(input().value).toBe('9')
  })

  it('reports the normalized value through onChange as a change event', () => {
    const received: Array<{ type: string; value: string }> = []
    function Tracked() {
      const [value, setValue] = useState('0')
      return (
        <NumericInput
          aria-label="valor"
          variant="integer"
          value={value}
          onChange={event => {
            received.push({ type: event.type, value: event.target.value })
            setValue(event.target.value)
          }}
        />
      )
    }
    render(<Tracked />)
    const field = input()

    fireEvent.change(field, { target: { value: '05' } })
    fireEvent.blur(field)

    expect(received[received.length - 1]).toEqual({ type: 'change', value: '5' })
  })
})
