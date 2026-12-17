// Loaded into the service worker (see importScripts in vite.config.ts).
// When Allume is installed on Android, it appears in the system "Share" menu. Shared files and links
// arrive here as a form POST; we keep them in a cache for the page to collect, then open the home page.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'POST' || url.pathname !== '/share-target') return
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData()
        await caches.delete('allume-share')
        const cache = await caches.open('allume-share')
        const file = form.getAll('media').find((f) => f instanceof File && f.size > 0)
        if (file) {
          await cache.put(
            '/shared/file',
            new Response(file, {
              headers: {
                'content-type': file.type || 'application/octet-stream',
                'x-file-name': encodeURIComponent(file.name),
              },
            }),
          )
        }
        const text = ['title', 'text', 'url']
          .map((k) => form.get(k))
          .filter((v) => typeof v === 'string' && v)
          .join(' ')
        if (text) await cache.put('/shared/text', new Response(text))
      } catch {
        // Fall through: the home page simply opens with nothing shared.
      }
      return Response.redirect('/?shared=1', 303)
    })(),
  )
})
