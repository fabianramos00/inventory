import { expect, test, type Locator, type Page } from './fixtures'
import { AUTH_FILE, createApiClient, seedCatalog, seedProduct, uniqueSuffix } from './helpers'
import {
  expectEntranceAnimation,
  expectNoMotionGaps,
  installAnimationProbe,
  startFrameRecorder,
  stopFrameRecorder,
  waitForPanelSettled,
  waitForRecorderSample,
  type FrameSample,
} from './support'

test.use({ storageState: AUTH_FILE })

/**
 * The web fonts swap in after the first paint and shift the page by a couple
 * of pixels. Wait for them so the height comparison only measures the menu.
 * `document.fonts.ready` is the exact condition; `networkidle` only added a
 * fixed 500ms idle window on top of it.
 */
async function settleLayout(page: Page) {
  await page.evaluate(() => document.fonts.ready)
}

function scrollHeight(page: Page) {
  return page.evaluate(() => document.scrollingElement?.scrollHeight ?? 0)
}

/**
 * The menu settles its position within the first painted frames (mount
 * reposition, entrance animation). A synchronous read right after it appears
 * can land mid-settle under parallel load, so the in-viewport contract is
 * polled instead of asserted on one instantaneous layout.
 */
async function expectInsideViewport(page: Page, locator: Locator) {
  const viewport = page.viewportSize()!
  await expect
    .poll(async () => {
      const box = await locator.boundingBox()
      if (!box) return null
      return box.y >= 0
        && box.x >= 0
        && box.y + box.height <= viewport.height
        && box.x + box.width <= viewport.width
    }, 'el menú quedó fuera de la ventana')
    .toBe(true)
}

test.describe('Menú flotante (full stack)', () => {
  test('no agranda el documento y cabe en la ventana', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('/#/inventory/create')
    await expect(page.getByRole('heading', { name: 'Registro de producto' })).toBeVisible()
    await settleLayout(page)

    const before = await scrollHeight(page)

    // Last attribute dropdown of the form: "Unidad de medida".
    await page.getByRole('button', { name: 'Seleccionar', exact: true }).last().click()

    const menu = page.locator('[data-floating-menu]')
    await expect(menu).toBeVisible()
    await expect(page.locator('body > [data-floating-menu]')).toHaveCount(1)

    await expect.poll(async () => scrollHeight(page)).toBe(before)

    await expectInsideViewport(page, menu)
  })

  test('la lista de resultados de productos de una venta no agranda el documento', async ({ page }) => {
    const api = await createApiClient()
    const suffix = uniqueSuffix()

    try {
      const catalog = await seedCatalog(api, suffix)
      await seedProduct(api, catalog, {
        name: `Producto flotante ${suffix}`,
        stock_quantity: 5,
      })

      await page.setViewportSize({ width: 1280, height: 720 })
      await page.goto('/#/sales/create')
      await expect(page.getByRole('heading', { name: 'Crear venta' })).toBeVisible()
      await settleLayout(page)

      const before = await scrollHeight(page)

      await page.getByPlaceholder('Buscar producto por nombre o SKU...').fill(suffix)

      const listbox = page.locator('#product-search-listbox')
      await expect(listbox).toBeVisible()
      await expect(listbox.getByRole('option').first()).toBeVisible()
      // The results are portaled to the body, so they stay out of the form flow.
      await expect(page.locator('body > [data-floating-menu]')).toHaveCount(1)

      await expect.poll(async () => scrollHeight(page)).toBe(before)

      await expectInsideViewport(page, listbox)
    } finally {
      await api.dispose()
    }
  })
})

// --- Motion guards -----------------------------------------------------------

// ProductDropdown portals its panel with the productDropdownIn keyframes
// (120ms) and closes by unmounting, so only the entrance has frames to sample.
const PRODUCT_PANEL = '[data-floating-menu]'

