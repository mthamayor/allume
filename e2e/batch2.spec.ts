import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import { PDFDocument } from 'pdf-lib'
import { makeTestVideo } from './helpers'

/** A PDF whose page widths (301, 302, …) say which page they were, so order can be checked. */
async function makePdf(name: string, pages: number, widthBase = 300) {
  const doc = await PDFDocument.create()
  for (let i = 1; i <= pages; i++) doc.addPage([widthBase + i, 400])
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) }
}
const pageWidths = async (bytes: Uint8Array) =>
  (await PDFDocument.load(bytes)).getPages().map((p) => Math.round(p.getWidth()))

/** Length in seconds of a downloaded video, measured by the browser. */
async function videoLength(page: Page, bytes: Buffer, type: string) {
  return page.evaluate(
    async ({ b64, type }) => {
      const bin = atob(b64)
      const buf = Uint8Array.from(bin, (c) => c.charCodeAt(0))
      const v = document.createElement('video')
      v.muted = true
      v.src = URL.createObjectURL(new Blob([buf], { type }))
      await new Promise((r, j) => ((v.onloadedmetadata = r), (v.onerror = j)))
      if (!Number.isFinite(v.duration)) {
        v.currentTime = 1e101
        await new Promise((r) => (v.ondurationchange = r))
      }
      return v.duration
    },
    { b64: bytes.toString('base64'), type },
  )
}

