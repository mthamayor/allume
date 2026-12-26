# Allume

Every tool, one tab. A free, local-first utility web app: files are processed in the user's browser, so nothing is uploaded and there are no server costs.

Live at **https://allume.allume.workers.dev**

## Getting started

Needs Node 22+ (`.nvmrc` pins 26: run `nvm use`).

```sh
npm install
npm run dev        # http://localhost:5173
```

| Command                           | What it does                                          |
| --------------------------------- | ----------------------------------------------------- |
| `npm run dev`                     | Dev server with hot reload                            |
| `npm run build`                   | Type-check and build the static site into `dist/`     |
| `npm run preview`                 | Serve the built site locally                          |
| `npm test`                        | Unit tests (Vitest)                                   |
| `npx playwright test`             | Browser tests in your installed Chrome (builds first) |
| `npm run lint` / `npm run format` | ESLint / Prettier                                     |

## How it's organised

```
src/
  tools/registry.ts        every tool: name, category, search keywords, and a lazy loader
  tools/<tool-id>/         one folder per tool (screen + pure logic + tests)
  pages/                   home, tool frame (category rail + header), 404
  components/              logo, icons, ⌘K command palette
  styles.css               design tokens (colours, fonts) from the concept designs
design/                    the original UI concepts as standalone HTML (import into Figma with html.to.design)
e2e/                       Playwright browser tests
public/_headers            security headers for Cloudflare Pages
```

The registry drives everything: the home grid, ⌘K search, the category rail and the routes.

### Adding a tool

1. Create `src/tools/<tool-id>/<ToolName>.tsx` with a default-exported component.
2. In `src/tools/registry.ts`, give the tool's entry a `load: () => import('./<tool-id>/<ToolName>')`.
   Tools without `load` show as "soon".
3. Put pure logic in its own file with a `.test.ts` next to it.

## Tools

| Tool               | Folder                     | Notes                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------ | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MP4 → GIF          | `src/tools/mp4-to-gif`     | ffmpeg.wasm, loaded from jsDelivr on first use                                                                                                                                                                                                                                                                                                                        |
| Land measure       | `src/tools/land-measure`   | MapLibre + Turf; crosshair mode, GPS walking, KML/GeoJSON; satellite enlarges the sharpest imagery up to 3 levels deeper (`stretchTiles.ts`)                                                                                                                                                                                                                          |
| Share a route      | `src/tools/share-route`    | Record a GPS trail with notes; the whole route travels inside the link (no server)                                                                                                                                                                                                                                                                                    |
| Resize image       | `src/tools/image-resize`   | Canvas, halving step by step when shrinking a lot                                                                                                                                                                                                                                                                                                                     |
| JSON formatter     | `src/tools/json-format`    | Never saved to history (JSON often holds secrets)                                                                                                                                                                                                                                                                                                                     |
| QR code            | `src/tools/qr-code`        | `qrcode-generator`, with UTF-8 text encoding; Wi-Fi codes                                                                                                                                                                                                                                                                                                             |
| Unit converter     | `src/tools/unit-convert`   | Shows every unit of a kind at once                                                                                                                                                                                                                                                                                                                                    |
| Trim video         | `src/tools/trim-video`     | Fast (stream copy, keyframe) or Exact (re-encode to MP4)                                                                                                                                                                                                                                                                                                              |
| Compress video     | `src/tools/compress-video` | H.264 presets, or a bitrate worked out to fit 8–50 MB                                                                                                                                                                                                                                                                                                                 |
| Crop video         | `src/tools/crop-video`     | Drag a box or pick 1:1, 9:16, 4:5, 16:9; FFmpeg `crop` filter, even pixel sizes                                                                                                                                                                                                                                                                                       |
| Extract audio      | `src/tools/extract-audio`  | Original (stream copy into a container that suits the codec), MP3 or WAV; leaves out the video's metadata, such as location                                                                                                                                                                                                                                           |
| Quote maker        | `src/tools/quote-maker`    | Multi-page quote pictures drawn on a canvas in code (`templates.ts`); Living styles are moving WebGL scenes (`scenes.ts`) worked out from the time alone, so preview, stills and video match; video is encoded with the browser's WebCodecs through Mediabunny (`makeVideo.ts`), with the user's own music; projects autosave to history; OFL fonts load on first use |
| HEIC → JPG         | `src/tools/heic-to-jpg`    | Safari decodes natively; elsewhere `heic-to` (~3 MB, cached on first use)                                                                                                                                                                                                                                                                                             |
| Merge PDF          | `src/tools/pdf-merge`      | `pdf-lib`; reorder, then merge                                                                                                                                                                                                                                                                                                                                        |
| Split PDF          | `src/tools/pdf-split`      | Page lists like `1-3, 8-`, every page, or every N pages (zip via `fflate`)                                                                                                                                                                                                                                                                                            |
| Currency converter | `src/tools/currency`       | Daily rates from ExchangeRate-API's free open endpoint, kept for offline use                                                                                                                                                                                                                                                                                          |

