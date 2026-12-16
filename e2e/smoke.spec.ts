import { expect, test, type Page } from '@playwright/test'

/** Records a short coloured test clip in the browser itself, so the tests need no video files. */
async function makeTestVideo(page: Page): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const { b64, type } = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')!
    const type = MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : 'video/webm'
    const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: type })
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => chunks.push(e.data)
    rec.start()
    const t0 = performance.now()
    await new Promise<void>((resolve) => {
      const draw = () => {
        const t = (performance.now() - t0) / 1000
        ctx.fillStyle = '#F4B63F'
        ctx.fillRect(0, 0, 320, 180)
        ctx.fillStyle = '#6A48F5'
        ctx.beginPath()
        ctx.arc(40 + t * 80, 90, 30, 0, Math.PI * 2)
        ctx.fill()
        if (t < 3) requestAnimationFrame(draw)
        else resolve()
      }
      draw()
    })
    rec.stop()
    await new Promise((r) => (rec.onstop = r))
    const buf = new Uint8Array(await new Blob(chunks, { type }).arrayBuffer())
    let bin = ''
    buf.forEach((b) => (bin += String.fromCharCode(b)))
    return { b64: btoa(bin), type }
  })
  return {
    name: type === 'video/mp4' ? 'test.mp4' : 'test.webm',
    mimeType: type,
    buffer: Buffer.from(b64, 'base64'),
  }
}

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

test('satellite zoom stops where imagery runs out', async ({ page }) => {
  await page.goto('/tools/land-measure')
  // Rural Niger: Esri imagery only goes to zoom 17 here.
  await page.getByLabel('Search a place or paste coordinates').fill('16.5, 8.0')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(4000)
  const zoomIn = page.getByRole('button', { name: 'Zoom in' })
  for (let i = 0; i < 3 && (await zoomIn.isEnabled()); i++) {
    await zoomIn.click()
    await page.waitForTimeout(1200)
  }
  await expect(zoomIn).toBeDisabled()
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
