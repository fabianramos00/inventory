import { test as base, expect } from '@playwright/test'

/**
 * The Wails desktop shell injects `window.go` before the React app starts.
 * A production `vite build` has no Wails binding, so serving the bundle with
 * `vite preview` would abort in `bootstrap()` and render the startup error.
 * Inject the same binding the desktop app provides so the built assets are
 * exercised instead of the Vite dev server.
 */
export const test = base.extend({
  page: async ({ page }, provide) => {
    await page.addInitScript(() => {
      const scope = window as unknown as {
        go?: { main?: { App?: { GetAPIBaseURL?: () => Promise<string> } } }
      }
      scope.go = {
        main: {
          App: { GetAPIBaseURL: async () => 'http://127.0.0.1:8787/api/v1' },
        },
      }
    })
    await provide(page)
  },
})

export { expect }
