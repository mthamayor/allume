import type { Page } from '@playwright/test'

/** Records a short coloured test clip in the browser itself, so the tests need no video files. */
export async function makeTestVideo(
  page: Page,
  seconds = 3,
): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const { b64, type } = await page.evaluate(async (seconds) => {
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
        if (t < seconds) requestAnimationFrame(draw)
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
  }, seconds)
  return {
    name: type === 'video/mp4' ? 'test.mp4' : 'test.webm',
    mimeType: type,
    buffer: Buffer.from(b64, 'base64'),
  }
}
