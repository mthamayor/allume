# Allume

Every tool, one tab. A free, local-first utility web app: files are processed in the user's browser, so nothing is uploaded and there are no server costs.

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

## Notable decisions

- **Video (MP4 → GIF)** uses single-threaded ffmpeg.wasm, loaded on first use from jsDelivr (pinned version).
  The engine is ~31 MB, over Cloudflare Pages' 25 MB per-file limit, so it isn't bundled. The multi-threaded
  build deadlocks on the palette filter, so it isn't used; that also means no cross-origin isolation headers are needed.
- **Maps** use MapLibre GL with free, keyless sources: OpenFreeMap (OpenStreetMap data) and Esri World Imagery for
  satellite. Place search uses OpenStreetMap's Nominatim, which allows light use (max 1 request/second). Check each
  provider's terms before heavy production traffic.
- **Hosting:** any static host. `public/_redirects` makes deep links work on Cloudflare Pages.
