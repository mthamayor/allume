import { expect, test } from '@playwright/test'
import { makeTestVideo } from './helpers'

test('home lists tools and ⌘K search opens a tool', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Every tool.')
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByPlaceholder('What do you need to do?').fill('mp4 to gif')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/tools\/mp4-to-gif$/)
  await expect(page.getByText('Drop a video here')).toBeVisible()
})

test('MP4 → GIF converts a clip on the device', async ({ page }) => {
  await page.goto('/tools/mp4-to-gif')
  const video = await makeTestVideo(page)
  await page.locator('input[type=file]').first().setInputFiles(video)
  await expect(page.getByText(/frames$/)).toBeVisible()
  await page.getByRole('button', { name: 'Make GIF' }).click()
  const download = page.getByRole('link', { name: 'Download GIF' })
  await expect(download).toBeVisible({ timeout: 90_000 })
  const href = await download.getAttribute('href')
  const header = await page.evaluate(async (u) => {
    const b = new Uint8Array(await (await fetch(u!)).arrayBuffer())
    return String.fromCharCode(...b.slice(0, 6))
  }, href)
  expect(header).toBe('GIF89a')
  await page.screenshot({ path: 'test-results/gif-done.png' })
})

test('land measure draws a shape and reports its area', async ({ page }) => {
  await page.goto('/tools/land-measure')
  const map = page.locator('.maplibregl-canvas')
  await expect(map).toBeVisible()
  await page.waitForTimeout(1500)
  const box = (await map.boundingBox())!
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  for (const [dx, dy] of [
    [-120, -80],
    [120, -90],
    [140, 80],
    [-100, 100],
  ]) {
    await page.mouse.click(cx + dx!, cy + dy!)
    await page.waitForTimeout(150)
  }
  await expect(page.getByText('Area · 4 points')).toBeVisible()
  await page.locator('.measure-vertex').first().click()
  await expect(page.getByText('Shape closed.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download KML' })).toBeEnabled()
  await expect(page.locator('.measure-label')).toHaveCount(4)
  await page.screenshot({ path: 'test-results/land-done.png' })
  // Switching the base map keeps the shape.
  await page.getByRole('button', { name: 'map', exact: true }).click()
  await page.waitForTimeout(2500)
  await expect(page.locator('.measure-label')).toHaveCount(4)
  await page.screenshot({ path: 'test-results/land-map-style.png' })
})

test('satellite zooms past its imagery by enlarging it, then stops', async ({ page }) => {
  // Every satellite tile Esri is asked for, as zoom levels.
  const tileZooms: number[] = []
  page.on('request', (r) => {
    const m = /World_Imagery\/MapServer\/tile\/(\d+)\//.exec(r.url())
    if (m) tileZooms.push(Number(m[1]))
  })
  await page.goto('/tools/land-measure')
  // Rural Niger: Esri imagery only goes to zoom 17 here.
  await page.getByLabel('Search a place or paste coordinates').fill('16.5, 8.0')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(4000)
  const scale = page.locator('.maplibregl-ctrl-scale')
  const landed = await scale.textContent()
  const zoomIn = page.getByRole('button', { name: 'Zoom in' })
  let clicks = 0
  for (; clicks < 8 && (await zoomIn.isEnabled()); clicks++) {
    await zoomIn.click()
    await page.waitForTimeout(1200)
  }
  await expect(zoomIn).toBeDisabled()
  // It landed on the sharpest real imagery, then let us zoom about 3 more levels.
  expect(clicks).toBeGreaterThanOrEqual(3)
  expect(await scale.textContent()).not.toBe(landed)
  // Deeper tiles were made by enlarging real zoom-17 tiles: Esri was never asked for its placeholders.
  expect(Math.max(...tileZooms)).toBe(17)
  await page.screenshot({ path: 'test-results/land-max-zoom.png' })
  // The street map can still zoom further.
  await page.getByRole('button', { name: 'map', exact: true }).click()
  await page.waitForTimeout(1500)
  await expect(zoomIn).toBeEnabled()
})

test('a GIF is saved to history and can be downloaded again', async ({ page }) => {
  await page.goto('/tools/mp4-to-gif')
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles(await makeTestVideo(page))
  await page.getByRole('button', { name: 'Make GIF' }).click()
  await expect(page.getByRole('link', { name: 'Download GIF' })).toBeVisible({ timeout: 90_000 })
  await page.goto('/')
  await page
    .getByRole('region', { name: 'Pick up where you left off' })
    .getByRole('link', { name: /\.gif/ })
    .click()
  await expect(page.getByRole('heading', { name: 'From your history' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Download GIF' })).toHaveAttribute('download', /\.gif$/)
})
