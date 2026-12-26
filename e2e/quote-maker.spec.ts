import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'

/** Width and height from a PNG's header. */
const pngSize = (b: Uint8Array) => {
  const v = new DataView(b.buffer, b.byteOffset)
  return [v.getUint32(16), v.getUint32(20)]
}
const preview = (page: Page) => page.getByRole('img', { name: /^Page \d+:/ })
const pages = (page: Page) => page.getByRole('list', { name: 'Pages' }).getByRole('button', { name: /^Page/ })

async function download(page: Page, button: string | RegExp) {
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: button }).click()
  const file = await waiting
  return { name: file.suggestedFilename(), bytes: new Uint8Array(await readFile((await file.path())!)) }
}

test('makes several pages, downloads them, and brings them back later', async ({ page }) => {
  await page.goto('/tools/quote-maker')
  await expect(page.getByRole('button', { name: 'Download picture' })).toBeDisabled()
  await page.getByLabel('Quote', { exact: true }).fill('Stay hungry, stay curious')
  await page.getByLabel(/Who said it/).fill('A friend')

  const one = await download(page, 'Download picture')
  expect(one.name).toBe('stay-hungry-stay-curious.png')
  expect(pngSize(one.bytes)).toEqual([1080, 1350])

  await page.getByRole('button', { name: '+ Add page' }).click()
  await expect(pages(page)).toHaveCount(2)
  await page.getByLabel('Quote', { exact: true }).fill('Ìwà lẹwà')
  await page.getByRole('button', { name: 'Night sky' }).click()
  await page.getByRole('button', { name: '+ Add page' }).click() // left blank on purpose
  await expect(page.getByText('Blank pages are left out.')).toBeVisible()
  await page.getByRole('button', { name: '9:16' }).click()
  await page.getByRole('button', { name: 'Page 2', exact: true }).click()
  await page.getByRole('button', { name: 'Move page earlier' }).click()
  await page.screenshot({ path: 'screenshots/quote-maker.png' })

  const zip = await download(page, 'Download 2 pictures (zip)')
  const files = unzipSync(zip.bytes)
  expect(Object.keys(files).map((n) => n.normalize('NFC'))).toEqual([
    '01-ìwà-lẹwà.png',
    '02-stay-hungry-stay-curious.png',
  ])
  for (const f of Object.values(files)) expect(pngSize(f)).toEqual([1080, 1920])

  // Saved by itself: reloading, or opening it from the home page, brings everything back.
  await expect(page).toHaveURL(/\?history=/)
  await page.waitForTimeout(1200) // the save runs shortly after the last change
  await page.reload()
  await expect(pages(page)).toHaveCount(3)
  await expect(page.getByLabel('Quote', { exact: true })).toHaveValue('Ìwà lẹwà')
  await page.goto('/')
  await expect(page.getByRole('link', { name: /Quote maker/ }).filter({ hasText: 'Ìwà' })).toHaveCount(1)

  // An edit just before leaving isn't lost.
  await page.getByRole('link', { name: /Ìwà lẹwà.*Quote maker/ }).click()
  await page.getByLabel(/Who said it/).fill('Òwe')
  await page.getByRole('link', { name: 'All tools' }).first().click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Every tool.')
  await page.waitForTimeout(500)
  await page.getByRole('link', { name: /Ìwà lẹwà.*Quote maker/ }).click()
  await expect(page.getByLabel(/Who said it/)).toHaveValue('Òwe')

  // Starting again keeps the old set.
  await page.getByRole('button', { name: 'Start a new set' }).click()
  await expect(page.getByLabel('Quote', { exact: true })).toHaveValue('')
  await expect(page).toHaveURL(/quote-maker$/)
  await page.getByLabel('Quote', { exact: true }).fill('Second set')
  await expect(page).toHaveURL(/\?history=/)
  await page.goto('/')
  await expect(page.getByRole('link', { name: /Ìwà lẹwà.*Quote maker/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /Second set.*Quote maker/ })).toBeVisible()
})

