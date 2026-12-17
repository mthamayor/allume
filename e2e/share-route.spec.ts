import { expect, test } from '@playwright/test'

// A short drive near Lekki, Lagos: east along one road, then north.
const START = { latitude: 6.4281, longitude: 3.4219 }
const path = Array.from({ length: 16 }, (_, i) =>
  i < 8
    ? { latitude: START.latitude, longitude: START.longitude + i * 0.0004 }
    : { latitude: START.latitude + (i - 7) * 0.0004, longitude: START.longitude + 7 * 0.0004 },
)

test('record a route, share the link, and follow it on another phone', async ({ browser }) => {
  const recorder = await browser.newContext({
    permissions: ['geolocation'],
    geolocation: { ...START, accuracy: 5 },
  })
  const page = await recorder.newPage()
  await page.goto('/tools/share-route')
  await expect(page.locator('.maplibregl-canvas')).toBeVisible()

  await page.getByLabel('Starting point (a place people know)').fill('Shoprite, Lekki roundabout')
  await page.getByRole('button', { name: 'Start recording' }).click()
  for (const [i, spot] of path.entries()) {
    await recorder.setGeolocation({ ...spot, accuracy: 5 })
    await page.waitForTimeout(700)
    if (i === 7) {
      await page.getByLabel('Note at this spot').fill('Turn left at the blue gate')
      await page.getByRole('button', { name: 'Add', exact: true }).click()
    }
  }
  await expect(page.getByText('Turn left at the blue gate')).toBeVisible()
  await page.screenshot({ path: 'test-results/route-recording.png' })
  await page.getByRole('button', { name: 'Finish' }).click()

  await page.getByLabel('To', { exact: true }).fill('Ada’s house')
  await expect(page.getByText(/^6\d\d m · 1 note$/)).toBeVisible()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'test-results/route-review.png' })
  const whatsapp = await page.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')
  const link = /https?:\/\/\S+#r=[\w-]+/.exec(decodeURIComponent(whatsapp!))![0]

  // Someone else opens the link, standing a little way along the route.
  const follower = await browser.newContext({
    permissions: ['geolocation'],
    geolocation: { ...path[4]!, accuracy: 5 },
  })
  const other = await follower.newPage()
  await other.goto(link)
  await expect(other.getByText('Route shared with you')).toBeVisible()
  await expect(other.getByText('Shoprite, Lekki roundabout → Ada’s house')).toBeVisible()
  await other.getByRole('button', { name: 'Follow this route' }).click()
  await expect(other.getByText(/to go$/)).toBeVisible()
  await expect(other.getByText(/Turn left at the blue gate/).first()).toBeVisible()
  await other.waitForTimeout(1500)
  await other.screenshot({ path: 'test-results/route-following.png' })
  await other.setViewportSize({ width: 390, height: 844 })
  await other.waitForTimeout(800)
  await other.screenshot({ path: 'test-results/route-following-phone.png' })

  // Wander off the road.
  await follower.setGeolocation({
    latitude: START.latitude - 0.002,
    longitude: path[4]!.longitude,
    accuracy: 5,
  })
  await expect(other.getByText(/^Off the route by/)).toBeVisible()

  // And arrive.
  await follower.setGeolocation({ ...path.at(-1)!, accuracy: 5 })
  await expect(other.getByText('You’ve arrived')).toBeVisible()

  await recorder.close()
  await follower.close()
})
