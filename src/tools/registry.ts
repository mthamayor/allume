import type { ComponentType } from 'react'

export type CategoryId = 'video' | 'maps' | 'image' | 'pdf' | 'text' | 'units'

export interface Category {
  id: CategoryId
  name: string
  /** Big playful headline used on the home grid. */
  tagline: string
  /** Tailwind colour token name, see styles.css. */
  color: CategoryId
  /** Whether text on the category colour should be dark (true) or white (false). */
  darkText: boolean
}

export interface Tool {
  id: string
  name: string
  category: CategoryId
  description: string
  /** Extra words people might type into search. */
  keywords: string[]
  /** File types the tool can open: MIME patterns ("video/*") or extensions (".kml"). Enables hand-offs. */
  accepts?: string[]
  /** Loads the tool's page on demand, so each tool's code is only downloaded when opened. */
  load?: () => Promise<{ default: ComponentType }>
  /**
   * The tool draws its own top bar on phones (with <ToolMenu />), instead of the shared compact one:
   * e.g. Land measure shows its live measurements there.
   */
  ownCompactHeader?: boolean
}

export const categories: Category[] = [
  { id: 'video', name: 'Video', tagline: 'Motion, made small.', color: 'video', darkText: false },
  { id: 'maps', name: 'Maps & measure', tagline: 'Know your ground.', color: 'maps', darkText: true },
  { id: 'image', name: 'Image', tagline: 'Pixels, sorted.', color: 'image', darkText: true },
  { id: 'pdf', name: 'PDF & docs', tagline: 'Paperwork, done.', color: 'pdf', darkText: false },
  { id: 'text', name: 'Text & code', tagline: 'Strings attached.', color: 'text', darkText: true },
  { id: 'units', name: 'Units & calc', tagline: 'Do the maths.', color: 'units', darkText: false },
]