test.describe('Currency converter', () => {
  const RATES = { USD: 1, NGN: 1500, GBP: 0.8, EUR: 0.9, GHS: 12, CAD: 1.4, KES: 130, ZAR: 18 }

  test('converts into a list, adds currencies, and works offline from saved rates', async ({
    page,
    context,
  }) => {
    await page.route('https://open.er-api.com/**', (route) =>
      route.fulfill({
        json: { result: 'success', rates: RATES, time_last_update_unix: 1_797_465_752 },
        headers: { 'access-control-allow-origin': '*' },
      }),
    )
    await page.goto('/tools/currency')
    await page.getByLabel(/Amount in/).fill('10')
    const list = page.getByRole('list', { name: 'Converted amounts' })
    await expect(list.getByRole('button', { name: /^₦15,000\.00 Nigerian Naira/ })).toBeVisible()
    await expect(list.getByRole('button', { name: /^£8\.00 British Pound/ })).toBeVisible()

    // Switch to converting from naira.
    await page.getByRole('button', { name: 'Convert from Nigerian Naira instead' }).click()
    await page.getByLabel(/Amount in Nigerian Naira/).fill('3000')
    await expect(list.getByRole('button', { name: /^\$2\.00 US Dollar/ })).toBeVisible()

    // Remove and re-add a currency by searching its name.
    await page.getByRole('button', { name: 'Remove Ghanaian Cedi' }).click()
    await expect(list.getByText('Ghanaian Cedi')).toHaveCount(0)
    await page.getByRole('button', { name: '+ Add a currency' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add a currency' })
    await dialog.getByLabel('Search currencies').fill('cedi')
    await dialog.getByRole('button', { name: /GHS/ }).click()
    await expect(list.getByRole('button', { name: /^GH₵24\.00 Ghanaian Cedi/ })).toBeVisible()

    // Offline: the saved rates still work, and the choices are remembered.
    await page.unroute('https://open.er-api.com/**')
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await page.reload() // let the service worker take control of the page
    await context.setOffline(true)
    await page.reload()
    await expect(page.getByLabel(/Amount in Nigerian Naira/)).toBeVisible()
    await expect(page.getByText(/offline\)/)).toBeVisible()
    await context.setOffline(false)
  })

  test('explains when there are no rates yet', async ({ page }) => {
    await page.route('https://open.er-api.com/**', (route) => route.abort())
    await page.goto('/tools/currency')
    await expect(page.getByText('Couldn’t get exchange rates.')).toBeVisible()
  })
})

test.describe('Merge PDF', () => {
  test('merges files in the order chosen', async ({ page }) => {
    await page.goto('/tools/pdf-merge')
    await page
      .getByLabel(/Choose files/)
      .setInputFiles([await makePdf('a.pdf', 2), await makePdf('b.pdf', 3, 400)])
    await expect(page.getByText('3 pages · ')).toBeVisible()
    await expect(page.getByText('2 files · 5 pages, joined top to bottom.')).toBeVisible()

    // Put b.pdf first.
    await page.getByRole('button', { name: 'Move b.pdf up' }).click()
    await expect(
      page
        .getByRole('list', { name: /Files to merge/ })
        .getByRole('listitem')
        .first(),
    ).toContainText('b.pdf')
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Merge 2 PDFs' }).click()
    const file = await download
    expect(file.suggestedFilename()).toBe('b-merged.pdf')
    expect(await pageWidths(await readFile((await file.path())!))).toEqual([401, 402, 403, 301, 302])
    await expect(page.getByRole('status')).toContainText('was downloaded')
  })

  test('skips files that are not PDFs and explains damaged ones', async ({ page }) => {
    await page.goto('/tools/pdf-merge')
    await page
      .getByLabel(/Choose files/)
      .setInputFiles([
        await makePdf('ok.pdf', 1),
        { name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not really a pdf') },
        { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') },
      ])
    await expect(page.getByText('broken.pdf couldn’t be read as a PDF. It may be damaged.')).toBeVisible()
    await expect(page.getByRole('alert')).toContainText('Only PDF files can be merged')
    await expect(page.getByRole('button', { name: /^Merge/ })).toBeDisabled()
  })
})

test.describe('Split PDF', () => {
  test('pulls out chosen pages, or splits every page into a zip', async ({ page }) => {
    await page.goto('/tools/pdf-split')
    await page.getByLabel(/Choose a file/).setInputFiles(await makePdf('report.pdf', 5))
    await expect(page.getByText(/^5 pages · /)).toBeVisible()

    await page.getByLabel('Pages to keep').fill('9')
    await expect(page.getByText('This PDF has 5 pages: “9” is outside that.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Make PDF' })).toBeDisabled()

    await page.getByLabel('Pages to keep').fill('4-, 1')
    let download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Make PDF' }).click()
    let file = await download
    expect(file.suggestedFilename()).toBe('report-pages.pdf')
    expect(await pageWidths(await readFile((await file.path())!))).toEqual([304, 305, 301])

    await page.getByRole('button', { name: 'Every page' }).click()
    download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Split into 5 PDFs' }).click()
    file = await download
    expect(file.suggestedFilename()).toBe('report-split.zip')
    const zip = unzipSync(await readFile((await file.path())!))
    expect(Object.keys(zip).sort()).toEqual([
      'report-p1.pdf',
      'report-p2.pdf',
      'report-p3.pdf',
      'report-p4.pdf',
      'report-p5.pdf',
    ])
    expect(await pageWidths(zip['report-p3.pdf']!)).toEqual([303])
  })
})

test.describe('HEIC → JPG', () => {
  test('converts an iPhone photo to JPG', async ({ page }) => {
    await page.goto('/tools/heic-to-jpg')
    await page.getByLabel(/Choose files/).setInputFiles('e2e/fixtures/photo.heic')
    const save = page.getByRole('button', { name: 'Download photo.jpg' })
    await expect(save).toBeVisible({ timeout: 30_000 })
    const download = page.waitForEvent('download')
    await save.click()
    const bytes = await readFile((await (await download).path())!)
    expect([...bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff])
    const size = await page.evaluate(async (b64) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]))
      return [bmp.width, bmp.height]
    }, bytes.toString('base64'))
    expect(size).toEqual([120, 80])
  })

  test('points other images to the right tool', async ({ page }) => {
    await page.goto('/tools/heic-to-jpg')
    await page
      .getByLabel(/Choose files/)
      .setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('x') })
    await expect(page.getByText(/use Resize image/)).toBeVisible()
  })
})

