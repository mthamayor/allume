import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// MapLibre finds its worker relative to its own file, which breaks once bundled. Vite builds the worker
// (with its imports) as its own bundle and gives us the URL to hand to MapLibre.
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useSearchParams } from 'react-router'
import {
  AreaIcon,
  FileIcon,
  LocateIcon,
  RulerIcon,
  SearchIcon,
  TrashIcon,
  UndoIcon,
} from '../../components/icons'
import { clearHandOff, peekHandOff } from '../../lib/handoff'
import { addHistory, getHistory, updateHistory } from '../../lib/history'
import { useOnline } from '../../lib/pwa'
import {
  AREA_UNITS,
  areaM2,
  formatArea,
  formatCoord,
  formatLength,
  midpoint,
  parseCoordinates,
  sideLengthsM,
  toGeoJSON,
  toKML,
  type AreaUnit,
  type LngLat,
  parseShapeFile,
  shapeThumbnail,
  type Shape,
} from './geo'
import { IMAGERY_MAX_ZOOM, imageryMaxZoomAt, mapZoomLimit } from './imagery'

setWorkerUrl(maplibreWorkerUrl)

type Mode = 'area' | 'distance'
type MapStyle = 'map' | 'satellite'

// Free, no API key: OpenFreeMap (OpenStreetMap data) and Esri World Imagery.
const STYLES: Record<MapStyle, string | StyleSpecification> = {
  map: 'https://tiles.openfreemap.org/styles/liberty',
  satellite: {
    version: 8,
    sources: {
      sat: {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
      },
    },
    layers: [{ id: 'sat', type: 'raster', source: 'sat' }],
  },
}

const ACCENT = '#F4B63F'
/** The street map has no gaps, so it can zoom in further than the satellite imagery. */
const MAP_MAX_ZOOM = 20
const SOURCE = 'measure'

