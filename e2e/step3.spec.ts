import { expect, test, type Page } from '@playwright/test'

async function drawPlot(page: Page) {
  const map = page.locator('.maplibregl-canvas')
  await expect(map).toBeVisible()
  await page.waitForTimeout(1000)
  const box = (await map.boundingBox())!
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  for (const [dx, dy] of [
    [-120, -80],
    [120, -90],
    [140, 80],
    [-100, 100],
  ] as const) {
    await page.mouse.click(cx + dx, cy + dy)
    await page.waitForTimeout(150)
  }
  await page.locator('.measure-vertex').first().click()
  await expect(page.getByText('Shape closed.', { exact: false })).toBeVisible()
}

test('pinning a tool shows it under "Your tools"', async ({ page }) => {
  await page.goto('/tools/mp4-to-gif')
  await page.getByRole('button', { name: /^Pin MP4 → GIF/ }).click()
  await expect(page.getByRole('button', { name: /^Unpin MP4 → GIF/ })).toHaveAttribute('aria-pressed', 'true')
  await page.goto('/')
  const yours = page.getByRole('navigation', { name: 'Your tools' })
  await expect(yours.getByRole('link', { name: 'MP4 → GIF' })).toBeVisible()
})

test('a measured plot is saved to history and reopens', async ({ page }) => {
  await page.goto('/tools/land-measure')
  await drawPlot(page)
  await page.waitForTimeout(1500) // autosave runs shortly after the last change
  await page.goto('/')
  const recent = page.getByRole('region', { name: 'Pick up where you left off' })
  const card = recent.getByRole('link', { name: /plot/ })
  await expect(card).toBeVisible()
  await page.screenshot({ path: 'test-results/home-history.png', fullPage: true })
  await card.click()
  await expect(page).toHaveURL(/land-measure\?history=/)
  await expect(page.getByText('Area · 4 points')).toBeVisible()
  await expect(page.locator('.measure-label')).toHaveCount(4)
  // Adjusting it updates the same entry rather than adding a new one.
  await page.goto('/')
  await expect(recent.getByRole('listitem')).toHaveCount(1)
})

test('a KML file chosen on the home page opens in land measure', async ({ page }) => {
  await page.goto('/')
  const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Placemark><Polygon><outerBoundaryIs><LinearRing>
    <coordinates>3.4721,6.4412,0 3.4738,6.4415,0 3.4744,6.4403,0 3.4736,6.4391,0 3.4721,6.4394,0 3.4721,6.4412,0</coordinates>
    </LinearRing></outerBoundaryIs></Polygon></Placemark></kml>`
  await page
    .getByLabel(/choose one/)
    .setInputFiles({ name: 'plot.kml', mimeType: '', buffer: Buffer.from(kml) })
  await expect(page).toHaveURL(/\/tools\/land-measure$/)
  await expect(page.getByText('Area · 5 points')).toBeVisible()
  await expect(page.getByText('Shape closed.', { exact: false })).toBeVisible()
  await page.screenshot({ path: 'test-results/land-imported.png' })
})

test('an unknown file type gets a friendly message', async ({ page }) => {
  await page.goto('/')
  await page
    .getByLabel(/choose one/)
    .setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') })
  await expect(page.getByRole('status').filter({ hasText: 'No tool opens .txt files yet.' })).toBeVisible()
})

test('the app opens offline after the first visit', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload() // let the service worker take control of the page
  await context.setOffline(true)
  await page.goto('/tools/land-measure')
  await expect(page.getByRole('heading', { name: 'Land measure' })).toBeVisible()
  await expect(page.getByText('You’re offline.', { exact: false })).toBeVisible()
  await context.setOffline(false)
})