test('uses the person’s own picture, and saves it with the project', async ({ page }) => {
  await page.goto('/tools/quote-maker')
  const red = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 600
    const g = c.getContext('2d')!
    g.fillStyle = '#ff0000'
    g.fillRect(0, 0, 600, 600)
    return c.toDataURL('image/png').split(',')[1]!
  })
  await page
    .getByLabel('Use a picture')
    .setInputFiles({ name: 'red.png', mimeType: 'image/png', buffer: Buffer.from(red, 'base64') })
  await page.getByLabel('Darken').fill('0')
  const corner = () =>
    preview(page).evaluate((c: HTMLCanvasElement) => [...c.getContext('2d')!.getImageData(20, 20, 1, 1).data])
  await expect.poll(async () => (await corner())[0]).toBeGreaterThan(220)
  expect((await corner())[1]).toBeLessThan(40)
  await expect(page).toHaveURL(/\?history=/)
  await page.waitForTimeout(1200)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Remove picture' })).toBeVisible()
  await expect.poll(async () => (await corner())[0]).toBeGreaterThan(220)

  await page
    .getByLabel('Change picture')
    .setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('nope') })
  await expect(page.getByRole('alert')).toContainText('couldn’t be opened')
})

test('warns when a quote is too long, and works on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/tools/quote-maker')
  await page.getByLabel('Quote', { exact: true }).fill('word '.repeat(2500))
  await expect(page.getByRole('alert')).toContainText('too long for one page')
  await page.getByLabel('Quote', { exact: true }).fill('Small steps every day')
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.waitForTimeout(300)
  // The picture stays on screen while choosing a style further down.
  await page.getByRole('button', { name: 'Deco' }).click()
  await page.getByRole('group', { name: 'Shape (all pages)' }).scrollIntoViewIfNeeded()
  await expect(preview(page)).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: 'screenshots/quote-maker-phone-scrolled.png' })
  await page.screenshot({ path: 'screenshots/quote-maker-phone.png', fullPage: true })
})

test('a deleted page can be brought back', async ({ page }) => {
  await page.goto('/tools/quote-maker')
  const quote = page.getByLabel('Quote', { exact: true })
  await quote.fill('First')
  await page.getByRole('button', { name: '+ Add page' }).click()
  await quote.fill('Second')
  await page.getByRole('button', { name: 'Page 1', exact: true }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(pages(page)).toHaveCount(1)
  await expect(quote).toHaveValue('Second')
  await page.getByRole('button', { name: 'Undo delete' }).click()
  await expect(pages(page)).toHaveCount(2)
  await expect(quote).toHaveValue('First')
  await expect(page.getByText('Page 1 of 2')).toBeVisible()
})

test('a font that was used once works offline', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.goto('/tools/quote-maker')
  await page.getByLabel('Quote', { exact: true }).fill('Offline')
  await page.getByRole('button', { name: 'Script' }).click()
  const loaded = () =>
    page.evaluate(() => [...document.fonts].some((f) => /Caveat/.test(f.family) && f.status === 'loaded'))
  await expect.poll(loaded).toBe(true)
  await expect(page).toHaveURL(/\?history=/)
  await page.waitForTimeout(1200)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByLabel('Quote', { exact: true })).toHaveValue('Offline')
  await expect.poll(loaded).toBe(true)
})

test('shares pictures to other apps, asking for a second tap if the first ran out', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { shared: string[][] }
    w.shared = []
    Object.assign(navigator, {
      canShare: () => true,
      share: ({ files }: { files: File[] }) => {
        w.shared.push(files.map((f) => `${f.name} ${f.type}`))
        return w.shared.length === 1
          ? Promise.reject(new DOMException('Too late', 'NotAllowedError'))
          : Promise.resolve()
      },
    })
  })
  await page.goto('/tools/quote-maker')
  const quote = page.getByLabel('Quote', { exact: true })
  await quote.fill('One')
  await page.getByRole('button', { name: '+ Add page' }).click()
  await quote.fill('Two')
  await page.getByRole('button', { name: 'Share 2 pictures' }).click()
  await expect(page.getByRole('status')).toContainText('Tap Share once more')
  await page.getByRole('button', { name: 'Share 2 pictures' }).click()
  const shared = () => page.evaluate(() => (window as unknown as { shared: string[][] }).shared)
  await expect.poll(async () => (await shared()).length).toBe(2)
  expect((await shared())[1]).toEqual(['01-one.png image/png', '02-two.png image/png'])
  await expect(page.getByRole('alert')).toHaveCount(0)
})
