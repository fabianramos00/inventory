import type { Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import {
  bootstrap,
  mockApi,
  product,
  type Routes,
} from './support'

function salesRoutes(): Routes {
  return {
    'GET /api/v1/sales/stats': { body: { unpaid_count: 1, undelivered_count: 2, total_amount_sum: 125.5, amount_paid_sum: 100 } },
    'GET /api/v1/sales': { body: { items: [], has_next: false } },
    'GET /api/v1/users/options': { body: { items: [], has_next: false, skip: 0, limit: 20 } },
    'GET /api/v1/sales/clients': { body: { items: [], has_next: false } },
  }
}

type StyleMap = Record<string, string>

async function computed(locator: Locator, props: string[]): Promise<StyleMap> {
  return locator.evaluate((el, list) => {
    const s = getComputedStyle(el)
    const out: Record<string, string> = {}
    for (const p of list) out[p] = (s as unknown as Record<string, string>)[p]
    return out
  }, props)
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error('element has no layout box')
  return box
}

// Resolves a custom property the way the browser resolves it, so the expected
// ring color comes from the token and not from a hardcoded hex.
async function resolveToken(page: Page, token: string) {
  return page.evaluate(name => {
    const probe = document.createElement('div')
    probe.style.color = `var(${name})`
    document.body.appendChild(probe)
    const value = getComputedStyle(probe).color
    probe.remove()
    return value
  }, token)
}

// Opens the calendar through the keyboard. Chromium only matches
// :focus-visible on programmatic focus when the last interaction was a key
// press; a pointer click followed by element.focus() leaves the modality at
// pointer, so the day silently loses its inset ring and reads offset 0px
// (plan R5). Enter keeps the keyboard modality, so react-day-picker's
// autoFocus lands on a day whose :focus-visible state is real.
async function openCalendarWithKeyboard(page: Page, label: string) {
  const day = page.getByRole('textbox', { name: `${label} día` })
  await day.focus()
  await page.keyboard.press('ArrowRight') // day -> month segment
  await page.keyboard.press('ArrowRight') // month -> year segment
  await page.keyboard.press('Tab') // year segment -> calendar button
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: label })
  await expect(dialog).toBeVisible()
  return dialog
}

const RING_PROPS = ['outlineWidth', 'outlineStyle', 'outlineColor', 'outlineOffset', 'boxShadow', 'borderColor']

test.beforeEach(async ({ page }) => {
  // noop; individual tests bootstrap as needed
  void page
})

test('1 text input keyboard focus shows calm ring', async ({ page }) => {
  await page.goto('/#/login')
  const input = page.getByLabel('Correo electrónico')
  await page.keyboard.press('Tab')
  await input.focus()
  const s = await computed(input, RING_PROPS)
  expect(s.outlineWidth).toBe('2px')
  expect(s.outlineStyle).toBe('solid')
  expect(s.outlineColor).toBe('rgb(95, 99, 104)')
  expect(s.outlineOffset).toBe('2px')
  expect(s.boxShadow).toBe('none')
  expect(s.borderColor).toBe('rgb(209, 213, 219)')
})

test('2 FilterSelect trigger keyboard focus shows calm ring', async ({ page }) => {
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.goto('/#/sales')
  const trigger = page.getByRole('button', { name: 'Método pago' })
  await page.keyboard.press('Tab')
  await trigger.focus()
  const s = await computed(trigger, RING_PROPS)
  expect(s.outlineWidth).toBe('2px')
  expect(s.outlineStyle).toBe('solid')
  expect(s.outlineColor).toBe('rgb(95, 99, 104)')
  expect(s.outlineOffset).toBe('2px')
  expect(s.boxShadow).toBe('none')
  expect(s.borderColor).toBe('rgb(209, 213, 219)')
})

test('3 FilterSelect trigger mouse click shows no ring', async ({ page }) => {
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.goto('/#/sales')
  const trigger = page.getByRole('button', { name: 'Método pago' })
  await trigger.click()
  const s = await computed(trigger, ['outlineStyle'])
  expect(s.outlineStyle).toBe('none')
})

