import { expect, test, type Page } from '@playwright/test'

// The first bytes of an MP4 file: enough for the hand-off, which only looks at the type and name.
const MP4 = Buffer.from([0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50])

/** Simulates pressing ⌘V / Ctrl+V on the page with a file or text on the clipboard. */
async function paste(
  page: Page,
  content: { text: string } | { file: { name: string; type: string; b64: string } },
) {
  await page.evaluate((c) => {
    const dt = new DataTransfer()
    if ('text' in c) dt.setData('text/plain', c.text)
    else
      dt.items.add(
        new File([Uint8Array.from(atob(c.file.b64), (ch) => ch.charCodeAt(0))], c.file.name, c.file),
      )
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }))
  }, content)
}

test('pasting a video file offers the video tools', async ({ page }) => {
  await page.goto('/')
  await paste(page, { file: { name: 'clip.mp4', type: 'video/mp4', b64: MP4.toString('base64') } })
  const dialog = page.getByRole('dialog', { name: 'Open clip.mp4 with…' })
  for (const name of ['MP4 → GIF', 'Trim video', 'Compress video']) {
    await expect(dialog.getByRole('button', { name })).toBeVisible()
  }
  await dialog.getByRole('button', { name: 'Trim video' }).click()
  await expect(page).toHaveURL(/\/tools\/trim-video$/)
})

test('pasting an X link explains what to do instead', async ({ page }) => {
  await page.goto('/')
  await paste(page, { text: 'https://x.com/someone/status/1234567890' })
  await expect(page.getByRole('status')).toContainText('X doesn’t let other sites download its videos')
  await page.screenshot({ path: 'test-results/paste-x.png' })
})

test('a link straight to a video can be saved or turned into a GIF', async ({ page }) => {
  await page.route('https://media.example.test/clips/cat.mp4', (route) =>
    route.fulfill({ contentType: 'video/mp4', headers: { 'access-control-allow-origin': '*' }, body: MP4 }),
  )
  await page.goto('/')
  await paste(page, { text: 'https://media.example.test/clips/cat.mp4' })
  const dialog = page.getByRole('dialog', { name: 'What should we do with cat.mp4?' })
  await expect(dialog).toBeVisible()
  await page.screenshot({ path: 'test-results/paste-link.png' })

  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Save to device' }).click()
  expect((await download).suggestedFilename()).toBe('cat.mp4')

  await paste(page, { text: 'https://media.example.test/clips/cat.mp4' })
  await dialog.getByRole('button', { name: 'MP4 → GIF' }).click()
  await expect(page).toHaveURL(/\/tools\/mp4-to-gif$/)
})

test('a site that blocks downloads gets a clear message', async ({ page }) => {
  // Playwright's fake responses skip the browser's cross-site check, so simulate the refusal directly:
  // to the page, a blocked cross-site download and a failed connection look the same.
  await page.route('https://locked.example.test/v.mp4', (route) => route.abort('accessdenied'))
  await page.goto('/')
  await paste(page, { text: 'https://locked.example.test/v.mp4' })
  await expect(page.getByRole('status')).toContainText('doesn’t let other websites download its files')
})

test('text pasted into the search box is not treated as a link', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Every tool.')
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByPlaceholder('What do you need to do?').focus()
  await page.evaluate(() => {
    const dt = new DataTransfer()
    dt.setData('text/plain', 'https://x.com/a/status/1')
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }))
  })
  await page.waitForTimeout(300)
  // (The palette is a modal, so the page behind it is hidden from role queries.)
  await expect(page.locator('p[role="status"]')).toBeEmpty()
  await expect(page).toHaveURL(/\/$/)
})

test.describe('sharing to Allume from another app', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await page.reload() // let the service worker take control of the page
  })

  /** What Android does when someone picks Allume in the Share menu. */
  const share = (page: Page, form: { file?: boolean; text?: string }) =>
    page.evaluate(
      async ({ file, text, b64 }) => {
        const fd = new FormData()
        if (file)
          fd.append(
            'media',
            new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'shared.mp4', {
              type: 'video/mp4',
            }),
          )
        if (text) fd.append('text', text)
        const res = await fetch('/share-target', { method: 'POST', body: fd })
        return new URL(res.url).pathname + new URL(res.url).search
      },
      { ...form, b64: MP4.toString('base64') },
    )

  test('a shared video can go to any video tool', async ({ page }) => {
    expect(await share(page, { file: true })).toBe('/?shared=1')
    await page.goto('/?shared=1')
    await page.getByRole('dialog').getByRole('button', { name: 'MP4 → GIF' }).click()
    await expect(page).toHaveURL(/\/tools\/mp4-to-gif$/)
  })

  test('a shared X link explains what to do instead', async ({ page }) => {
    await share(page, { text: 'Look at this https://x.com/someone/status/1' })
    await page.goto('/?shared=1')
    await expect(page.getByRole('status')).toContainText('X doesn’t let other sites')
    await expect(page).toHaveURL(/\/$/)
  })
})
