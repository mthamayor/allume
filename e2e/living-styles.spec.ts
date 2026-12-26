import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const quote = (page: Page) => page.getByLabel('Quote', { exact: true })
const preview = (page: Page) => page.getByRole('img', { name: /^Page \d+:/ })
const style = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Style' }).getByRole('button', { name, exact: true })

/** A small copy of the preview's pixels. */
const look = (page: Page) =>
  preview(page).evaluate((c: HTMLCanvasElement) => {
    const s = document.createElement('canvas')
    s.width = 40
    s.height = 50
    const g = s.getContext('2d')!
    g.drawImage(c, 0, 0, 40, 50)
    return [...g.getImageData(0, 0, 40, 50).data]
  })
const difference = (a: number[], b: number[]) => a.reduce((n, x, i) => n + Math.abs(x - b[i]!), 0) / a.length

/** Average change between moments of a video, and how bright its middle is at each. */
async function watch(page: Page, bytes: Buffer, times: number[]) {
  return page.evaluate(
    async ({ b64, times }) => {
      const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      const v = document.createElement('video')
      v.muted = true
      v.src = URL.createObjectURL(new Blob([data], { type: 'video/mp4' }))
      await new Promise((r, j) => ((v.onloadeddata = r), (v.onerror = j)))
      const c = document.createElement('canvas')
      c.width = 108
      c.height = 135
      const g = c.getContext('2d', { willReadFrequently: true })!
      const shots: number[][] = []
      const white: number[] = []
      for (const t of times) {
        v.currentTime = t
        await new Promise((r) => (v.onseeked = r))
        g.drawImage(v, 0, 0, 108, 135)
        shots.push([...g.getImageData(0, 0, 108, 25).data]) // the artwork above the words
        const mid = g.getImageData(0, 45, 108, 45).data
        let n = 0
        for (let i = 0; i < mid.length; i += 4) if (Math.min(mid[i]!, mid[i + 1]!, mid[i + 2]!) > 200) n++
        white.push(n)
      }
      const change = shots
        .slice(1)
        .map((s, i) => s.reduce((n, x, j) => n + Math.abs(x - shots[i]![j]!), 0) / s.length)
      return { change, white, length: v.duration }
    },
    { b64: bytes.toString('base64'), times },
  )
}

async function makeVideo(page: Page) {
  await page.getByRole('button', { name: /^Make video/ }).click()
  await expect(page.getByRole('status')).toContainText('Ready', { timeout: 60_000 })
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download video' }).click()
  return readFile((await (await waiting).path())!)
}

for (const name of ['Silk', 'Rainy window', 'Fireflies', 'Golden sea', 'Ink in water', 'Adire'])
  test(`${name} moves in the preview`, async ({ page }) => {
    const errors: string[] = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.goto('/tools/quote-maker')
    await quote(page).fill('What you water grows')
    await style(page, name).click()
    await expect(style(page, name)).toHaveAttribute('aria-pressed', 'true')
    await page.waitForTimeout(2600) // until the words are in place
    const first = await look(page)
    await page.waitForTimeout(700)
    expect(difference(first, await look(page))).toBeGreaterThan(0.25)
    expect(errors).toEqual([])
  })

test('the preview can be paused and played', async ({ page }) => {
  await page.goto('/tools/quote-maker')
  await quote(page).fill('What you water grows')
  await style(page, 'Adire').click()
  await page.getByRole('button', { name: 'Pause preview' }).click()
  await page.waitForTimeout(150)
  const paused = await look(page)
  await page.waitForTimeout(500)
  expect(difference(paused, await look(page))).toBe(0)
  await page.getByRole('button', { name: 'Play preview' }).click()
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible()
  await page.waitForTimeout(1500)
  await page.evaluate(() => scrollTo(0, 0))
  await page.screenshot({ path: 'screenshots/living-styles.png' })
})

test('scenes and words move in the video, and the first words can be there from the start', async ({
  page,
}) => {
  await page.goto('/tools/quote-maker')
  await quote(page).fill('Keep on going, slowly')
  await style(page, 'Silk').click()
  await page.getByRole('button', { name: 'Video', exact: true }).click()
  await page.getByLabel('Seconds per page').fill('4')
  const v = await watch(page, await makeVideo(page), [0, 2.5, 3.2, 3.9])
  expect(v.white[0]!).toBeLessThan(5) // no words yet
  expect(v.white[2]!).toBeGreaterThan(60)
  for (const c of v.change) expect(c).toBeGreaterThan(0.4) // the silk never stops

  await page.getByLabel('Show the first quote straight away').check()
  const cover = await watch(page, await makeVideo(page), [0, 1])
  expect(cover.white[0]!).toBeGreaterThan(60)
})

test('the word motion is chosen per page and saved', async ({ page }) => {
  await page.goto('/tools/quote-maker')
  await quote(page).fill('One')
  const motions = page.getByRole('group', { name: /How the words arrive/ })
  await style(page, 'Fireflies').click()
  await expect(motions.getByRole('button', { name: 'Glow' })).toHaveAttribute('aria-pressed', 'true')
  await motions.getByRole('button', { name: 'Write' }).click()
  await expect(page).toHaveURL(/\?history=/)
  await page.waitForTimeout(1200)
  await page.reload()
  await expect(motions.getByRole('button', { name: 'Write' })).toHaveAttribute('aria-pressed', 'true')
  await expect(style(page, 'Fireflies')).toHaveAttribute('aria-pressed', 'true')
})

test('stays still for people who prefer less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/tools/quote-maker')
  await quote(page).fill('Be still')
  await style(page, 'Golden sea').click()
  await expect(page.getByRole('button', { name: 'Play preview' })).toBeVisible()
  await page.waitForTimeout(300)
  const before = await look(page)
  await page.waitForTimeout(500)
  expect(difference(before, await look(page))).toBe(0)
})

test('still works on a device that can’t draw scenes', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, o?: unknown) {
      return kind === 'webgl2' ? null : (real as (...a: unknown[]) => unknown).call(this, kind, o)
    } as typeof real
  })
  await page.goto('/tools/quote-maker')
  await quote(page).fill('Plain but fine')
  await style(page, 'Silk').click()
  await page.waitForTimeout(400)
  const pixels = await look(page)
  expect(pixels[0]!).toBeGreaterThan(pixels[1]! + 20) // red, not blank
  await page.getByRole('button', { name: 'Video', exact: true }).click()
  await page.getByLabel('Seconds per page').fill('2')
  expect((await watch(page, await makeVideo(page), [0, 1])).length).toBeCloseTo(2, 0)
})
