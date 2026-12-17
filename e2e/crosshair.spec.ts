import { expect, test, type Page } from '@playwright/test'

// A phone: touch screen, so crosshair mode is on by default.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

const ORIGIN = { lat: 6.4412, lng: 3.4721 }
const dLat = 50 / 111_195
const dLng = 50 / (111_195 * Math.cos((ORIGIN.lat * Math.PI) / 180))

/** Puts the map's centre (under the crosshair) on a spot, the way dragging the map would. */
async function aimAt(page: Page, lat: number, lng: number) {
  await page.getByLabel('Search a place or paste coordinates').fill(`${lat.toFixed(7)}, ${lng.toFixed(7)}`)
  await page.getByLabel('Search a place or paste coordinates').press('Enter')
  await page.waitForTimeout(3500) // let the fly-to finish
}

test('crosshair mode: aim, add corners with the button, close on the first corner', async ({ page }) => {
  await page.goto('/tools/land-measure')
  await expect(page.getByRole('button', { name: 'Crosshair mode' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Move the map to put the crosshair on a corner.')).toBeVisible()

  const corners = [
    [0, 0],
    [dLat, 0],
    [dLat, dLng],
    [0, dLng],
  ] as const
  for (const [i, [la, ln]] of corners.entries()) {
    await aimAt(page, ORIGIN.lat + la, ORIGIN.lng + ln)
    await page.getByRole('button', { name: `Add corner ${'ABCD'[i]}` }).click()
    await expect(page.getByText(`Area · ${i + 1} point`)).toBeVisible()
  }

  // A tap on the map doesn't add a point in crosshair mode.
  const map = (await page.locator('.maplibregl-canvas').boundingBox())!
  await page.mouse.click(map.x + map.width - 50, map.y + map.height * 0.4) // clear of the toolbar
  await expect(page.getByText('Area · 4 points')).toBeVisible()

  // Back over the first corner, the button closes the shape.
  await aimAt(page, ORIGIN.lat, ORIGIN.lng + dLng * 0.02)
  await page.screenshot({ path: 'test-results/crosshair-closing.png' })
  await page.getByRole('button', { name: 'Close shape' }).click()
  await expect(page.getByText('Shape closed.', { exact: false })).toBeVisible()

  await page.getByRole('button', { name: 'm²' }).click()
  const m2 = Number((await page.locator('aside p.display').first().innerText()).replace(/,/g, ''))
  expect(m2).toBeGreaterThan(2490)
  expect(m2).toBeLessThan(2510)
})

test('crosshair mode can be switched off to tap points directly', async ({ page }) => {
  await page.goto('/tools/land-measure')
  await page.getByRole('button', { name: 'Crosshair mode' }).click()
  await expect(page.getByRole('button', { name: /^Add corner/ })).toHaveCount(0)
  await aimAt(page, ORIGIN.lat, ORIGIN.lng)
  const map = (await page.locator('.maplibregl-canvas').boundingBox())!
  await page.mouse.click(map.x + map.width / 2, map.y + map.height / 3)
  await expect(page.getByText('Area · 1 point')).toBeVisible()
})
