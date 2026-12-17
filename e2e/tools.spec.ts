import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

/** A test photo made in the browser: 800 × 600 PNG with some detail. */
async function makePng(page: Page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 800
    c.height = 600
    const ctx = c.getContext('2d')!
    const g = ctx.createLinearGradient(0, 0, 800, 600)
    g.addColorStop(0, '#6a48f5')
    g.addColorStop(1, '#f4b63f')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 800, 600)
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 120px sans-serif'
    ctx.fillText('Allume', 140, 340)
    return c.toDataURL('image/png').split(',')[1]!
  })
  return { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') }
}

/** Reads the QR code on the page with Chrome's built-in barcode scanner. */
async function scanQr(page: Page): Promise<string | null> {
  return page.evaluate(async () => {
    if (!('BarcodeDetector' in window)) return 'unsupported'
    const img = document.querySelector<HTMLImageElement>('img[alt^="QR code"]')!
    await img.decode()
    // Draw it large with a quiet zone, as a phone camera would see it.
    const c = document.createElement('canvas')
    c.width = c.height = 600
    c.getContext('2d')!.drawImage(img, 0, 0, 600, 600)
    // @ts-expect-error: BarcodeDetector isn't in TypeScript's DOM types yet
    const codes = (await new BarcodeDetector({ formats: ['qr_code'] }).detect(c)) as { rawValue: string }[]
    return codes[0]?.rawValue ?? null
  })
}

test.describe('Resize image', () => {
  test('resizes, converts to JPG, downloads and saves to history', async ({ page }) => {
    await page.goto('/')
    // Dropping a PNG on the home page opens the resizer directly (the only tool for it).
    await page.getByLabel(/choose one/).setInputFiles(await makePng(page))
    await expect(page).toHaveURL(/\/tools\/image-resize$/)
    await expect(page.getByText('800 × 600', { exact: false })).toBeVisible()
    await expect(page.getByText(/^400 × 300 ·/)).toBeVisible() // 50% by default

    await page.getByRole('button', { name: 'Pixels' }).click()
    await page.getByLabel('Width').fill('200')
    await expect(page.getByLabel('Height')).toHaveValue('150')
    await page.getByRole('button', { name: 'JPG', exact: true }).click()
    await expect(page.getByText(/^200 × 150 ·/)).toBeVisible()
    await page.screenshot({ path: 'test-results/tool-resize.png' })

    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: /^Download JPG/ }).click()
    const file = await download
    expect(file.suggestedFilename()).toBe('photo-200x150.jpg')
    const bytes = await readFile((await file.path())!)
    expect([bytes[0], bytes[1]]).toEqual([0xff, 0xd8]) // JPEG signature

    // Back to the home page within the app (a full reload straight away could cut off the save).
    await page.getByRole('link', { name: 'All tools' }).first().click()
    await expect(page.getByRole('link', { name: /photo-200x150\.jpg/ })).toBeVisible()
  })
})

test.describe('JSON formatter', () => {
  test('explains errors, then formats, minifies and sorts', async ({ page }) => {
    await page.goto('/tools/json-format')
    const input = page.getByLabel('Your JSON')
    await input.fill('{"b": 1, "a": [1, 2],}')
    await expect(page.getByRole('alert')).toHaveText(/Line 1, column 22: Trailing comma/)
    await page.screenshot({ path: 'test-results/tool-json-error.png' })

    await input.fill('{"b": 1, "a": [1, 2]}')
    await expect(page.locator('pre')).toHaveText('{\n  "b": 1,\n  "a": [\n    1,\n    2\n  ]\n}')
    await expect(page.getByText('2 keys · depth 2', { exact: false })).toBeVisible()

    await page.getByRole('button', { name: 'Minify' }).click()
    await page.getByLabel('Sort keys A–Z').check()
    await expect(page.locator('pre')).toHaveText('{"a":[1,2],"b":1}')

    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download' }).click()
    expect(await readFile((await (await download).path())!, 'utf8')).toBe('{"a":[1,2],"b":1}')
  })
})

test.describe('QR code', () => {
  test('makes codes that scan, including Wi‑Fi and non-Latin text', async ({ page }) => {
    await page.goto('/tools/qr-code')
    await page.getByLabel('Link or text').fill('https://example.com/menu?table=4')
    await expect(page.getByRole('img', { name: /^QR code for/ })).toBeVisible()
    const scanned = await scanQr(page)
    test.skip(scanned === 'unsupported', 'This Chrome has no built-in barcode scanner')
    expect(scanned).toBe('https://example.com/menu?table=4')

    await page.getByLabel('Link or text').fill('Ọjà ẹ̀wà, Lagos 🌍')
    await expect.poll(() => scanQr(page)).toBe('Ọjà ẹ̀wà, Lagos 🌍')

    await page.getByRole('button', { name: 'Wi‑Fi' }).click()
    await page.getByLabel('Network name').fill('Home')
    await page.getByLabel('Password').fill('secret;1')
    await expect.poll(() => scanQr(page)).toBe('WIFI:T:WPA;S:Home;P:secret\\;1;;')
    await page.screenshot({ path: 'test-results/tool-qr.png' })

    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download PNG' }).click()
    expect((await download).suggestedFilename()).toBe('wifi-Home.png')
  })

  test('warns when the colours will not scan', async ({ page }) => {
    await page.goto('/tools/qr-code')
    await page.getByLabel('Link or text').fill('hello')
    await page.getByLabel('Code colour').fill('#dddddd')
    await expect(page.getByRole('alert')).toContainText('too close')
  })
})

test.describe('Unit converter', () => {
  test('shows every unit at once and remembers the last kind', async ({ page }) => {
    await page.goto('/tools/unit-convert')
    await page.getByLabel(/^Amount in/).fill('5')
    await expect(page.getByRole('button', { name: '16.4042 Feet. Copy' })).toBeVisible()

    await page.getByRole('tab', { name: 'Temperature' }).click()
    await page.getByLabel(/^Amount in/).fill('100')
    await expect(page.getByRole('button', { name: '212 Fahrenheit. Copy' })).toBeVisible()
    await expect(page.getByRole('button', { name: '373.15 Kelvin. Copy' })).toBeVisible()
    await page.screenshot({ path: 'test-results/tool-units.png' })

    await page.reload()
    await expect(page.getByRole('tab', { name: 'Temperature' })).toHaveAttribute('aria-selected', 'true')
  })
})
