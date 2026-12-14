import { expect, test } from './fixtures'
import { AUTH_FILE, uniqueSuffix } from './helpers'

// Login is setup here, not the subject: auth.spec.ts owns the UI login flow.
test.use({ storageState: AUTH_FILE })

test('creates, searches, edits, toggles, and deletes a user against the real API', async ({ page }) => {
  const suffix = uniqueSuffix()
  const name = `Usuario E2E ${suffix}`
  const editedName = `Usuario Editado ${suffix}`
  const email = `e2e.${suffix}@example.com`

  await page.goto('/#/')
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()

  await page.getByRole('link', { name: 'Usuarios' }).click()
  await expect(page).toHaveURL(/#\/users$/)
  await expect(page.getByRole('heading', { name: 'Usuarios' })).toBeVisible()

  await page.getByRole('button', { name: 'Nuevo Usuario' }).click()
  const createDialog = page.getByRole('dialog', { name: 'Nuevo Usuario' })
  await expect(createDialog).toBeVisible()
  await createDialog.getByLabel('Nombre Completo').fill(name)
  await createDialog.getByLabel('Correo Electrónico').fill(email)
  await createDialog.getByLabel('Contraseña', { exact: true }).fill('password123')
  await createDialog.getByRole('button', { name: 'Rol' }).click()
  // The menu is portaled to the body, so the option is outside the dialog.
  await page.getByRole('option', { name: 'Usuario', exact: true }).click()
  await createDialog.getByRole('button', { name: 'Guardar' }).click()
  await expect(createDialog).toBeHidden()

  const search = page.getByPlaceholder('Buscar usuario...')
  await search.fill(suffix)
  const row = page.locator('tr').filter({ hasText: name })
  await expect(row).toBeVisible()
  await expect(row).toContainText(email)
  await expect(row).toContainText('Usuario')

  await row.getByTitle('Editar usuario').click()
  const editDialog = page.getByRole('dialog', { name: 'Editar Usuario' })
  await expect(editDialog).toBeVisible()
  await expect(editDialog.getByLabel('Correo Electrónico')).toHaveValue(email)
  await editDialog.getByLabel('Nombre Completo').fill(editedName)
  await editDialog.getByRole('button', { name: 'Guardar' }).click()
  await expect(editDialog).toBeHidden()

  const editedRow = page.locator('tr').filter({ hasText: editedName })
  await expect(editedRow).toBeVisible()
  await expect(editedRow).toContainText(email)

  await editedRow.getByTitle('Desactivar usuario').click()
  await expect(page.locator('tr').filter({ hasText: editedName }).getByTitle('Activar usuario')).toBeVisible()

  await page.locator('tr').filter({ hasText: editedName }).getByTitle('Eliminar usuario').click()
  const deleteDialog = page.getByRole('dialog', { name: 'Eliminar Usuario' })
  await expect(deleteDialog).toBeVisible()
  await expect(deleteDialog).toContainText(editedName)
  await deleteDialog.getByRole('button', { name: 'Eliminar', exact: true }).click()
  await expect(deleteDialog).toBeHidden()

  await expect(page.getByText('No se encontraron usuarios.', { exact: true })).toBeVisible()
})

test('el listado no desborda y el switch conserva un objetivo táctil de 44px en móvil', async ({ page }) => {
  await page.goto('/#/users')
  await expect(page.getByRole('heading', { name: 'Usuarios' })).toBeVisible()

  const toggle = page.getByRole('switch').first()
  await expect(toggle).toBeVisible()

  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
  await expect.poll(noOverflow).toBe(true)

  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(async () => {
    const box = await toggle.boundingBox()
    return box ? Math.min(box.width, box.height) : 0
  }).toBeGreaterThanOrEqual(44)
  await expect.poll(noOverflow).toBe(true)
})
