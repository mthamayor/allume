import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

/** A 6-second WAV: silent for 2 seconds, then a steady tone. */
function makeSong() {
  const rate = 24_000
  const n = rate * 6
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0)
  b.writeUInt32LE(36 + n * 2, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * 2, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(n * 2, 40)
  for (let i = rate * 2; i < n; i++)
    b.writeInt16LE(Math.round(Math.sin((i / rate) * 440 * 2 * Math.PI) * 16_000), 44 + i * 2)
  return { name: 'my-song.wav', mimeType: 'audio/wav', buffer: b }
}

/** Two pages in flat, easily told apart colours: yellow, then blue. Two seconds each. */
async function twoPages(page: Page) {
  await page.goto('/tools/quote-maker')
  const quote = page.getByLabel('Quote', { exact: true })
  await quote.fill('Begin anyway')
  await page.getByRole('group', { name: 'Style' }).getByRole('button', { name: 'Poster' }).click()
  await page.getByRole('button', { name: '+ Add page' }).click()
  await quote.fill('Keep going')
  await page.getByRole('button', { name: 'Cobalt' }).click()
  await page.getByRole('button', { name: 'Video', exact: true }).click()
  await page.getByLabel('Seconds per page').fill('2')
}

async function make(page: Page) {
  await page.getByRole('button', { name: /^Make video/ }).click()
  await expect(page.getByRole('status')).toContainText('Ready', { timeout: 60_000 })
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download video' }).click()
  const file = await waiting
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) }
}

/** The video's size and length, the colour near its left edge at some moments, and its loudness each half second. */
const inspect = (page: Page, bytes: Buffer, times: number[], sound: boolean) =>
  page.evaluate(
    async ({ b64, times, sound }) => {
      const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
      const v = document.createElement('video')
      v.muted = true
      v.src = URL.createObjectURL(new Blob([data], { type: 'video/mp4' }))
      await new Promise((r, j) => ((v.onloadeddata = r), (v.onerror = j)))
      const c = document.createElement('canvas')
      c.width = v.videoWidth
      c.height = v.videoHeight
      const g = c.getContext('2d')!
      const colours: number[][] = []
      for (const t of times) {
        v.currentTime = t
        await new Promise((r) => (v.onseeked = r))
        g.drawImage(v, 0, 0)
        colours.push([...g.getImageData(30, 700, 1, 1).data].slice(0, 3))
      }
      const loud: number[] = []
      if (sound) {
        const a = await new AudioContext().decodeAudioData(data.buffer)
        const s = a.getChannelData(0)
        const half = a.sampleRate / 2
        for (let i = 0; i + half <= s.length; i += half)
          loud.push(Math.sqrt(s.slice(i, i + half).reduce((n, x) => n + x * x, 0) / half))
      }
      return { size: [v.videoWidth, v.videoHeight], length: v.duration, colours, loud }
    },
    { b64: bytes.toString('base64'), times, sound },
  )

const isYellow = ([r, g, b]: number[]) => r! > 200 && g! > 140 && b! < 110
const isBlue = ([r, , b]: number[]) => r! < 90 && b! > 160