test.describe('Dropdown de producto (movimiento)', () => {
  test('entra sin huecos de opacidad ni saltos de posición y cierra limpio', async ({ page }) => {
    const api = await createApiClient()
    const suffix = uniqueSuffix()
    try {
      const catalog = await seedCatalog(api, suffix)
      await seedProduct(api, catalog, { name: `Producto flotante ${suffix}`, stock_quantity: 5 })

      await page.setViewportSize({ width: 1280, height: 720 })
      await page.goto('/#/inventory/create')
      await expect(page.getByRole('heading', { name: 'Registro de producto' })).toBeVisible()
      await settleLayout(page)

      // Last "Seleccionar" trigger on the create form is "Unidad de medida".
      await installAnimationProbe(page)
      await startFrameRecorder(page, PRODUCT_PANEL)
      await page.getByRole('button', { name: 'Seleccionar', exact: true }).last().click()
      await expectEntranceAnimation(page, 'productDropdownIn')
      await waitForPanelSettled(page, PRODUCT_PANEL)
      await waitForRecorderSample(page)
      const frames = await stopFrameRecorder(page)
      // The catch-up reposition after a re-measure only exists at the capped
      // height, so the guard is told the cap to exempt exactly that pair.
      const cap = await page.locator(PRODUCT_PANEL)
        .evaluate(el => Number.parseFloat(getComputedStyle(el).getPropertyValue('--floating-menu-cap')))
      try {
        expectNoMotionGaps(frames, cap)
      } catch (error) {
        // Dump the sampled frames and the panel's cap so a failure can be
        // diagnosed from the recorded data instead of guessed at.
        const cap = await page.locator(PRODUCT_PANEL)
          .evaluate(el => Number.parseFloat(getComputedStyle(el).getPropertyValue('--floating-menu-cap')))
        test.info().attach('motion-frames.json', {
          body: JSON.stringify({ cap, frames }, null, 2),
          contentType: 'application/json',
        })
        throw error
      }

      // The search input is autofocused, so Escape reaches the panel handler.
      await page.keyboard.press('Escape')
      await expect(page.locator(PRODUCT_PANEL)).toHaveCount(0)
    } finally {
      await api.dispose()
    }
  })

  test('(reduce) abre en estado final sin animación', async ({ page }) => {
    const api = await createApiClient()
    const suffix = uniqueSuffix()
    try {
      const catalog = await seedCatalog(api, suffix)
      await seedProduct(api, catalog, { name: `Producto flotante ${suffix}`, stock_quantity: 5 })

      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize({ width: 1280, height: 720 })
      await page.goto('/#/inventory/create')
      await expect(page.getByRole('heading', { name: 'Registro de producto' })).toBeVisible()

      await page.getByRole('button', { name: 'Seleccionar', exact: true }).last().click()
      const panel = page.locator(PRODUCT_PANEL)
      await expect(panel).toBeVisible()
      await expect(panel).toHaveCSS('opacity', '1')

      await page.keyboard.press('Escape')
      await expect(panel).toHaveCount(0)
    } finally {
      await api.dispose()
    }
  })
})

// --- Placement stability -------------------------------------------------------
// useFloatingMenu decides the vertical side once per open against the menu's
// --floating-menu-cap height, so content that arrives after the first paint
// (the debounced options fetch) can no longer flip the placement. Reproducing
// the exact 240px-cap boundary (trigger positioned to fit above but not below
// at the capped height) means manipulating the page layout per run and is
// flaky, so this test asserts the general contract on the default opening:
// the side chosen at open survives the content load on every opaque frame, the
// panel settles anchored to the trigger, and the anchored edge never teleports
// once settled. The free edge legitimately grows or shrinks with the loaded
// content; a real flip teleports the panel across the trigger and is caught by
// the per-frame side check.

