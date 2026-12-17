import { expect, test } from '@playwright/test'

// A spot in Lagos with full-depth satellite imagery.
const HOME = { latitude: 6.4412, longitude: 3.4721 }

test.describe('without location permission', () => {
  test('does not ask for location or move the map on open', async ({ page }) => {
    await page.goto('/tools/land-measure')
    await page.waitForTimeout(2500)
    await expect(page.locator('.me-dot')).toHaveCount(0)
    await expect(page.locator('.maplibregl-ctrl-scale')).toContainText('km')
  })
})

test.describe('with location permission', () => {
  test.use({ permissions: ['geolocation'], geolocation: { ...HOME, accuracy: 5 } })

  test('zooms to the user on open and shows their position', async ({ page }) => {
    await page.goto('/tools/land-measure')
    await expect(page.locator('.me-dot')).toBeVisible()
    // Lands at street level: the scale bar shows 50 m or less.
    const scaleBar = page.locator('.maplibregl-ctrl-scale')
    await expect
      .poll(
        async () => {
          const t = await scaleBar.innerText()
          return /^\d+\s+m$/.test(t) ? parseInt(t) : Infinity
        },
        { timeout: 15_000 },
      )
      .toBeLessThanOrEqual(50)
    await page.waitForTimeout(1500) // let the imagery load for the screenshot
    await page.screenshot({ path: 'test-results/located.png' })
  })

  test('does not jump away from a shape opened from a file', async ({ page }) => {
    await page.goto('/')
    // A plot far from the user's location.
    const kml = `<kml><Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>-0.1300,51.5000,0 -0.1290,51.5000,0 -0.1290,51.5006,0 -0.1300,51.5000,0</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></kml>`
    await page
      .getByLabel(/choose one/)
      .setInputFiles({ name: 'london.kml', mimeType: '', buffer: Buffer.from(kml) })
    await expect(page.getByText('Area · 3 points')).toBeVisible()
    await page.waitForTimeout(3000)
    // The plot's corners are still on screen.
    const box = (await page.locator('.maplibregl-canvas').boundingBox())!
    for (const v of await page.locator('.measure-vertex').all()) {
      const b = (await v.boundingBox())!
      expect(b.x).toBeGreaterThan(box.x)
      expect(b.x).toBeLessThan(box.x + box.width)
    }
  })

  test('walking a 50 m square measures about 2,500 m²', async ({ page, context }) => {
    test.setTimeout(90_000)
    await page.goto('/tools/land-measure')
    await page.getByRole('button', { name: 'Walk the boundary with GPS' }).click()
    const panel = page.getByRole('region', { name: 'Walk the boundary' })
    await expect(panel.getByText('GPS ±5 m')).toBeVisible()

    // 50 m in degrees at this latitude.
    const dLat = 50 / 111_195
    const dLng = 50 / (111_195 * Math.cos((HOME.latitude * Math.PI) / 180))
    const corners = [
      [0, 0],
      [dLat, 0],
      [dLat, dLng],
      [0, dLng],
    ]
    for (const [i, [la, ln]] of corners.entries()) {
      await context.setGeolocation({
        latitude: HOME.latitude + la!,
        longitude: HOME.longitude + ln!,
        accuracy: 4,
      })
      const mark = panel.getByRole('button', { name: new RegExp(`^Mark corner ${'ABCD'[i]} here`) })
      await expect(mark).toBeEnabled()
      await mark.click()
      await expect(panel.getByRole('button', { name: /^Hold still/ })).toBeVisible()
      await expect(page.getByText(`Area · ${i + 1} point`)).toBeVisible({ timeout: 8000 })
    }
    await panel.getByRole('button', { name: 'Finish shape' }).click()
    await expect(panel.getByText('Shape closed.', { exact: false })).toBeVisible()
    await page.getByRole('button', { name: 'm²' }).click()
    const value = await page.locator('aside p.display').first().innerText()
    const m2 = Number(value.replace(/,/g, ''))
    expect(m2).toBeGreaterThan(2450)
    expect(m2).toBeLessThan(2550)
    // The map stays zoomed in on the walk, not the whole world.
    await expect(page.locator('.maplibregl-ctrl-scale')).toHaveText(/^\d+\s+m$/)
    await page.screenshot({ path: 'test-results/walked.png' })
  })
})