Shared pieces for tool pages (pills, labels, drop zone, side panel) are in `src/components/ui.tsx`.
The video tools share the FFmpeg engine (`src/lib/ffmpeg.ts`), command builders (`src/lib/video.ts`) and the
`useFfmpegJob` hook; the PDF tools share `src/lib/pdf.ts`.

## Shared features

- **History** (`src/lib/history.ts`): finished GIFs and measured shapes are saved in the browser's IndexedDB and
  listed on the home page under "Pick up where you left off". Capped at 30 entries and 150 MB of files.
- **Pinned tools** (`src/lib/favourites.ts`): the star in a tool's header; stored in localStorage.
- **Hand-offs** (`src/lib/handoff.ts`): a tool declares the file types it `accepts` in the registry. Files dropped
  on the home page open in the right tool, and a tool's output can be sent to the next one ("Then send it to…").
- **Bringing files in** (`src/components/FileDrop.tsx`, `src/lib/incoming.ts`): on the home page, drop, pick or
  paste a file, or paste a link straight to a video file (it's downloaded by the browser if the site allows it,
  then "Save to device" or open in a tool). Links to X, Instagram, TikTok and similar posts are web pages that
  don't allow downloading, so they get an explanation instead.
- **Share menu** (Android, once installed): `share_target` in the manifest plus `public/share-target.js` in the
  service worker receive a shared file or link and hand it to the home page (`/?shared=1`).
- **Location** (`src/lib/geolocation.ts`): Land measure flies to the user on open only if location permission was
  already granted (no prompt on page load). "Walk the boundary" marks corners from GPS, averaging ~4 seconds of
  readings per corner, and keeps the screen awake while walking.
- **Offline / install** (`vite-plugin-pwa`): the app is saved for offline use on first visit; the video engine is
  saved after its first use. Only in production builds: try it with `npm run build && npm run preview`.

## Notable decisions

- **Video (MP4 → GIF)** uses single-threaded ffmpeg.wasm, loaded on first use from jsDelivr (pinned version).
  The engine is ~31 MB, over Cloudflare Pages' 25 MB per-file limit, so it isn't bundled. The multi-threaded
  build deadlocks on the palette filter, so it isn't used; that also means no cross-origin isolation headers are needed.
- **Maps** use MapLibre GL with free, keyless sources: OpenFreeMap (OpenStreetMap data) and Esri World Imagery for
  satellite. Place search uses OpenStreetMap's Nominatim, which allows light use (max 1 request/second). Check each
  provider's terms before heavy production traffic.
- **Satellite zoom** stops where Esri's imagery runs out at the current spot (checked with Esri's tilemap service),
  so users never see "Map data not yet available". The street map can zoom further.
- **Offline caching** stores OpenFreeMap street-map tiles that were viewed recently. Esri satellite tiles are not
  stored, as their terms don't allow it.
- **Hosting:** Cloudflare (free), configured in `wrangler.jsonc`: `npm run deploy` builds and uploads `dist/`. Deep links work through Cloudflare's single-page-app setting. Any other static host works too, as long as it serves `index.html` for unknown paths.

## Deployment

`.github/workflows/ci.yml` runs lint, unit tests and the build on every push to `main` and every pull request. Pushes to
`main` that pass are then deployed to Cloudflare. It needs two repository secrets: `CLOUDFLARE_API_TOKEN` (made from
Cloudflare's "Edit Cloudflare Workers" template) and `CLOUDFLARE_ACCOUNT_ID`. The Playwright tests aren't part of CI: run
them locally with `npx playwright test`.

## Licence

[MIT](LICENSE). Libraries, map data and exchange rates keep their own licences and terms.