test('4 date group segment focus shows group ring; segments no ring', async ({ page }) => {
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.goto('/#/sales')
  const group = page.locator('[class*="dateFilterInput"]').first()
  const segment = page.getByRole('textbox', { name: 'Fecha inicio día' })
  await page.keyboard.press('Tab')
  await segment.focus()
  const g = await computed(group, ['outlineWidth', 'outlineStyle', 'outlineColor', 'outlineOffset'])
  expect(g.outlineWidth).toBe('2px')
  expect(g.outlineStyle).toBe('solid')
  expect(g.outlineColor).toBe('rgb(95, 99, 104)')
  expect(g.outlineOffset).toBe('2px')
  const seg = await computed(segment, ['outlineStyle'])
  expect(seg.outlineStyle).toBe('none')
})

test('5 date group while calendar open has no group ring; focused day inset', async ({ page }) => {
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.goto('/#/sales')
  const group = page.locator('[class*="dateFilterInput"]').first()
  const dialog = await openCalendarWithKeyboard(page, 'Fecha inicio')

  const g = await computed(group, ['outlineStyle'])
  expect(g.outlineStyle).toBe('none')

  // Move inside the grid with the arrow keys: focus stays keyboard-driven, so
  // the inset ring below is the real :focus-visible treatment and not a
  // pointer-modality miss.
  await page.keyboard.press('ArrowRight')
  const focusedDay = dialog.locator('button:focus')
  await expect(focusedDay).toBeFocused()
  await expect.poll(() => focusedDay.evaluate(el => el.matches(':focus-visible'))).toBe(true)

  const d = await computed(focusedDay, ['outlineWidth', 'outlineStyle', 'outlineOffset'])
  expect(d.outlineWidth).toBe('2px')
  expect(d.outlineStyle).toBe('solid')
  expect(d.outlineOffset).toBe('-2px')
})

test('6 calendar closes on Escape restores ring', async ({ page }) => {
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.goto('/#/sales')
  const group = page.locator('[class*="dateFilterInput"]').first()
  const calendarButton = page.getByRole('button', { name: 'Seleccionar fecha inicio' })
  await calendarButton.click()
  const dialog = page.getByRole('dialog', { name: 'Fecha inicio' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect.poll(async () => (await computed(group, ['outlineStyle'])).outlineStyle).toBe('solid')
  const g = await computed(group, ['outlineWidth'])
  expect(g.outlineWidth).toBe('2px')
})

test('7 menu option keyboard focus uses inset ring', async ({ page }) => {
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.goto('/#/sales')
  const trigger = page.getByRole('button', { name: 'Método pago' })
  await page.keyboard.press('Tab')
  await trigger.focus()
  // The first ArrowDown only opens the list; the second one moves focus into it
  // (useListbox.handleTriggerKeyDown).
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  const option = page.getByRole('option', { name: 'Todos' })
  await expect(option).toBeFocused()
  const s = await computed(option, ['outlineWidth', 'outlineStyle', 'outlineOffset'])
  expect(s.outlineWidth).toBe('2px')
  expect(s.outlineStyle).toBe('solid')
  expect(s.outlineOffset).toBe('-2px')
})

test('8 dark surface control focus uses light ring', async ({ page }) => {
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.goto('/#/sales')
  const link = page.getByRole('link', { name: 'Inventario' })
  await page.keyboard.press('Tab')
  await link.focus()
  const s = await computed(link, ['outlineColor'])
  expect(s.outlineColor).toBe('rgb(245, 248, 252)')
})

test('9 skip link focus uses light ring and is visible', async ({ page }) => {
  // The skip link lives in AppLayout, so it only exists on authenticated
  // routes; /#/login renders outside the shell.
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.goto('/#/sales')
  const skip = page.getByRole('link', { name: 'Saltar al contenido' })
  // React mounts after load; tabbing before the shell exists lands on <body>.
  await expect(skip).toBeAttached()
  await page.keyboard.press('Tab')
  await expect(skip).toBeFocused()
  const s = await computed(skip, ['outlineColor'])
  expect(s.outlineColor).toBe('rgb(245, 248, 252)')
  await expect(skip).toBeVisible()
})

test('10 mobile filter row scrolls with ring clearance at 320px', async ({ page }) => {
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.setViewportSize({ width: 320, height: 600 })
  await page.goto('/#/sales')

  const noPageOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
  expect(noPageOverflow).toBeTruthy()

  const row = page.locator('[class*="controlsBar"] > [class*="actions"]')
  await expect(row).toBeVisible()
  expect((await computed(row, ['overflowX'])).overflowX).toBe('auto')
  // Web fonts resize the row after load; scrolling before they settle leaves
  // the last trigger beyond the end of the scroll range.
  await page.evaluate(() => document.fonts.ready)

  // The 2px ring sits 2px outside the control, so the scroll container must
  // leave at least 4px of padding on each side or it clips the ring (plan R3).
  const rowBox = await boxOf(row)

  await row.evaluate(el => { el.scrollLeft = 0 })
  const firstTrigger = row.locator('button').first()
  await page.keyboard.press('Tab')
  await firstTrigger.focus()
  await expect(firstTrigger).toBeFocused()
  expect((await computed(firstTrigger, ['outlineStyle'])).outlineStyle).toBe('solid')
  const firstBox = await boxOf(firstTrigger)
  expect(firstBox.x - rowBox.x).toBeGreaterThanOrEqual(4)

  await row.evaluate(el => { el.scrollLeft = el.scrollWidth })
  const lastGroup = page.locator('[class*="dateFilterInput"]').last()
  await lastGroup.locator('input').first().focus()
  await expect(page.getByRole('textbox', { name: 'Fecha fin día' })).toBeFocused()
  expect((await computed(lastGroup, ['outlineStyle'])).outlineStyle).toBe('solid')
  await expect.poll(async () => {
    const r = await boxOf(row)
    const l = await boxOf(lastGroup)
    return r.x + r.width - (l.x + l.width)
  }).toBeGreaterThanOrEqual(4)
})

test('11 forced colors shows solid 2px ring with no shadow', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await page.goto('/#/login')
  const input = page.getByLabel('Correo electrónico')
  await page.keyboard.press('Tab')
  await input.focus()
  const s = await computed(input, ['outlineWidth', 'outlineStyle', 'outlineOffset', 'boxShadow'])
  expect(s.outlineWidth).toBe('2px')
  expect(s.outlineStyle).toBe('solid')
  expect(s.outlineOffset).toBe('2px')
  expect(s.boxShadow).toBe('none')
})

test('12 reduced motion sets transition duration 0s', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.goto('/#/sales')
  const group = page.locator('[class*="dateFilterInput"]').first()
  const s = await computed(group, ['transitionDuration'])
  expect(s.transitionDuration).toBe('0s')
})

