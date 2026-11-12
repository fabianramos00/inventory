import { expect, type Page } from '@playwright/test'
import { test } from './fixtures'
import {
  bootstrap,
  expectEntranceAnimation,
  expectNoMotionGaps,
  framesOf,
  installAnimationProbe,
  mockApi,
  product,
  startFrameRecorder,
  stopFrameRecorder,
  waitForPanelSettled,
  waitForRecorderSample,
  type FrameSample,
  type Routes,
} from './support'

// Same mock set the filter and focus-ring specs use for authenticated routes.
function salesRoutes(): Routes {
  return {
    'GET /api/v1/sales/stats': { body: { unpaid_count: 1, undelivered_count: 2, total_amount_sum: 125.5, amount_paid_sum: 100 } },
    'GET /api/v1/sales': { body: { items: [], has_next: false } },
    'GET /api/v1/users/options': { body: { items: [], has_next: false, skip: 0, limit: 20 } },
    'GET /api/v1/sales/clients': { body: { items: [], has_next: false } },
  }
}

// --- Mobile sidebar sheet ----------------------------------------------------
// The sheet is a 240ms transform transition (translateX(-100%) -> 0); the scrim
// fades in over the same window with its own sheetScrimIn animation (120ms
// --motion-base token) and, on close, runs sheetScrimOut through the
// sheetScrimClosing class before unmounting on the token timer. Its opacity is
// real motion now, so the guard samples it frame by frame like the panel.
// With ~20-35px of slide travel per frame the per-frame hop threshold does not
// apply to the sheet; the guard asserts single-direction motion instead.

const SIDEBAR = 'aside[class*="sidebar"]'
const SHEET_SCRIM = 'div[class*="sheetScrim"]'

async function sidebarOffsetX(page: Page, selector: string) {
  return page.evaluate(sel => {
    const el = document.querySelector<HTMLElement>(sel)
    return el ? new DOMMatrixReadOnly(getComputedStyle(el).transform).m41 : null
  }, selector)
}

test.describe('Sheet móvil', () => {
  test.use({ viewport: { width: 480, height: 800 } })

  test('el panel lateral entra deslizando en una dirección y el scrim desaparece al cerrar', async ({ page }) => {
    await bootstrap(page)
    await mockApi(page, salesRoutes())
    await page.goto('/#/sales')
    const menuButton = page.getByRole('button', { name: 'Abrir menú' })
    await expect(menuButton).toBeVisible()

    await startFrameRecorder(page, [SIDEBAR, SHEET_SCRIM])
    await menuButton.click()
    await expect.poll(async () => (await sidebarOffsetX(page, SIDEBAR)) ?? -Infinity).toBeGreaterThanOrEqual(-0.5)
    await waitForRecorderSample(page)
    // The slide itself is authored as a 240ms transform transition.
    const slideDuration = await page.locator(SIDEBAR).evaluate(el => {
      const cs = getComputedStyle(el)
      const properties = cs.transitionProperty.split(',').map(name => name.trim())
      const durations = cs.transitionDuration.split(',').map(name => name.trim())
      return durations[properties.indexOf('transform')]
    })
    expect(slideDuration, 'la duración de la transición del sheet cambió').toBe('0.24s')
    const openFrames = await stopFrameRecorder(page)
    const openXs = framesOf(openFrames, 0).map(frame => frame.x)
    expect(openXs.length, 'sin muestras del deslizamiento').toBeGreaterThan(0)
    for (let i = 1; i < openXs.length; i++) {
      expect(openXs[i], 'el sheet retrocedió a mitad del deslizamiento').toBeGreaterThanOrEqual(openXs[i - 1] - 0.5)
    }

    // The scrim fades in alongside the slide: opacity only rises, and every
    // visible frame accepts pointer input (the pointer-events:none class is
    // reserved for the exit).
    const scrimOpen = framesOf(openFrames, 1)
    expect(scrimOpen.length, 'sin muestras del fade-in del scrim').toBeGreaterThan(0)
    for (let i = 1; i < scrimOpen.length; i++) {
      expect(scrimOpen[i].o, 'la opacidad del scrim bajó a mitad del fade-in').toBeGreaterThanOrEqual(scrimOpen[i - 1].o - 0.05)
    }
    for (const frame of scrimOpen) {
      expect(frame.pe, 'el scrim visible rechazó el puntero durante la apertura').not.toBe('none')
    }
    // End state: by the time the 240ms slide settled, the 120ms fade-in is over.
    await expect(page.locator(SHEET_SCRIM)).toHaveCSS('opacity', '1')

    await expect(page.locator(SHEET_SCRIM)).toBeVisible()

    await startFrameRecorder(page, [SIDEBAR, SHEET_SCRIM])
    await page.keyboard.press('Escape')
    await expect(page.locator(SHEET_SCRIM)).toHaveCount(0)
    await expect.poll(() => page.evaluate(sel => {
      const el = document.querySelector<HTMLElement>(sel)
      if (!el) return false
      const tx = new DOMMatrixReadOnly(getComputedStyle(el).transform).m41
      return tx <= -(el.getBoundingClientRect().width - 0.5)
    }, SIDEBAR)).toBe(true)
    await waitForRecorderSample(page)
    const closeFrames = await stopFrameRecorder(page)
    const closeXs = framesOf(closeFrames, 0).map(frame => frame.x)
    for (let i = 1; i < closeXs.length; i++) {
      expect(closeXs[i], 'el sheet saltó a la derecha a mitad del cierre').toBeLessThanOrEqual(closeXs[i - 1] + 0.5)
    }
    // The scrim unmounts detached only after sheetScrimOut finished: its
    // opacity falls monotonically and actually leaves 1 behind.
    const scrimClose = framesOf(closeFrames, 1)
    assertFadeOutMonotonic(scrimClose)
    expect(Math.min(...scrimClose.map(frame => frame.o)), 'el scrim no llegó a desvanecerse').toBeLessThanOrEqual(0.9)
  })

  test('(reduce) el sheet y el scrim terminan en estado final sin animación', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await bootstrap(page)
    await mockApi(page, salesRoutes())
    await page.goto('/#/sales')
    const menuButton = page.getByRole('button', { name: 'Abrir menú' })
    await expect(menuButton).toBeVisible()

    await menuButton.click()
    await expect.poll(async () => (await sidebarOffsetX(page, SIDEBAR)) ?? -Infinity).toBeGreaterThanOrEqual(-0.5)
    await expect(page.locator(SHEET_SCRIM)).toBeVisible()
    // Reduced motion disables the fade animations: the scrim is born and dies
    // at its end states, so only opacity 1 while visible is asserted here.
    await expect(page.locator(SHEET_SCRIM)).toHaveCSS('opacity', '1')

    await page.keyboard.press('Escape')
    await expect(page.locator(SHEET_SCRIM)).toHaveCount(0)
    await expect.poll(() => page.evaluate(sel => {
      const el = document.querySelector<HTMLElement>(sel)
      if (!el) return false
      const tx = new DOMMatrixReadOnly(getComputedStyle(el).transform).m41
      return tx <= -(el.getBoundingClientRect().width - 0.5)
    }, SIDEBAR)).toBe(true)
  })
})