test.describe('Video tools', () => {
  test.setTimeout(150_000)

  test('trims a clip exactly', async ({ page }) => {
    await page.goto('/tools/trim-video')
    const video = await makeTestVideo(page, 4)
    await page.getByLabel(/Choose a file/).setInputFiles(video)
    await expect(page.getByLabel('End time')).toBeVisible()
    await page.getByLabel('Start time').fill('1')
    await page.getByLabel('End time').fill('2.5')
    await page.getByRole('button', { name: 'Exact' }).click()
    const download = page.waitForEvent('download', { timeout: 120_000 })
    await page.getByRole('button', { name: 'Trim to 00:01.5' }).click()
    const file = await download
    expect(file.suggestedFilename()).toBe('test-trimmed.mp4')
    const length = await videoLength(page, await readFile((await file.path())!), 'video/mp4')
    expect(length).toBeGreaterThan(1.3)
    expect(length).toBeLessThan(1.7)
  })

  test('compresses a clip to a smaller MP4', async ({ page }) => {
    await page.goto('/tools/compress-video')
    await page.getByLabel(/Choose a file/).setInputFiles(await makeTestVideo(page, 3))
    await page.getByRole('button', { name: 'Smallest' }).click()
    await page.getByLabel('Remove sound').check()
    const download = page.waitForEvent('download', { timeout: 120_000 })
    await page.getByRole('button', { name: 'Compress video', exact: true }).click()
    const file = await download
    expect(file.suggestedFilename()).toBe('test-compressed.mp4')
    const bytes = await readFile((await file.path())!)
    expect(bytes.subarray(4, 8).toString()).toBe('ftyp')
    await expect(page.getByText('Compressed', { exact: true }).locator('..')).toContainText(/\d.*%/)
  })

  test('crops to a shape or a dragged box', async ({ page }) => {
    await page.goto('/tools/crop-video')
    await page.getByLabel(/Choose a file/).setInputFiles(await makeTestVideo(page, 2)) // 320×180
    const size = page.getByTestId('crop-size')
    await expect(size).toHaveText('320 × 180')
    await expect(page.getByRole('button', { name: 'Crop video', exact: true })).toBeDisabled()

    await page.getByRole('button', { name: '1:1' }).click()
    await expect(size).toHaveText('180 × 180')
    await page.getByRole('button', { name: 'Free' }).click()

    // Drag the bottom-right corner up and left by a quarter of the stage.
    const stage = (await page.getByRole('group', { name: /^Crop area/ }).boundingBox())!
    const corner = (await page.locator('[data-handle="se"]').boundingBox())!
    const cx = corner.x + corner.width / 2
    const cy = corner.y + corner.height / 2
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx - stage.width / 4, cy - stage.height / 4, { steps: 5 })
    await page.mouse.up()
    const [w, h] = (await size.textContent())!.split(' × ').map(Number)
    expect(w).toBeLessThan(180)
    expect(h).toBeLessThan(150)

    // Arrow keys move the box without changing its size.
    await page.getByRole('group', { name: /^Crop area/ }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(size).toHaveText(`${w} × ${h}`)

    const download = page.waitForEvent('download', { timeout: 120_000 })
    await page.getByRole('button', { name: 'Crop video', exact: true }).click()
    const file = await download
    expect(file.suggestedFilename()).toBe('test-cropped.mp4')
    const bytes = await readFile((await file.path())!)
    const dims = await page.evaluate(async (b64) => {
      const v = document.createElement('video')
      v.muted = true
      v.src = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'video/mp4' }),
      )
      await new Promise((r, j) => ((v.onloadedmetadata = r), (v.onerror = j)))
      return [v.videoWidth, v.videoHeight]
    }, bytes.toString('base64'))
    expect(dims).toEqual([w, h])
  })
})
