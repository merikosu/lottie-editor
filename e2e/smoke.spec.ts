/**
 * Smoke: the home page and every service load from a cold start, by URL and through the
 * service menu, without console errors (the console guard in support/app.ts fails a test
 * on any error or uncaught exception).
 */
import { Editor, expect, openService, test } from './support/app.ts'

test('home renders the three services and the samples', async ({ page }) => {
  await page.goto('./')
  await expect(page).toHaveTitle('Lottie Editor')
  await expect(page.getByRole('heading', { level: 1, name: 'Lottie Editor' })).toBeVisible()
  await expect(page.getByTestId('home-open-edit')).toContainText('Open file…')

  for (const name of ['Editor', 'Customize', 'Optimizer']) {
    const card = page.getByRole('region', { name, exact: true })
    await expect(card.getByRole('heading', { level: 2, name })).toBeVisible()
    await expect(card.getByRole('button', { name, exact: true })).toBeEnabled()
  }

  // Eight samples, the sample of the day first (and large), then a cell for a file of your own.
  const samples = page.getByRole('region', { name: 'Samples' })
  await expect(samples.getByRole('button', { name: /512 × 512/ })).toHaveCount(8)
  await expect(samples.getByRole('listitem').first()).toContainText('Sample of the day')
  await expect(samples.getByRole('listitem').last()).toContainText('Your own file')
})

test('a service card switches to its service', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('region', { name: 'Optimizer', exact: true }).getByRole('button').click()
  await expect(page).toHaveURL(/#\/optimize$/)
  await expect(page.getByTestId('opt-start')).toBeVisible()
})

// Each route from a cold start (a fresh page load, not a hash change of a running app).
const ROUTES = [
  { hash: '#/edit', page: 'welcome', action: 'welcome-open' },
  { hash: '#/customize', page: 'customize-start', action: 'customize-choose' },
  { hash: '#/optimize', page: 'opt-start', action: 'opt-choose' },
]
for (const route of ROUTES) {
  test(`${route.hash} loads without a document`, async ({ page }) => {
    await page.goto(`./${route.hash}`)
    await expect(page.getByTestId(route.page)).toBeVisible()
    await expect(page.getByTestId(route.action)).toBeEnabled()
  })
}

test('an unknown route falls back to home', async ({ page }) => {
  await page.goto('./#/nowhere')
  await expect(page.getByRole('heading', { level: 1, name: 'Lottie Editor' })).toBeVisible()
})

test('the service switcher moves one document between the services', async ({ page }) => {
  const editor = new Editor(page)
  await editor.openSample('bounce')
  await expect(editor.layer('Ball')).toBeVisible()
  await expect(editor.inspector).toBeVisible()
  await expect(editor.timeline).toBeVisible()
  await expect(page.getByRole('contentinfo')).toContainText('512 × 512')

  // The app mark names the current service; its menu marks it and moves to the others.
  const switcher = page.getByTestId('service-switcher')
  await expect(switcher).toHaveAccessibleName('Services: Editor')
  await switcher.click()
  await expect(page.getByRole('menuitemradio', { name: /^Editor/ })).toBeChecked()
  await page.keyboard.press('Escape')

  await openService(page, 'Customize')
  await expect(page).toHaveURL(/#\/customize$/)
  await expect(switcher).toHaveAccessibleName('Services: Customize')
  await expect(page.getByTestId('customize-panel')).toContainText('bounce.json')
  await expect(page.getByTestId('customize-artboard').locator('svg')).toBeAttached()

  await openService(page, 'Optimizer')
  await expect(page).toHaveURL(/#\/optimize$/)
  await expect(page.getByTestId('opt-start-document')).toHaveText(/bounce\.json/)

  // Hash routes live in the browser history.
  await page.goBack()
  await expect(page.getByTestId('customize-panel')).toBeVisible()
  await page.goBack()
  await expect(editor.layer('Ball')).toBeVisible()

  await openService(page, 'Home')
  await expect(page).toHaveURL(/#\/$/)
  await expect(page.getByTestId('home-current')).toContainText('bounce.json')
})