export const tools: Tool[] = [
  {
    id: 'mp4-to-gif',
    name: 'MP4 → GIF',
    category: 'video',
    description: 'Turn a video clip into a looping GIF.',
    keywords: ['gif', 'video', 'mp4', 'mov', 'webm', 'convert', 'animation', 'meme'],
    accepts: ['video/*', '.mp4', '.mov', '.webm', '.mkv', '.m4v'],
    load: () => import('./mp4-to-gif/Mp4ToGif'),
  },
  {
    id: 'land-measure',
    name: 'Land measure',
    category: 'maps',
    description: 'Draw on a map to get the area and perimeter of a plot.',
    keywords: ['area', 'land', 'plot', 'acre', 'hectare', 'map', 'distance', 'survey', 'measure', 'kml'],
    accepts: ['.kml', '.geojson', '.json', 'application/geo+json', 'application/vnd.google-earth.kml+xml'],
    load: () => import('./land-measure/LandMeasure'),
    ownCompactHeader: true,
  },
  {
    id: 'share-route',
    name: 'Share a route',
    category: 'maps',
    description: 'Record the way you really go, and send it as a link others can follow.',
    keywords: [
      'route',
      'directions',
      'path',
      'trail',
      'record',
      'follow',
      'gps',
      'road',
      'navigate',
      'way',
      'gpx',
      'location',
    ],
    accepts: ['.gpx', 'application/gpx+xml'],
    load: () => import('./share-route/ShareRoute'),
  },
  {
    id: 'trim-video',
    name: 'Trim video',
    category: 'video',
    description: 'Cut a clip to length.',
    keywords: ['cut', 'clip', 'shorten', 'mp4', 'mov'],
    accepts: ['video/*', '.mp4', '.mov', '.webm', '.mkv', '.m4v'],
    load: () => import('./trim-video/TrimVideo'),
  },
  {
    id: 'compress-video',
    name: 'Compress video',
    category: 'video',
    description: 'Make a video file smaller.',
    keywords: ['shrink', 'size', 'smaller', 'whatsapp', 'email', 'mp4', 'mov'],
    accepts: ['video/*', '.mp4', '.mov', '.webm', '.mkv', '.m4v'],
    load: () => import('./compress-video/CompressVideo'),
  },
  {
    id: 'crop-video',
    name: 'Crop video',
    category: 'video',
    description: 'Cut off the edges, or reshape for Stories.',
    keywords: [
      'crop',
      'edges',
      'frame',
      'square',
      'vertical',
      'portrait',
      'reels',
      'tiktok',
      'aspect',
      'black bars',
    ],
    accepts: ['video/*', '.mp4', '.mov', '.webm', '.mkv', '.m4v'],
    load: () => import('./crop-video/CropVideo'),
  },
  {
    id: 'extract-audio',
    name: 'Extract audio',
    category: 'video',
    description: 'Save the sound from a video as an audio file.',
    keywords: ['mp3', 'm4a', 'wav', 'sound', 'music', 'song', 'voice', 'rip', 'mp4', 'mov', 'convert'],
    accepts: ['video/*', '.mp4', '.mov', '.webm', '.mkv', '.m4v'],
    load: () => import('./extract-audio/ExtractAudio'),
  },
  {
    id: 'image-resize',
    name: 'Resize image',
    category: 'image',
    description: 'Make an image smaller, or change its format.',
    keywords: ['scale', 'shrink', 'compress', 'png', 'jpg', 'jpeg', 'webp', 'photo', 'picture'],
    // Not GIFs: drawing an animated GIF on a canvas keeps only its first frame.
    accepts: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/bmp',
      'image/avif',
      '.jpg',
      '.jpeg',
      '.png',
      '.webp',
    ],
    load: () => import('./image-resize/ImageResize'),
  },
  {
    id: 'quote-maker',
    name: 'Quote maker',
    category: 'image',
    description: 'Turn quotes into beautiful pictures, or a video with your music.',
    accepts: ['audio/*', '.mp3', '.m4a', '.wav', '.ogg', '.flac'],
    keywords: [
      'quotes',
      'text',
      'poster',
      'status',
      'story',
      'instagram',
      'whatsapp',
      'carousel',
      'design',
      'video',
      'reel',
      'slideshow',
      'music',
    ],
    load: () => import('./quote-maker/QuoteMaker'),
  },
  {
    id: 'heic-to-jpg',
    name: 'HEIC → JPG',
    category: 'image',
    description: 'Convert iPhone photos to JPG.',
    keywords: ['iphone', 'photo', 'convert', 'heif', 'png', 'apple'],
    accepts: ['image/heic', 'image/heif', '.heic', '.heif'],
    load: () => import('./heic-to-jpg/HeicToJpg'),
  },
  {
    id: 'pdf-merge',
    name: 'Merge PDF',
    category: 'pdf',
    description: 'Combine PDFs into one file.',
    keywords: ['combine', 'join', 'documents'],
    accepts: ['application/pdf', '.pdf'],
    load: () => import('./pdf-merge/PdfMerge'),
  },
  {
    id: 'pdf-split',
    name: 'Split PDF',
    category: 'pdf',
    description: 'Pull pages out of a PDF.',
    keywords: ['extract', 'pages', 'separate', 'documents'],
    accepts: ['application/pdf', '.pdf'],
    load: () => import('./pdf-split/PdfSplit'),
  },
  {
    id: 'json-format',
    name: 'JSON formatter',
    category: 'text',
    description: 'Pretty-print, minify and check JSON.',
    keywords: ['format', 'validate', 'code', 'minify', 'pretty', 'beautify', 'lint'],
    accepts: ['application/json', '.json'],
    load: () => import('./json-format/JsonFormat'),
  },
  {
    id: 'qr-code',
    name: 'QR code',
    category: 'text',
    description: 'Make a QR code from a link, text or Wi‑Fi details.',
    keywords: ['qr', 'link', 'url', 'wifi', 'barcode'],
    load: () => import('./qr-code/QrCode'),
  },
  {
    id: 'unit-convert',
    name: 'Unit converter',
    category: 'units',
    description: 'Length, area, weight, temperature and more.',
    keywords: [
      'convert',
      'metric',
      'imperial',
      'length',
      'weight',
      'temperature',
      'feet',
      'kg',
      'miles',
      'celsius',
    ],
    load: () => import('./unit-convert/UnitConvert'),
  },
  {
    id: 'currency',
    name: 'Currency converter',
    category: 'units',
    description: 'Convert between currencies.',
    keywords: ['money', 'exchange', 'fx', 'naira', 'dollar', 'pound', 'euro', 'rate'],
    load: () => import('./currency/Currency'),
  },
]

export const isReady = (tool: Tool): tool is Tool & { load: NonNullable<Tool['load']> } => Boolean(tool.load)

export const getTool = (id: string | undefined) => tools.find((t) => t.id === id)

export const getCategory = (id: CategoryId) => categories.find((c) => c.id === id)!

export const toolsIn = (category: CategoryId) => tools.filter((t) => t.category === category)

const STOP_WORDS = new Set(['to', 'into', 'a', 'an', 'the', 'my', 'of', 'from', 'for', 'convert'])

/** Simple ranked search over names, categories and keywords. Ready tools rank first. */
export function searchTools(query: string): Tool[] {
  const q = query.trim().toLowerCase()
  if (!q) return tools.filter(isReady)
  const words = q.split(/[\s→>]+/).filter((w) => w && !STOP_WORDS.has(w))
  if (!words.length) return tools.filter(isReady)
  const scored = tools
    .map((tool) => {
      const name = tool.name.toLowerCase()
      const haystack = [name, getCategory(tool.category).name.toLowerCase(), ...tool.keywords].join(' ')
      if (!words.every((w) => haystack.includes(w))) return null
      let score = 0
      if (name.startsWith(q)) score += 10
      if (name.includes(q)) score += 5
      if (isReady(tool)) score += 3
      return { tool, score }
    })
    .filter((x): x is { tool: Tool; score: number } => x !== null)
  return scored.sort((a, b) => b.score - a.score).map((x) => x.tool)
}
