/**
 * Fonts for quotes (all SIL Open Font License). Each one downloads from our own site only when it's first used,
 * then stays available offline: see the "quote-fonts" cache in vite.config.ts.
 */
export type FontId = 'grotesk' | 'playfair' | 'lora' | 'caveat' | 'anton' | 'inter'

export interface QuoteFont {
  name: string
  family: string
  weight: number
  lineHeight: number
  /** Letters drawn this much bigger or smaller, so the fonts look alike in size. */
  scale: number
  load: () => Promise<unknown>
}

export const FONTS: Record<FontId, QuoteFont> = {
  grotesk: {
    name: 'Modern',
    family: 'Space Grotesk Variable',
    weight: 600,
    lineHeight: 1.22,
    scale: 1,
    load: () => import('@fontsource-variable/space-grotesk/index.css'),
  },
  playfair: {
    name: 'Elegant',
    family: 'Playfair Display Variable',
    weight: 600,
    lineHeight: 1.26,
    scale: 1.02,
    load: () => import('@fontsource-variable/playfair-display/index.css'),
  },
  lora: {
    name: 'Bookish',
    family: 'Lora Variable',
    weight: 500,
    lineHeight: 1.34,
    scale: 0.96,
    load: () => import('@fontsource-variable/lora/index.css'),
  },
  caveat: {
    name: 'Script',
    family: 'Caveat Variable',
    weight: 700,
    lineHeight: 1.08,
    scale: 1.3,
    load: () => import('@fontsource-variable/caveat/index.css'),
  },
  anton: {
    name: 'Poster',
    family: 'Anton',
    weight: 400,
    lineHeight: 1.34,
    scale: 1.15,
    load: () => import('@fontsource/anton/index.css'),
  },
  inter: {
    name: 'Clean',
    family: 'Inter Tight Variable',
    weight: 800,
    lineHeight: 1.16,
    scale: 1,
    load: () => Promise.resolve(), // already part of the app
  },
}

export const fontCss = (id: FontId, size: number) =>
  `${FONTS[id].weight} ${size}px "${FONTS[id].family}", system-ui, sans-serif`

/** Makes sure the letters in `text` can be drawn. If a font can't download (offline), a system font stands in. */
export async function loadFont(id: FontId, text: string) {
  try {
    await FONTS[id].load()
    await document.fonts.load(fontCss(id, 40), text || 'Aa')
  } catch {
    // Drawing still works with the fallback font.
  }
}