test('makes an MP4 that changes page on time, with the person’s music', async ({ page }) => {
  await twoPages(page)
  await page.getByLabel('Add music').setInputFiles(makeSong())
  await expect(page.getByText('my-song.wav')).toBeVisible()
  // Begin the music at 2 s, where the tone starts.
  await page.getByLabel('Your music', { exact: true }).evaluate(async (a: HTMLAudioElement) => {
    if (a.readyState < 1) await new Promise((r) => (a.onloadedmetadata = r))
    a.currentTime = 2
    await new Promise((r) => (a.onseeked = r))
  })
  await page.getByRole('button', { name: 'Start from here' }).click()
  await expect(page.getByText('Starts at 0:02')).toBeVisible()

  const { name, bytes } = await make(page)
  expect(name).toBe('begin-anyway.mp4')
  const v = await inspect(page, bytes, [0, 1.9, 2.3, 2.9, 3.9], true)
  expect(v.size).toEqual([1080, 1350])
  expect(v.length).toBeGreaterThan(3.9)
  expect(v.length).toBeLessThan(4.15)
  expect(isYellow(v.colours[0]!)).toBe(true)
  expect(isYellow(v.colours[1]!)).toBe(true)
  expect(isYellow(v.colours[2]!) || isBlue(v.colours[2]!)).toBe(false) // halfway through the fade
  expect(isBlue(v.colours[3]!)).toBe(true)
  expect(isBlue(v.colours[4]!)).toBe(true)
  // The tone is there from the start, and has faded away by the end.
  expect(v.loud[0]!).toBeGreaterThan(0.15)
  expect(v.loud[3]!).toBeGreaterThan(0.15)
  expect(v.loud[7]!).toBeLessThan(v.loud[3]! / 2)
  await page.getByLabel('Your video').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'screenshots/quote-video.png' })

  // A change makes that video out of date.
  await page.getByRole('button', { name: 'Slide' }).click()
  await expect(page.getByRole('button', { name: 'Make video (0:04)' })).toBeVisible()

  // The song and settings are saved with the quotes.
  await expect(page).toHaveURL(/\?history=/)
  await page.waitForTimeout(1200)
  await page.reload()
  await expect(page.getByText('my-song.wav')).toBeVisible()
  await expect(page.getByText('Starts at 0:02')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Slide' })).toHaveAttribute('aria-pressed', 'true')
  const slid = await inspect(page, (await make(page)).bytes, [1, 3.5], true)
  expect(isYellow(slid.colours[0]!)).toBe(true)
  expect(isBlue(slid.colours[1]!)).toBe(true)
  expect(slid.loud[1]!).toBeGreaterThan(0.15)
})

test('adds music in browsers without their own AAC encoder', async ({ page }) => {
  await page.addInitScript(() => {
    const real = AudioEncoder.isConfigSupported.bind(AudioEncoder)
    AudioEncoder.isConfigSupported = async (c) =>
      c.codec.startsWith('mp4a') ? { supported: false, config: c } : real(c)
  })
  const fallback = page.waitForRequest(/mediabunny-aac-encoder/)
  await twoPages(page)
  await page.getByLabel('Add music').setInputFiles(makeSong())
  await expect(page.getByText('my-song.wav')).toBeVisible()
  const { bytes } = await make(page)
  await fallback
  // The song starts from its beginning here: 2 silent seconds, then the tone.
  const v = await inspect(page, bytes, [1], true)
  expect(v.loud[1]!).toBeLessThan(0.02)
  expect(v.loud[5]!).toBeGreaterThan(0.1)
})

test('works without music, can be cancelled, and explains its limits', async ({ page }) => {
  await twoPages(page)
  await page.getByRole('button', { name: 'Cut' }).click()
  const v = await inspect(page, (await make(page)).bytes, [1.9, 2.1], false)
  expect(isYellow(v.colours[0]!)).toBe(true)
  expect(isBlue(v.colours[1]!)).toBe(true)

  await page.getByLabel('Seconds per page').fill('15')
  await page.getByRole('button', { name: 'Make video (0:30)' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: 'Make video (0:30)' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)

  await page
    .getByLabel('Add music')
    .setInputFiles({ name: 'bad.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('nope') })
  await expect(page.getByRole('alert')).toContainText('couldn’t be opened')

  for (let i = 0; i < 11; i++) await page.getByRole('button', { name: 'Duplicate' }).click()
  await expect(page.getByText('Videos can be up to 3:00.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Make video/ })).toBeDisabled()
})

test('music dropped on the home page opens here, ready for a video', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').first().setInputFiles(makeSong())
  await expect(page).toHaveURL(/quote-maker/)
  await expect(page.getByText('my-song.wav')).toBeVisible()
})