export default function LandMeasure() {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const vertexMarkers = useRef<Marker[]>([])
  const labelMarkers = useRef<Marker[]>([])

  const [points, setPoints] = useState<LngLat[]>([])
  const [closed, setClosed] = useState(false)
  const [mode, setMode] = useState<Mode>('area')
  const [unit, setUnit] = useState<AreaUnit>('ha')
  const [mapStyle, setMapStyle] = useState<MapStyle>('satellite')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const online = useOnline()
  /** The history entry this shape is saved as, so later edits update it instead of adding new ones. */
  const savedId = useRef<string | null>(null)

  // Latest values for map event handlers, which are attached once.
  const live = useRef({ points, closed, mode })
  useEffect(() => {
    live.current = { points, closed, mode }
  })

  const isArea = mode === 'area'
  const shapeClosed = isArea && closed
  const sides = useMemo(() => sideLengthsM(points, shapeClosed), [points, shapeClosed])
  const area = shapeClosed ? areaM2(points) : 0
  const previewArea = isArea && !closed && points.length >= 3 ? areaM2(points) : 0
  const totalLength = sides.reduce((s, d) => s + d, 0)

  const appliedStyle = useRef<MapStyle>('satellite')
  const limitZoomRef = useRef<() => void>(() => {})

  // ---- Create the map once ----
  useEffect(() => {
    if (!containerRef.current) return
    const map = new MapLibreMap({
      container: containerRef.current,
      style: STYLES.satellite,
      center: [0, 20],
      zoom: 1.6,
      maxZoom: mapZoomLimit(IMAGERY_MAX_ZOOM),
      doubleClickZoom: false,
      attributionControl: { compact: true },
    })
    map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right')
    map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left')
    mapRef.current = map

    // Our layers have to be added again whenever the base style changes.
    map.on('style.load', () => {
      if (!map.getSource(SOURCE)) {
        map.addSource(SOURCE, { type: 'geojson', data: emptyFC })
        map.addLayer({
          id: 'measure-fill',
          type: 'fill',
          source: SOURCE,
          filter: ['==', '$type', 'Polygon'],
          paint: { 'fill-color': ACCENT, 'fill-opacity': 0.28 },
        })
        map.addLayer({
          id: 'measure-line',
          type: 'line',
          source: SOURCE,
          paint: { 'line-color': ACCENT, 'line-width': 3 },
          layout: { 'line-join': 'round', 'line-cap': 'round' },
        })
      }
      const { points: p, closed: c, mode: m } = live.current
      ;(map.getSource(SOURCE) as GeoJSONSource).setData(shapeData(p, m === 'area' && c, m === 'area'))
    })

    // Satellite: stop zooming in where Esri's imagery runs out, instead of showing "Map data not yet available".
    let zoomCheck = 0
    const limitZoom = async () => {
      if (appliedStyle.current !== 'satellite') {
        map.setMaxZoom(MAP_MAX_ZOOM)
        return
      }
      const seq = ++zoomCheck
      const { lng, lat } = map.getCenter()
      const max = await imageryMaxZoomAt(lng, lat)
      // Ignore answers that arrive after the map has moved on or switched style.
      if (seq !== zoomCheck || appliedStyle.current !== 'satellite') return
      map.setMaxZoom(mapZoomLimit(max))
    }
    limitZoomRef.current = () => void limitZoom()
    map.on('moveend', () => void limitZoom())

    map.on('click', (e) => {
      const { points: p, closed: c, mode: m } = live.current
      if (m === 'area' && c) return
      // Ignore clicks on or right next to an existing point: that's a corner click or half of a double-click.
      const nearExisting = p.some((pt) => {
        const a = map.project(pt)
        return Math.hypot(a.x - e.point.x, a.y - e.point.y) < 10
      })
      if (nearExisting) return
      setPoints([...p, [e.lngLat.lng, e.lngLat.lat]])
    })
    map.on('dblclick', (e) => {
      e.preventDefault()
      const { points: p, mode: m } = live.current
      if (m === 'area' && p.length >= 3) setClosed(true)
    })

    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  // ---- Switch base map ----
  useEffect(() => {
    if (appliedStyle.current === mapStyle) return
    appliedStyle.current = mapStyle
    mapRef.current?.setStyle(STYLES[mapStyle], { diff: false })
    limitZoomRef.current()
  }, [mapStyle])

  // ---- Draw the shape, corner handles and side lengths ----
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const source = map.getSource(SOURCE) as GeoJSONSource | undefined
    source?.setData(shapeData(points, shapeClosed, isArea))

    // Corner handles: reuse markers so dragging isn't interrupted.
    const markers = vertexMarkers.current
    while (markers.length > points.length) markers.pop()!.remove()
    points.forEach((pt, i) => {
      let m = markers[i]
      if (!m) {
        const el = document.createElement('button')
        el.type = 'button'
        el.className = 'measure-vertex'
        m = new Marker({ element: el, draggable: true }).setLngLat(pt).addTo(map)
        const marker = m
        el.addEventListener('click', (ev) => {
          ev.stopPropagation()
          const idx = vertexMarkers.current.indexOf(marker)
          const s = live.current
          if (idx === 0 && s.mode === 'area' && !s.closed && s.points.length >= 3) setClosed(true)
        })
        m.on('drag', () => {
          const idx = vertexMarkers.current.indexOf(marker)
          const { lng, lat } = marker.getLngLat()
          setPoints((prev) => prev.map((q, j) => (j === idx ? [lng, lat] : q)))
        })
        markers[i] = m
      } else {
        m.setLngLat(pt)
      }
      const el = m.getElement()
      el.setAttribute(
        'aria-label',
        `Corner ${String.fromCharCode(65 + (i % 26))}${i === 0 && isArea && !closed && points.length >= 3 ? ': click to close the shape' : ''}`,
      )
      el.dataset.first = String(i === 0 && isArea && !closed && points.length >= 3)
    })

    // Length labels in the middle of each side.
    labelMarkers.current.forEach((m) => m.remove())
    labelMarkers.current = sides.map((len, i) => {
      const a = points[i]!
      const b = points[(i + 1) % points.length]!
      const el = document.createElement('span')
      el.className = 'measure-label'
      el.textContent = formatLength(len)
      return new Marker({ element: el }).setLngLat(midpoint(a, b)).addTo(map)
    })
  }, [points, shapeClosed, isArea, closed, sides])

  // Clean up markers when leaving the tool.
  useEffect(
    () => () => {
      vertexMarkers.current.forEach((m) => m.remove())
      labelMarkers.current.forEach((m) => m.remove())
    },
    [],
  )

  const undo = () => {
    if (closed) setClosed(false)
    else setPoints((p) => p.slice(0, -1))
  }
  const clear = () => {
    setPoints([])
    setClosed(false)
    savedId.current = null
  }
  const changeMode = (m: Mode) => {
    setMode(m)
    setClosed(false)
  }

  // ---- Load a shape: from a file, or from "Pick up where you left off" ----
  const applyShape = (shape: Shape, historyEntryId: string | null) => {
    savedId.current = historyEntryId
    setMode(shape.closed ? 'area' : 'distance')
    setPoints(shape.points)
    setClosed(shape.closed)
    const map = mapRef.current
    if (map && shape.points.length) {
      const lngs = shape.points.map((p) => p[0])
      const lats = shape.points.map((p) => p[1])
      map.fitBounds(
        [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        { padding: { top: 110, bottom: 130, left: 110, right: 60 }, maxZoom: 18, duration: 0 },
      )
    }
  }
  const applyShapeRef = useRef(applyShape)
  useEffect(() => {
    applyShapeRef.current = applyShape
  })

  async function openShapeFile(file: File) {
    try {
      const shape = parseShapeFile(await file.text(), file.name)
      if (shape) applyShapeRef.current(shape, null)
      else
        setNotice(`Couldn’t find a shape in ${file.name}. Allume reads KML and GeoJSON polygons and lines.`)
    } catch {
      setNotice(`Couldn’t read ${file.name}.`)
    }
  }
  const openShapeFileRef = useRef(openShapeFile)
  useEffect(() => {
    openShapeFileRef.current = openShapeFile
  })

  // A KML/GeoJSON file dropped on the home page.
  useEffect(() => {
    const incoming = peekHandOff('land-measure')
    clearHandOff('land-measure')
    if (incoming) void openShapeFileRef.current(incoming)
  }, [])

  const [searchParams] = useSearchParams()
  const historyId = searchParams.get('history')
  useEffect(() => {
    if (!historyId) return
    let alive = true
    getHistory(historyId)
      .then((entry) => {
        const data = entry?.data as Shape | undefined
        if (alive && data?.points?.length) applyShapeRef.current(data, entry!.id)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [historyId])

  // ---- Save finished measurements to history (quietly, a moment after the last change) ----
  const complete = shapeClosed || (!isArea && points.length >= 2)
  useEffect(() => {
    if (!complete) return
    const timer = setTimeout(() => {
      const m2 = shapeClosed ? areaM2(points) : 0
      const length = sides.reduce((sum, d) => sum + d, 0)
      const entry = {
        toolId: 'land-measure',
        title: shapeClosed
          ? `${formatArea(m2, unit)} ${AREA_UNITS[unit].short} plot`
          : `${formatLength(length)} line`,
        detail: shapeClosed
          ? `${points.length} corners · ${formatLength(length)} around`
          : `${points.length} points`,
        thumb: shapeThumbnail(points, shapeClosed),
        data: { points, closed: shapeClosed } satisfies Shape,
      }
      const id = savedId.current
      const save = id
        ? updateHistory(id, entry).then((ok) => (ok ? id : addHistory(entry)))
        : addHistory(entry)
      save.then((newId) => (savedId.current = newId)).catch(() => {})
    }, 800)
    return () => clearTimeout(timer)
  }, [complete, points, shapeClosed, sides, unit])

  async function search(e: FormEvent) {
    e.preventDefault()
    const map = mapRef.current
    const q = query.trim()
    if (!map || !q) return
    setNotice(null)
    const coords = parseCoordinates(q)
    if (coords) {
      map.flyTo({ center: coords, zoom: 17 })
      return
    }
    setSearching(true)
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`
      const res = await fetch(url, { headers: { Accept: 'application/json' } })
      const [hit] = (await res.json()) as {
        lat: string
        lon: string
        boundingbox: [string, string, string, string]
      }[]
      if (!hit) {
        setNotice('Couldn’t find that place. Try a fuller address, or paste coordinates.')
        return
      }
      const [s, n, w, ea] = hit.boundingbox.map(Number) as [number, number, number, number]
      map.fitBounds(
        [
          [w, s],
          [ea, n],
        ],
        { maxZoom: 18, padding: 40 },
      )
    } catch {
      setNotice('Search isn’t available right now. You can paste coordinates instead.')
    } finally {
      setSearching(false)
    }
  }

  function locate() {
    navigator.geolocation?.getCurrentPosition(
      (pos) => mapRef.current?.flyTo({ center: [pos.coords.longitude, pos.coords.latitude], zoom: 17 }),
      () => setNotice('Couldn’t get your location. Check the browser’s location permission.'),
      { enableHighAccuracy: true, timeout: 10_000 },
    )
  }

  function download(content: string, name: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }))
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const canExport = shapeClosed || (!isArea && points.length >= 2)
  const hint = isArea
    ? closed
      ? 'Shape closed. Drag a corner to adjust, or clear to start again.'
      : points.length === 0
        ? 'Click on the map to add the first corner.'
        : points.length < 3
          ? 'Keep clicking to add corners.'
          : 'Double‑click, or click the first corner, to close the shape.'
    : points.length === 0
      ? 'Click on the map to start a line.'
      : 'Keep clicking to add points. Drag a point to adjust.'

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="relative min-h-[60vh] flex-1 lg:min-h-0">
        {/* MapLibre's CSS sets position: relative on the map element, so size it from a wrapper. */}
        <div className="absolute inset-0">
          <div ref={containerRef} className="h-full w-full" />
        </div>

        <div className="pointer-events-none absolute inset-x-4 top-4 flex flex-wrap items-start gap-3">
          <form
            onSubmit={search}
            role="search"
            className="pointer-events-auto flex min-w-0 flex-[0_1_420px] flex-col gap-2"
          >
            <div className="flex min-h-12 items-center gap-2.5 rounded-full bg-ink px-4">
              <SearchIcon size={18} className="text-muted" />
              <label htmlFor="place" className="sr-only">
                Search a place or paste coordinates
              </label>
              <input
                id="place"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search an address or paste coordinates"
                className="min-w-0 flex-1 bg-transparent text-[15px] font-medium outline-none placeholder:text-muted"
              />
              <button
                type="submit"
                disabled={searching}
                className="min-h-9 rounded-full px-3 text-sm font-semibold text-image"
              >
                {searching ? '…' : 'Go'}
              </button>
            </div>
            {notice && (
              <p role="alert" className="rounded-2xl bg-ink px-4 py-2 text-sm text-image">
                {notice}
              </p>
            )}
          </form>
          <div className="flex-1" />
          <div
            role="group"
            aria-label="Map style"
            className="pointer-events-auto flex rounded-full bg-ink p-1"
          >
            {(['map', 'satellite'] as MapStyle[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={mapStyle === s}
                onClick={() => setMapStyle(s)}
                className={`min-h-10 rounded-full px-4 text-sm font-semibold capitalize ${mapStyle === s ? 'bg-paper text-ink' : 'text-soft'}`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div
          role="toolbar"
          aria-label="Drawing tools"
          className="absolute top-1/2 left-4 flex -translate-y-1/2 flex-col gap-1 rounded-[22px] bg-ink p-2"
        >
          <ToolButton label="Measure area" active={isArea} onClick={() => changeMode('area')}>
            <AreaIcon />
          </ToolButton>
          <ToolButton label="Measure distance" active={!isArea} onClick={() => changeMode('distance')}>
            <RulerIcon />
          </ToolButton>
          <span className="mx-1.5 my-1 h-px bg-edge" />
          <ToolButton label="Undo last point" onClick={undo} disabled={!points.length}>
            <UndoIcon />
          </ToolButton>
          <ToolButton label="Clear" onClick={clear} disabled={!points.length}>
            <TrashIcon />
          </ToolButton>
          <ToolButton label="Go to my location" onClick={locate}>
            <LocateIcon />
          </ToolButton>
        </div>

        {!online && (
          <p
            role="status"
            className="absolute top-24 left-1/2 max-w-[calc(100%-32px)] -translate-x-1/2 rounded-2xl bg-image px-4 py-2.5 text-center text-sm font-semibold text-ink"
          >
            You’re offline. New map areas won’t load, but drawing and measuring still work.
          </p>
        )}

        <p
          aria-live="polite"
          className="absolute bottom-10 left-1/2 max-w-[calc(100%-32px)] -translate-x-1/2 rounded-full bg-ink px-5 py-3 text-center text-sm text-soft"
        >
          {hint}
        </p>
      </div>

      <aside className="flex w-full flex-col gap-5 border-line p-7 lg:w-[380px] lg:border-l">
        {isArea ? (
          <div>
            <p className="text-[13px] font-semibold text-image">
              Area · {points.length} {points.length === 1 ? 'point' : 'points'}
              {!closed && previewArea > 0 && ' · not closed yet'}
            </p>
            <BigNumber value={formatArea(area || previewArea, unit)} />
            <p className="mt-1.5 text-[15px] text-muted">{AREA_UNITS[unit].long}</p>
          </div>
        ) : (
          <div>
            <p className="text-[13px] font-semibold text-image">Distance · {points.length} points</p>
            <BigNumber value={formatLength(totalLength)} />
            <p className="mt-1.5 text-[15px] text-muted">along the line</p>
          </div>
        )}

        {isArea && (
          <div role="group" aria-label="Area unit" className="grid grid-cols-4 gap-1.5">
            {(Object.keys(AREA_UNITS) as AreaUnit[]).map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={unit === u}
                onClick={() => setUnit(u)}
                className={`min-h-11 rounded-full border text-sm font-semibold ${unit === u ? 'border-paper bg-paper text-ink' : 'border-edge-strong hover:border-soft'}`}
              >
                {AREA_UNITS[u].short}
              </button>
            ))}
          </div>
        )}

        {isArea && (
          <div className="grid grid-cols-2 gap-2.5">
            <Stat label="Perimeter" value={shapeClosed ? formatLength(totalLength) : '–'} />
            <Stat label="Longest side" value={sides.length ? formatLength(Math.max(...sides)) : '–'} />
          </div>
        )}

        {points.length > 0 && (
          <div>
            <p className="mb-2 text-[13px] font-semibold text-muted">{isArea ? 'Corners' : 'Points'}</p>
            <ol className="flex max-h-56 flex-col overflow-y-auto text-sm">
              {points.map((p, i) => (
                <li key={i} className="flex gap-3 border-b border-[#1E1E22] py-[7px]">
                  <span className="w-[22px] font-semibold text-image">
                    {String.fromCharCode(65 + (i % 26))}
                  </span>
                  <span className="flex-1 text-soft tabular-nums">{formatCoord(p)}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        <div className="mt-auto flex gap-2">
          <button
            type="button"
            disabled={!canExport}
            onClick={() =>
              download(
                toKML(points, shapeClosed),
                'allume-measure.kml',
                'application/vnd.google-earth.kml+xml',
              )
            }
            className="min-h-12 flex-1 rounded-full bg-image font-semibold text-ink disabled:opacity-40"
          >
            Download KML
          </button>
          <button
            type="button"
            disabled={!canExport}
            onClick={() =>
              download(
                JSON.stringify(toGeoJSON(points, shapeClosed), null, 2),
                'allume-measure.geojson',
                'application/geo+json',
              )
            }
            className="min-h-12 rounded-full border border-edge-strong px-[18px] font-semibold disabled:opacity-40"
          >
            GeoJSON
          </button>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full text-sm font-semibold text-soft hover:text-paper">
          <FileIcon size={18} />
          Open a KML or GeoJSON file
          <input
            type="file"
            accept=".kml,.geojson,.json,application/geo+json,application/vnd.google-earth.kml+xml"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void openShapeFile(f)
            }}
          />
        </label>
        <p className="text-[13px] text-muted">
          Measurements are calculated on the Earth’s surface and are accurate to within the precision of your
          clicks. For legal boundaries, use a licensed surveyor.
        </p>
      </aside>
    </div>
  )
}

const emptyFC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

function shapeData(points: LngLat[], closed: boolean, isArea: boolean): GeoJSON.FeatureCollection {
  if (points.length < 2) return emptyFC
  const features: GeoJSON.Feature[] = []
  if (isArea && points.length >= 3) {
    features.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [[...points, points[0]!]] },
    })
  }
  features.push({
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates: closed ? [...points, points[0]!] : points },
  })
  return { type: 'FeatureCollection', features }
}

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`grid size-12 place-items-center rounded-[14px] disabled:opacity-35 ${active ? 'bg-image text-ink' : 'text-soft hover:bg-surface'}`}
    >
      {children}
    </button>
  )
}

/** The headline figure. Long numbers (a whole country) step down in size instead of overflowing. */
function BigNumber({ value }: { value: string }) {
  const size = value.length <= 8 ? 'text-[64px]' : value.length <= 11 ? 'text-[48px]' : 'text-[36px]'
  return <p className={`display mt-1.5 leading-none break-words ${size}`}>{value}</p>
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-surface px-4 py-3.5">
      <p className="text-[13px] text-muted">{label}</p>
      <p className="mt-1 text-[22px] font-semibold">{value}</p>
    </div>
  )
}
