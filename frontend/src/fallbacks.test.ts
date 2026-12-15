import { describe, expect, it } from 'vitest'

const indexCss = import.meta.glob('./index.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})['./index.css'] as string

function cssBlock(css: string, marker: string): string {
  const start = css.indexOf(marker)
  if (start < 0) return ''
  const end = css.indexOf('\n}', start)
  return end < 0 ? '' : css.slice(start, end + 2)
}

const OPAQUE_MATERIAL = [
  '--glass-panel-bg: #F7FAFE',
  '--glass-panel-bg-strong: #F7FAFE',
  '--glass-overlay-bg: #F7FAFE',
  '--glass-sheen: none',
  '--glass-dark-bg: #0B1626',
  '--glass-chrome-bg: #0E1A2B',
  '--glass-chrome-surface: #0E1A2B',
  '--glass-panel-filter: none',
  '--glass-panel-filter-sm: none',
  '--glass-filter-header: none',
  '--glass-chrome-filter: none',
  '--glass-chrome-filter-sm: none',
  '--glass-overlay-filter: none',
  '--glass-sheet-filter: none',
  '--glass-dark-filter: none',
]

describe('material fallbacks', () => {
  it('reduced transparency paints every exposure opaque and drops blur and sheen', () => {
    const block = cssBlock(indexCss, '@media (prefers-reduced-transparency: reduce) {')
    expect(block).not.toBe('')
    // The block forces backdrop-filter: none on *, so filter tokens are not reset.
    for (const declaration of OPAQUE_MATERIAL.filter((d) => !d.includes('-filter'))) {
      expect(block).toContain(declaration)
    }
  })

  it('no backdrop-filter support uses the same opaque material', () => {
    const block = cssBlock(indexCss, '@supports not ((backdrop-filter: blur(1px))')
    expect(block).not.toBe('')
    // backdrop-filter is unsupported in this block, so filter tokens are not reset.
    for (const declaration of OPAQUE_MATERIAL.filter((d) => !d.includes('-filter'))) {
      expect(block).toContain(declaration)
    }
  })

  it('narrow window keeps the material identity with opaque fills', () => {
    const block = cssBlock(indexCss, '@media (max-width: 767px) {')
    expect(block).not.toBe('')
    for (const declaration of OPAQUE_MATERIAL) {
      expect(block).toContain(declaration)
    }
  })

  it('forced colors maps surfaces to Canvas and smoked ink to CanvasText', () => {
    const block = cssBlock(indexCss, '@media (forced-colors: active) {')
    expect(block).not.toBe('')
    for (const declaration of [
      '--glass-panel-bg: Canvas',
      '--glass-dark-bg: Canvas',
      '--glass-chrome-bg: Canvas',
      '--dark-ink-1: CanvasText',
      '--dark-ink-2: CanvasText',
      '--dark-ink-3: CanvasText',
      '--focus-ring: Highlight',
    ]) {
      expect(block).toContain(declaration)
    }
  })
})
