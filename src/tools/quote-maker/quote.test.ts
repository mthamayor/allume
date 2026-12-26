import { describe, expect, it } from 'vitest'
import { fileBase, filledPages, fitText, moveItem, newPage, restoreProject, wrap } from './quote'
import { TEMPLATES } from './templates'

/** Every letter is half as wide as the font size. */
const measure = (s: string) => s.length * 0.5
const fit = (text: string, o: Partial<Parameters<typeof fitText>[0]> = {}) =>
  fitText({ text, width: 800, height: 800, maxSize: 100, minSize: 20, lineHeight: 1.2, measure, ...o })

describe('wrap', () => {
  it('wraps on words and keeps the user’s line breaks', () => {
    expect(wrap('one two three', 4, measure)).toEqual(['one two', 'three'])
    expect(wrap('one\n\ntwo', 10, measure)).toEqual(['one', '', 'two'])
  })
  it('breaks words that are wider than the page, keeping accents attached', () => {
    expect(wrap('abcdefgh', 2, measure)).toEqual(['abcd', 'efgh'])
    const parts = wrap('ọ̀ọ̀ọ̀ọ̀', 2, measure)
    expect(parts.join('')).toBe('ọ̀ọ̀ọ̀ọ̀')
    for (const p of parts) expect(p).toMatch(/^\p{L}/u)
  })
})

describe('fitText', () => {
  it('uses the biggest size for short quotes and shrinks long ones to fit', () => {
    expect(fit('Stay curious').size).toBe(100)
    const long = fit('word '.repeat(120))
    expect(long.size).toBeLessThan(100)
    expect(long.fits).toBe(true)
    expect(long.lines.length * long.size * 1.2).toBeLessThanOrEqual(800)
  })
  it('shrinks rather than splitting a long word', () => {
    const { lines, size } = fit('incomprehensibilities')
    expect(lines).toEqual(['incomprehensibilities'])
    expect(size).toBeLessThan(80)
  })
  it('evens out line lengths instead of leaving a lone last word', () => {
    expect(fit('aaa bbb ccc ddd eee', { maxSize: 100, height: 240 }).lines).toEqual([
      'aaa bbb ccc',
      'ddd eee',
    ])
  })
  it('says when the text is too long', () => {
    expect(fit('word '.repeat(3000)).fits).toBe(false)
  })
})

describe('pages', () => {
  it('moves pages without going past the ends', () => {
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1])
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3])
  })
  it('leaves out blank pages', () => {
    const pages = [newPage(), { ...newPage(), text: 'Hi' }, { ...newPage(), text: '  ' }]
    expect(filledPages({ pages })).toEqual([pages[1]])
  })
  it('opens projects saved before newer settings existed', () => {
    const oldPage: Partial<ReturnType<typeof newPage>> = { ...newPage({ template: 'dusk' }), text: 'Hi' }
    delete oldPage.motion
    const first = restoreProject({ size: '1:1', pages: [oldPage] }, null)
    expect(first.pages[0]).toMatchObject({ template: 'dusk', text: 'Hi', motion: 'lines' })
    expect(first.video.seconds).toBe(5)
    const second = restoreProject(
      { size: '1:1', pages: [oldPage], video: { seconds: 3, moving: false } },
      null,
    )
    expect(second.pages[0]!.motion).toBe('none')
    expect(second.video).toMatchObject({ seconds: 3, startFull: false })
    expect(second.video).not.toHaveProperty('moving')
  })
  it('names files after the quote', () => {
    expect(fileBase('Be yourself; everyone else is taken')).toBe('be-yourself-everyone-else')
    expect(fileBase('…')).toBe('quote')
  })
})

describe('templates', () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }) as [number, number, number]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  it('keeps the words readable in every colour', () => {
    for (const t of TEMPLATES)
      for (const p of t.palettes)
        for (const bg of p.bg) {
          const [hi, lo] = [luminance(p.ink), luminance(bg)].sort((a, b) => b - a) as [number, number]
          expect((hi + 0.05) / (lo + 0.05), `${t.name} ${p.name}`).toBeGreaterThan(4.5)
        }
  })
})
