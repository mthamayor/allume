/** PDF work with pdf-lib (MIT), all on the device. */
import { PDFDocument } from 'pdf-lib'

/** pdf-lib returns plain (non-shared) buffers; saying so lets the bytes go straight into a File or Blob. */
type Bytes = Uint8Array<ArrayBuffer>

export class PdfError extends Error {}

/** Opens a PDF, with plain-language errors for the usual problems. */
export async function openPdf(bytes: ArrayBuffer | Uint8Array, name = 'This file'): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false })
  } catch (e) {
    const msg = e instanceof Error ? e.message : ''
    if (/encrypt/i.test(msg)) {
      throw new PdfError(`${name} is password-protected. Remove the password first, then try again.`)
    }
    throw new PdfError(`${name} couldn’t be read as a PDF. It may be damaged.`)
  }
}

export async function pageCount(bytes: ArrayBuffer | Uint8Array, name?: string) {
  return (await openPdf(bytes, name)).getPageCount()
}

/** Joins PDFs in order into one. */
export async function mergePdfs(files: { bytes: ArrayBuffer | Uint8Array; name: string }[]): Promise<Bytes> {
  const out = await PDFDocument.create()
  for (const f of files) {
    const src = await openPdf(f.bytes, f.name)
    const pages = await out.copyPages(src, src.getPageIndices())
    pages.forEach((p) => out.addPage(p))
  }
  return (await out.save()) as Bytes
}

/** Makes one new PDF per group of (1-based) page numbers. */
export async function splitPdf(bytes: ArrayBuffer | Uint8Array, groups: number[][]): Promise<Bytes[]> {
  const src = await openPdf(bytes)
  const results: Bytes[] = []
  for (const group of groups) {
    const out = await PDFDocument.create()
    const pages = await out.copyPages(
      src,
      group.map((n) => n - 1),
    )
    pages.forEach((p) => out.addPage(p))
    results.push((await out.save()) as Bytes)
  }
  return results
}

/**
 * Reads page lists like "1-3, 5, 8-" (8 to the end) or "-2" (1 to 2). Keeps the order typed, drops repeats.
 */
export function parsePageList(text: string, total: number): { pages: number[] } | { error: string } {
  const parts = text
    .split(/[,;\s]+/)
    .map((p) => p.trim())
    .filter(Boolean)
  if (!parts.length) return { error: 'Type the pages you want, like 1-3, 5' }
  const pages: number[] = []
  for (const part of parts) {
    const m = /^(\d*)\s*[-–]\s*(\d*)$/.exec(part)
    let from: number
    let to: number
    if (m && (m[1] || m[2])) {
      from = m[1] ? Number(m[1]) : 1
      to = m[2] ? Number(m[2]) : total
    } else if (/^\d+$/.test(part)) {
      from = to = Number(part)
    } else {
      return { error: `“${part}” isn’t a page or a range like 2-5.` }
    }
    if (from < 1 || to < 1 || from > total || to > total) {
      return { error: `This PDF has ${total} page${total === 1 ? '' : 's'}: “${part}” is outside that.` }
    }
    const step = from <= to ? 1 : -1
    for (let n = from; n !== to + step; n += step) if (!pages.includes(n)) pages.push(n)
  }
  return { pages }
}

/** [[1,2,3],[4,5,6],[7]] for 7 pages in chunks of 3. */
export function chunkPages(total: number, size: number): number[][] {
  const groups: number[][] = []
  for (let start = 1; start <= total; start += size) {
    groups.push(Array.from({ length: Math.min(size, total - start + 1) }, (_, i) => start + i))
  }
  return groups
}

/** "3 pages" / "1 page" */
export const pagesLabel = (n: number) => `${n} page${n === 1 ? '' : 's'}`
