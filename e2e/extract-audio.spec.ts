import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { makeTestVideo } from './helpers'

test.setTimeout(150_000)

/** A 4-second clip that is silent for its first 2 seconds, then plays a tone. */
async function makeClipWithSound(page: Page) {
  const { b64, type } = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const g = canvas.getContext('2d')!
    const audio = new AudioContext()
    await audio.resume()
    const out = audio.createMediaStreamDestination()
    const gain = audio.createGain()
    const osc = audio.createOscillator()
    osc.connect(gain).connect(out)
    gain.gain.value = 0
    osc.start()
    const stream = canvas.captureStream(30)
    stream.addTrack(out.stream.getAudioTracks()[0]!)
    const type = MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : 'video/webm'
    const rec = new MediaRecorder(stream, { mimeType: type })
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => chunks.push(e.data)
    const started = new Promise((r) => (rec.onstart = r))
    const timer = setInterval(() => {
      g.fillStyle = `hsl(${performance.now() / 10} 80% 50%)`
      g.fillRect(0, 0, 320, 180)
    }, 33)
    rec.start()
    await started
    gain.gain.setValueAtTime(0, audio.currentTime)
    gain.gain.setValueAtTime(0.5, audio.currentTime + 2)
    await new Promise((r) => setTimeout(r, 4000))
    rec.stop()
    await new Promise((r) => (rec.onstop = r))
    clearInterval(timer)
    const buf = new Uint8Array(await new Blob(chunks).arrayBuffer())
    let bin = ''
    buf.forEach((b) => (bin += String.fromCharCode(b)))
    return { b64: btoa(bin), type }
  })
  return {
    name: type === 'video/mp4' ? 'talk.mp4' : 'talk.webm',
    mimeType: type,
    buffer: Buffer.from(b64, 'base64'),
  }
}

/** Decodes audio in the browser: its length, and when the tone starts. */
const inspect = (page: Page, bytes: Buffer) =>
  page.evaluate(async (b64) => {
    const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const buf = await new AudioContext().decodeAudioData(data.buffer)
    return {
      length: buf.duration,
      toneAt: buf.getChannelData(0).findIndex((v) => Math.abs(v) > 0.1) / buf.sampleRate,
    }
  }, bytes.toString('base64'))

async function extract(page: Page) {
  await page.getByRole('button', { name: 'Extract audio', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('Ready', { timeout: 120_000 })
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  return { name: file.suggestedFilename(), ...(await inspect(page, await readFile((await file.path())!))) }
}

test('extracts whole or part of the sound, in each format', async ({ page }) => {
  await page.goto('/tools/extract-audio')
  await page.getByLabel(/Choose a file/).setInputFiles(await makeClipWithSound(page))
  await expect(page.getByLabel('End time')).toBeVisible()

  const whole = await extract(page)
  expect(whole.name).toMatch(/^talk-audio\.(m4a|ogg)$/)
  expect(whole.length).toBeGreaterThan(3.6)
  expect(whole.toneAt).toBeGreaterThan(1.7)
  await page.screenshot({ path: 'test-results/extract-audio.png' })

  // From 1.5 s: the tone should come about half a second in, whichever format is chosen.
  await page.getByLabel('Start time').fill('1.5')
  await page.getByLabel('End time').fill('3')
  for (const format of ['Original', 'MP3', 'WAV']) {
    await page.getByRole('button', { name: format, exact: true }).click()
    const part = await extract(page)
    expect(part.length).toBeGreaterThan(1.35)
    expect(part.length).toBeLessThan(1.65)
    expect(Math.abs(part.toneAt - (whole.toneAt - 1.5))).toBeLessThan(0.12)
  }

  // The saved result opens again from the home page.
  await page.goto('/')
  await page.getByRole('link', { name: /talk-audio\.wav/ }).click()
  await expect(page.getByLabel('Extracted audio')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeVisible()
})

test('says so when the video has no sound', async ({ page }) => {
  await page.goto('/tools/extract-audio')
  await page.getByLabel(/Choose a file/).setInputFiles(await makeTestVideo(page, 1))
  await page.getByRole('button', { name: 'Extract audio', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('No sound was found', { timeout: 120_000 })
})
