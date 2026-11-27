import {
  forwardRef,
  useRef,
  type ChangeEvent,
  type InputHTMLAttributes,
} from 'react'
import { normalizeNumericValue } from '@/lib/numeric'
import styles from './NumericInput.module.css'

export type NumericInputVariant = 'money' | 'integer' | 'quantity'

const VARIANTS: Record<NumericInputVariant, { inputMode: 'numeric' | 'decimal'; fallback: string }> = {
  money: { inputMode: 'decimal', fallback: '0' },
  integer: { inputMode: 'numeric', fallback: '0' },
  quantity: { inputMode: 'numeric', fallback: '1' },
}

export interface NumericInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Supplies `inputMode` and the default `fallback`. */
  variant: NumericInputVariant
  /** Value restored on blur when the field is empty. `''` keeps it empty. */
  fallback?: string
}

// Handlers expect a ChangeEvent; build one over the live input instead of
// passing the blur's FocusEvent through.
function asChangeEvent(input: HTMLInputElement): ChangeEvent<HTMLInputElement> {
  return { target: input, currentTarget: input, type: 'change' } as ChangeEvent<HTMLInputElement>
}

/**
 * Text input with `inputMode` instead of `type="number"`: number inputs do not
 * expose a selection range, so focus-select and caret control are unreliable.
 */
const NumericInput = forwardRef<HTMLInputElement, NumericInputProps>(function NumericInput(
  { variant, fallback, className, onFocus, onMouseUp, onBlur, onChange, ...props },
  ref,
) {
  const preset = VARIANTS[variant]
  const resolvedFallback = fallback ?? preset.fallback
  const selectOnMouseUp = useRef(false)

  return (
    <input
      {...props}
      ref={ref}
      type="text"
      inputMode={preset.inputMode}
      autoComplete="off"
      className={className ? `${styles.input} ${className}` : styles.input}
      onFocus={event => {
        selectOnMouseUp.current = true
        event.currentTarget.select()
        onFocus?.(event)
      }}
      onMouseUp={event => {
        // Keep the focus selection on the click that focuses the field; later
        // clicks are left alone so the caret can be positioned.
        if (selectOnMouseUp.current) {
          event.preventDefault()
          selectOnMouseUp.current = false
        }
        onMouseUp?.(event)
      }}
      onBlur={event => {
        selectOnMouseUp.current = false
        const input = event.currentTarget
        const normalized = normalizeNumericValue(input.value, resolvedFallback)
        if (normalized !== input.value) {
          input.value = normalized
          onChange?.(asChangeEvent(input))
        }
        onBlur?.(event)
      }}
      onChange={onChange}
    />
  )
})

export default NumericInput
