import { describe, expect, it } from 'vitest'
import { classifyLink, fetchLinkedFile, LinkError, linkProblem } from './incoming'

describe('classifyLink', () => {
  it('spots X / Twitter links, including in shared text', () => {
    for (const t of [
      'https://x.com/someone/status/1234567890',
      'Look at this https://twitter.com/a/status/1/video/1 lol',
      'https://mobile.twitter.com/a/status/1',
      'https://t.co/AbCdEf',
      'https://fxtwitter.com/a/status/1',
    ]) {
      const link = classifyLink(t)
      expect(link?.kind, t).toBe('social')
      expect(link?.kind === 'social' && link.service).toBe('X')
    }
  })

  it('names other social sites', () => {
    expect(classifyLink('https://www.instagram.com/reel/abc/')).toMatchObject({ service: 'Instagram' })
    expect(classifyLink('https://youtu.be/abc')).toMatchObject({ service: 'YouTube' })
  })

  it('treats links to files as media', () => {
    expect(classifyLink('https://cdn.example.com/clips/cat.mp4?sig=1')?.kind).toBe('media')
    expect(classifyLink('https://example.com/a.GIF')?.kind).toBe('media')
  })

  it('treats other links as pages, and ignores text without links', () => {
    expect(classifyLink('https://example.com/watch')?.kind).toBe('page')
    expect(classifyLink('just some words')).toBeNull()
  })

  it('drops trailing punctuation', () => {
    expect(classifyLink('(see https://example.com/a.mp4).')?.url.href).toBe('https://example.com/a.mp4')
  })

  it('is not fooled by look-alike hosts', () => {
    expect(classifyLink('https://notx.com/a.mp4')?.kind).toBe('media')
    expect(classifyLink('https://x.com.evil.example/a')?.kind).toBe('page')
  })
})

const fakeFetch =
  (body: BodyInit | null, headers: Record<string, string>, status = 200): typeof fetch =>
  async () =>
    new Response(body, { status, headers })

describe('fetchLinkedFile', () => {
  const url = new URL('https://cdn.example.com/clips/my%20cat.mp4')

  it('downloads a video into a named file', async () => {
    const file = await fetchLinkedFile(
      url,
      fakeFetch(new Uint8Array([1, 2, 3]), { 'content-type': 'video/mp4' }),
    )
    expect(file.name).toBe('my cat.mp4')
    expect(file.type).toBe('video/mp4')
    expect(file.size).toBe(3)
  })

  it('guesses the type from the name when the server is vague', async () => {
    const gif = new URL('https://example.com/a.gif')
    const file = await fetchLinkedFile(gif, fakeFetch('x', { 'content-type': 'application/octet-stream' }))
    expect(file.type).toBe('image/gif')
  })

  const reason = (p: Promise<unknown>) =>
    p.then(
      () => 'ok',
      (e: LinkError) => e.reason,
    )

  it('explains failures', async () => {
    const blocked: typeof fetch = () => Promise.reject(new TypeError('Failed to fetch'))
    expect(await reason(fetchLinkedFile(url, blocked))).toBe('blocked')
    expect(await reason(fetchLinkedFile(url, fakeFetch('<html>', { 'content-type': 'text/html' })))).toBe(
      'not-media',
    )
    expect(await reason(fetchLinkedFile(url, fakeFetch(null, {}, 404)))).toBe('failed')
    expect(
      await reason(
        fetchLinkedFile(url, fakeFetch('x', { 'content-type': 'video/mp4', 'content-length': '9e9' })),
      ),
    ).toBe('too-big')
  })
})

describe('linkProblem', () => {
  it('tells X users what to do instead', () => {
    expect(linkProblem(classifyLink('https://x.com/a/status/1')!)).toMatch(/^X doesn’t let other sites/)
  })
})