// --- DiscardChangesModal -----------------------------------------------------
// The backdrop runs fadeIn (160ms in / fadeOut 120ms out) while the panel runs
// scaleIn/scaleOut over the same window. A mismatched pair leaves the panel
// floating on an invisible scrim (or a blank frame), so the close guard pairs
// their sampled opacities frame by frame.

const SCRIM = '[data-scrim]'
const MODAL = '[aria-labelledby="discard-changes-title"]'

function assertFadeOutMonotonic(samples: FrameSample[]) {
  expect(samples.length, 'sin muestras del cierre').toBeGreaterThan(0)
  for (let i = 1; i < samples.length; i++) {
    expect(samples[i].o, 'la opacidad subió durante el cierre').toBeLessThanOrEqual(samples[i - 1].o + 0.05)
  }
}

async function openSaleWithItem(page: Page) {
  await bootstrap(page)
  await mockApi(page, {
    ...salesRoutes(),
    'GET /api/v1/inventory/products': { body: { items: [product(1)], total: 1, page: 1, size: 10, pages: 1 } },
  })
  await page.goto('/#/sales/create')
  await expect(page.getByRole('heading', { name: 'Crear venta' })).toBeVisible()
  await page.getByPlaceholder('Buscar producto por nombre o SKU...').fill('Producto')
  await page.getByRole('option', { name: /Producto 1/ }).first().click()
}

test.describe('Modal de descartar venta', () => {
  test('abre sin huecos de opacidad y cierra con fadeOut y scaleOut sincronizados', async ({ page }) => {
    await openSaleWithItem(page)
    await installAnimationProbe(page)

    await startFrameRecorder(page, [SCRIM, MODAL], 'a')
    await page.getByRole('button', { name: 'Cancelar' }).click()
    await expectEntranceAnimation(page, 'fadeIn')
    await expectEntranceAnimation(page, 'scaleIn', 8)
    await waitForPanelSettled(page, SCRIM)
    await waitForRecorderSample(page, 'a')
    const openSamples = await stopFrameRecorder(page, 'a')
    expectNoMotionGaps(framesOf(openSamples, 0))
    expectNoMotionGaps(framesOf(openSamples, 1))

    await startFrameRecorder(page, [SCRIM, MODAL], 'a')
    await page.getByRole('button', { name: 'Continuar editando' }).click()
    await expect(page.locator(SCRIM)).toHaveCount(0)
    const closeSamples = await stopFrameRecorder(page, 'a')
    await expect(page.locator(MODAL)).toHaveCount(0)
    const scrimClose = framesOf(closeSamples, 0)
    const modalClose = framesOf(closeSamples, 1)

    assertFadeOutMonotonic(scrimClose)
    assertFadeOutMonotonic(modalClose)
    for (let i = 1; i < modalClose.length; i++) {
      // scaleOut (0.98 -> 1) moves the 420px panel's edges up to ~4.2px across
      // its whole run; a frame gap can cover that legitimately.
      expect(Math.abs(modalClose[i].x - modalClose[i - 1].x), 'salto horizontal durante el cierre').toBeLessThanOrEqual(4.5)
      expect(Math.abs(modalClose[i].y - modalClose[i - 1].y), 'salto vertical durante el cierre').toBeLessThanOrEqual(4.5)
    }
    // Ni scrim transparente con panel visible ni al revés: sin frame en blanco.
    const paired = Math.min(scrimClose.length, modalClose.length)
    expect(paired).toBeGreaterThan(0)
    for (let i = 0; i < paired; i++) {
      expect(Math.abs(scrimClose[i].o - modalClose[i].o), 'scrim y panel se desincronizaron durante el cierre').toBeLessThanOrEqual(0.15)
    }
  })

  test('(reduce) el modal abre y cierra en estado final sin animación', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openSaleWithItem(page)

    await page.getByRole('button', { name: 'Cancelar' }).click()
    const scrim = page.locator(SCRIM)
    await expect(scrim).toBeVisible()
    await expect(scrim).toHaveCSS('opacity', '1')
    await expect(page.locator(MODAL)).toBeVisible()

    await page.getByRole('button', { name: 'Continuar editando' }).click()
    await expect(scrim).toHaveCount(0)
    await expect(page.locator(MODAL)).toHaveCount(0)
  })
})