test.describe('Dropdown de producto (estabilidad de ubicación)', () => {
  test('mantiene el lado vertical fijo entre la apertura y la carga de opciones', async ({ page }) => {
    const api = await createApiClient()
    const suffix = uniqueSuffix()
    try {
      // The catalog includes a uniquely named measurement unit, so the options
      // fetched after open are deterministic even though the unit list is shared.
      await seedCatalog(api, suffix)

      await page.setViewportSize({ width: 1280, height: 720 })
      await page.goto('/#/inventory/create')
      await expect(page.getByRole('heading', { name: 'Registro de producto' })).toBeVisible()
      await settleLayout(page)

      // Last "Seleccionar" trigger on the create form is "Unidad de medida".
      const trigger = page.getByRole('button', { name: 'Seleccionar', exact: true }).last()
      await startFrameRecorder(page, PRODUCT_PANEL)
      await trigger.click()
      await waitForPanelSettled(page, PRODUCT_PANEL)
      await waitForRecorderSample(page)

      // Filter the options to the seeded unit: deterministic content and a
      // second re-measure (shrink) after the first (grow) on the live panel.
      await page.getByPlaceholder('Buscar unidad de medida...').fill(suffix)
      await expect(page.getByRole('option', { name: `Unidad E2E ${suffix}` })).toBeVisible()

      const frames = await stopFrameRecorder(page)
      const triggerBox = await trigger.boundingBox()
      expect(triggerBox).not.toBeNull()

      const sideOf = (frame: FrameSample) =>
        frame.y >= triggerBox!.y + triggerBox!.height - 0.5 ? 'down' : 'up'
      // Edge held against the trigger: panel top for 'down', panel bottom for 'up'.
      const GAP = 6
      const anchoredY = (frame: FrameSample, side: 'down' | 'up') =>
        side === 'down' ? frame.y : frame.y + frame.h
      const expectedAnchor = (side: 'down' | 'up') =>
        side === 'down' ? triggerBox!.y + triggerBox!.height + GAP : triggerBox!.y - GAP

      const opaque = frames.filter(frame => frame.o >= 0.999)
      expect(opaque.length, 'el panel nunca llegó a ser totalmente opaco').toBeGreaterThan(0)

      // The side is frozen per open against the cap: no opaque frame may sit on
      // the other side of the trigger, before or after the options load.
      const side = sideOf(opaque[0])
      for (const frame of opaque) {
        expect(sideOf(frame), 'el lado vertical cambió durante la carga de opciones').toBe(side)
      }
      // The panel is entirely on its side of the trigger once settled.
      const last = opaque.at(-1)!
      if (side === 'down') {
        expect(last.y, 'el panel terminó montado sobre el trigger abriendo hacia abajo').toBeGreaterThanOrEqual(triggerBox!.y + triggerBox!.height - 0.5)
      } else {
        expect(last.y + last.h, 'el panel terminó montado bajo el trigger abriendo hacia arriba').toBeLessThanOrEqual(triggerBox!.y + 0.5)
      }
      expect(Math.abs(anchoredY(last, side) - expectedAnchor(side)), 'el borde anclado al trigger no quedó pegado al gap').toBeLessThanOrEqual(2)
      // Once settled at the final height and anchor, the anchored edge never
      // teleports. The single RO catch-up frame during the height change (new
      // height painted at the old top before the reposition commits) is
      // excluded: catching it is a frame-sampling race, and a real placement
      // teleport survives into the settled window.
      const settledFrom = opaque.findIndex(frame =>
        frame.h === last.h && Math.abs(anchoredY(frame, side) - expectedAnchor(side)) <= 2)
      expect(settledFrom, 'el panel nunca quedó anclado al trigger').toBeGreaterThanOrEqual(0)
      for (let i = settledFrom + 1; i < opaque.length; i++) {
        expect(
          Math.abs(anchoredY(opaque[i], side) - anchoredY(opaque[i - 1], side)),
          'teleport vertical del borde anclado al trigger',
        ).toBeLessThanOrEqual(4.5)
        expect(Math.abs(anchoredY(opaque[i], side) - expectedAnchor(side)), 'el borde anclado se despegó del trigger').toBeLessThanOrEqual(2)
      }

      // The search input is autofocused, so Escape reaches the panel handler.
      await page.keyboard.press('Escape')
      await expect(page.locator(PRODUCT_PANEL)).toHaveCount(0)
    } finally {
      await api.dispose()
    }
  })
})
