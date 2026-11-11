import { describe, expect, it } from 'vitest'

const indexCss = import.meta.glob('./index.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})['./index.css'] as string

function cssBlock(css: string, marker: string): string {
  const start = css.indexOf(marker)
  if (start < 0) return ''
  let depth = 0
  for (let i = start; i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}') {
      depth--
      if (depth === 0) return css.slice(start, i + 1)
    }
  }
  return ''
}

describe('focus ring stylesheet contract', () => {
  it('excludes tabindex -1 from the global focus selector', () => {
    expect(indexCss).toContain('[tabindex]:not([tabindex="-1"]):focus-visible')
  })

  it('disabled controls define no focus ring', () => {
    const block = cssBlock(indexCss, '.form-input:disabled {')
    expect(block).not.toBe('')
    expect(block).not.toContain('outline')
    expect(block).not.toContain('box-shadow')
  })

  it('forced-colors remaps the focus ring to Highlight', () => {
    expect(indexCss).toContain('--focus-ring: Highlight')
  })

  it('reduced motion disables transitions', () => {
    expect(indexCss).toContain('prefers-reduced-motion: reduce')
    const block = cssBlock(indexCss, '@media (prefers-reduced-motion: reduce) {')
    expect(block).toContain('transition: none !important')
  })
})
