import { PDFDocument, StandardFonts } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { chunkPages, mergePdfs, pageCount, parsePageList, PdfError, splitPdf } from './pdf'

/** A test PDF whose pages are labelled with their source and number, and sized so they can be told apart. */
async function makePdf(label: string, pages: number) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage([300 + i, 400])
    page.drawText(`${label} ${i}`, { x: 40, y: 200, size: 24, font })
  }
  return doc.save()
}
const widths = async (bytes: Uint8Array) =>
  (await PDFDocument.load(bytes)).getPages().map((p) => Math.round(p.getWidth()))

describe('mergePdfs', () => {
  it('joins files in order', async () => {
    const merged = await mergePdfs([
      { bytes: await makePdf('A', 2), name: 'a.pdf' },
      { bytes: await makePdf('B', 3), name: 'b.pdf' },
    ])
    expect(await pageCount(merged)).toBe(5)
    expect(await widths(merged)).toEqual([301, 302, 301, 302, 303])
  })

  it('explains unreadable files', async () => {
    await expect(
      mergePdfs([{ bytes: new TextEncoder().encode('not a pdf'), name: 'notes.pdf' }]),
    ).rejects.toThrow(PdfError)
    await expect(pageCount(new TextEncoder().encode('nope'), 'x.pdf')).rejects.toThrow(/couldn’t be read/)
  })
})

describe('splitPdf', () => {
  it('makes one PDF per group', async () => {
    const parts = await splitPdf(await makePdf('A', 5), [[1, 2], [5], [3]])
    expect(parts).toHaveLength(3)
    expect(await widths(parts[0]!)).toEqual([301, 302])
    expect(await widths(parts[1]!)).toEqual([305])
    expect(await widths(parts[2]!)).toEqual([303])
  })
})

describe('parsePageList', () => {
  it('reads pages and ranges', () => {
    expect(parsePageList('1-3, 5', 10)).toEqual({ pages: [1, 2, 3, 5] })
    expect(parsePageList('8-', 10)).toEqual({ pages: [8, 9, 10] })
    expect(parsePageList('-2 7', 10)).toEqual({ pages: [1, 2, 7] })
    expect(parsePageList('3–1', 10)).toEqual({ pages: [3, 2, 1] })
    expect(parsePageList('2, 2, 1-2', 10)).toEqual({ pages: [2, 1] })
  })
  it('explains mistakes', () => {
    expect(parsePageList('', 10)).toMatchObject({ error: expect.stringMatching(/Type the pages/) })
    expect(parsePageList('12', 10)).toMatchObject({ error: expect.stringMatching(/has 10 pages/) })
    expect(parsePageList('a-b', 10)).toMatchObject({ error: expect.stringMatching(/isn’t a page/) })
  })
})

describe('chunkPages', () => {
  it('splits into groups of a size', () => {
    expect(chunkPages(7, 3)).toEqual([[1, 2, 3], [4, 5, 6], [7]])
    expect(chunkPages(2, 1)).toEqual([[1], [2]])
  })
})