test('13 error field focus retains red border with neutral ring', async ({ page }) => {
  await bootstrap(page)
  await mockApi(page, {
    ...salesRoutes(),
    'GET /api/v1/inventory/products': { body: { items: [product(1)], has_next: false } },
  })
  await page.goto('/#/sales/create')
  await expect(page.getByRole('heading', { name: 'Crear venta' })).toBeVisible()
  await page.getByPlaceholder('Buscar producto por nombre o SKU...').fill('Producto')
  await page.getByRole('option', { name: /Producto 1/ }).first().click()
  const qty = page.locator('#create-item-1-quantity')
  await qty.fill('0')
  await page.keyboard.press('Tab')
  await qty.focus()
  // border-color transitions on the error state (var(--motion-fast)); a read
  // right after focus() can sample mid-transition, so poll for the settled value.
  await expect.poll(async () => (await computed(qty, ['borderColor'])).borderColor).toBe('rgb(185, 28, 28)')
  const s = await computed(qty, ['outlineColor'])
  expect(s.outlineColor).toBe('rgb(95, 99, 104)')
})

test('14 disabled control has no ring and is not focusable', async ({ page }) => {
  await page.goto('/#/login')
  await page.evaluate(() => {
    const btn = document.createElement('button')
    btn.disabled = true
    btn.textContent = 'disabled'
    btn.className = 'form-input'
    document.body.appendChild(btn)
  })
  const btn = page.getByRole('button', { name: 'disabled' })
  await expect(btn).toBeDisabled()
  await btn.focus().catch(() => {})
  const s = await computed(btn, ['outlineStyle'])
  expect(s.outlineStyle).toBe('none')
})

test('15 tabindex -1 target is excluded from focus ring', async ({ page }) => {
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.goto('/#/sales')
  const main = page.locator('#main-content')
  await main.focus()
  await expect(main).toBeFocused()
  // A fresh page still matches :focus-visible on programmatic focus in
  // Chromium, so the exclusion is observable. Chromium then applies its own
  // 1px `auto` UA outline, so 0px is not reachable; the app ring is the guard:
  // before the [tabindex]:not([tabindex="-1"]) exclusion it painted 2px solid.
  expect(await main.evaluate(el => el.matches(':focus-visible'))).toBe(true)
  const s = await computed(main, ['outlineWidth', 'outlineStyle'])
  expect(s.outlineWidth).not.toBe('2px')
  expect(s.outlineStyle).not.toBe('solid')
})

test('16 selected calendar day rings with the surface token, not the ink ring', async ({ page }) => {
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.goto('/#/sales')

  await page.getByRole('textbox', { name: 'Fecha inicio día' }).fill('15')
  await page.getByRole('textbox', { name: 'Fecha inicio mes' }).fill('03')
  await page.getByRole('textbox', { name: 'Fecha inicio año' }).fill('2026')
  await expect(page.getByRole('button', { name: /^Seleccionar fecha inicio: 15\/03\/2026$/ })).toBeVisible()

  const dialog = await openCalendarWithKeyboard(page, 'Fecha inicio')
  const selectedDay = dialog.locator('.rdp-selected .rdp-day_button')
  await expect(selectedDay).toBeFocused()
  await expect.poll(() => selectedDay.evaluate(el => el.matches(':focus-visible'))).toBe(true)

  const surface = await resolveToken(page, '--surface')
  const ink = await resolveToken(page, '--ink-2')
  const s = await computed(selectedDay, ['outlineWidth', 'outlineStyle', 'outlineColor', 'outlineOffset'])
  expect(s.outlineWidth).toBe('2px')
  expect(s.outlineStyle).toBe('solid')
  expect(s.outlineOffset).toBe('-2px')
  expect(s.outlineColor).toBe(surface)
  expect(s.outlineColor).not.toBe(ink)
})

test('17 forced colors keeps inset rings on options and calendar days', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.goto('/#/sales')

  // Standalone control keeps the outer ring.
  const trigger = page.getByRole('button', { name: 'Método pago' })
  await page.keyboard.press('Tab')
  await trigger.focus()
  const t = await computed(trigger, ['outlineWidth', 'outlineStyle', 'outlineOffset'])
  expect(t.outlineWidth).toBe('2px')
  expect(t.outlineStyle).toBe('solid')
  expect(t.outlineOffset).toBe('2px')

  // Menu options stay inset, otherwise the scrolling list clips the ring. The
  // shorthand must not reset outline-offset under forced colors (plan R2).
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  const option = page.getByRole('option', { name: 'Todos' })
  await expect(option).toBeFocused()
  const o = await computed(option, ['outlineWidth', 'outlineStyle', 'outlineOffset'])
  expect(o.outlineWidth).toBe('2px')
  expect(o.outlineStyle).toBe('solid')
  expect(o.outlineOffset).toBe('-2px')
  await page.keyboard.press('Escape')

  // Calendar days behave the same as menu options.
  const dialog = await openCalendarWithKeyboard(page, 'Fecha inicio')
  await page.keyboard.press('ArrowRight')
  const day = dialog.locator('button:focus')
  await expect(day).toBeFocused()
  const d = await computed(day, ['outlineWidth', 'outlineStyle', 'outlineOffset'])
  expect(d.outlineWidth).toBe('2px')
  expect(d.outlineStyle).toBe('solid')
  expect(d.outlineOffset).toBe('-2px')
})

test('18 tabindex -1 sale-form title is excluded from focus ring', async ({ page }) => {
  await bootstrap(page)
  await mockApi(page, salesRoutes())
  await page.goto('/#/sales/create')
  const title = page.getByRole('heading', { name: 'Crear venta' })
  await expect(title).toBeVisible()
  await title.focus()
  await expect(title).toBeFocused()
  // Same contract as #main-content: the app's 2px solid ring is excluded, the
  // UA 1px `auto` outline is browser-owned.
  expect(await title.evaluate(el => el.matches(':focus-visible'))).toBe(true)
  const s = await computed(title, ['outlineWidth', 'outlineStyle'])
  expect(s.outlineWidth).not.toBe('2px')
  expect(s.outlineStyle).not.toBe('solid')
})
