import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  addProtocol,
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
import { Link, useSearchParams } from 'react-router'
import { LogoMark } from '../../components/Logo'
import { ToolMenu } from '../../pages/ToolPage'
import { COMPACT, useMediaQuery } from '../../lib/useMediaQuery'
import { getTool } from '../registry'
import {
  AreaIcon,
  FileIcon,
  LocateIcon,
  RulerIcon,
  SearchIcon,
  TrashIcon,
  UndoIcon,
  WalkIcon,
  CrosshairIcon,
  CloseIcon,
} from '../../components/icons'
import { circleRing, useGeolocation, useWakeLock } from '../../lib/geolocation'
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
  distanceM,
} from './geo'
import { IMAGERY_MAX_ZOOM, imageryMaxZoomAt, mapZoomLimit, stretchedZoomLimit } from './imagery'
import { loadStretchedTile } from './stretchTiles'
import { WalkPanel } from './WalkPanel'

setWorkerUrl(maplibreWorkerUrl)
// Satellite tiles go through our handler, which enlarges the sharpest real imagery where Esri has none deeper.
addProtocol('esri-stretch', loadStretchedTile)

type Mode = 'area' | 'distance'
type MapStyle = 'map' | 'satellite'

/** The deepest the map goes. Satellite stops sooner where its imagery (even enlarged) runs out. */
const MAP_MAX_ZOOM = 20

// Free, no API key: OpenFreeMap (OpenStreetMap data) and Esri World Imagery.
const STYLES: Record<MapStyle, string | StyleSpecification> = {
  map: 'https://tiles.openfreemap.org/styles/liberty',
  satellite: {
    version: 8,
    sources: {
      sat: {
        type: 'raster',
        // Esri World Imagery, via stretchTiles.ts (past the real imagery it enlarges the deepest real tile).
        tiles: ['esri-stretch://{z}/{y}/{x}'],
        tileSize: 256,
        maxzoom: MAP_MAX_ZOOM + 1, // 256 px tiles at map zoom 20 are zoom 21
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
      },
    },
    layers: [{ id: 'sat', type: 'raster', source: 'sat' }],
  },
}

const ACCENT = '#F4B63F'
const SOURCE = 'measure'
const ME_SOURCE = 'me'
const AIM_SOURCE = 'aim'
/** How close (in screen pixels) the crosshair must be to the first corner to close the shape. */
const SNAP_PX = 24
/** Zoom used when jumping to the user's location (capped by the imagery limit where needed). */
const LOCATE_ZOOM = 18
/** Remembers whether the user turned location off, so the map doesn't start using it on the next visit. */
const LOCATION_PREF = 'allume:use-location'
function readLocationPref() {
  try {
    return localStorage.getItem(LOCATION_PREF) !== 'off'
  } catch {
    return true
  }
}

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
  /** The user's choice to use their location (on unless they turned it off). */
  const [locationOn, setLocationOn] = useState(readLocationPref)
  const geo = useGeolocation(locationOn)
  const tracking = locationOn && geo.fix !== null
  /** Walking the boundary with GPS. */
  const [walking, setWalking] = useState(false)
  /**
   * Crosshair mode: a fixed crosshair in the middle of the map; drag the map under it and tap "Add point".
   * Fingers are less precise than a mouse, so it's the default on touch screens.
   */
  const [crosshair, setCrosshair] = useState(
    () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches,
  )
  const aiming = crosshair && !walking
  /** The crosshair is over the first corner, so "Add point" will close the shape instead. */
  const [aimNearFirst, setAimNearFirst] = useState(false)
  const aimLabelRef = useRef<HTMLSpanElement>(null)
  /** Phones: the full measurements open in a bottom sheet from the top bar. */
  const [detailsOpen, setDetailsOpen] = useState(false)
  const compact = useMediaQuery(COMPACT)
  const updateAimRef = useRef<() => void>(() => {})
  useWakeLock(walking)
  /** Keep the map centred on the user (while walking, or after tapping "my location") until they pan. */
  const follow = useRef(false)
  /** Fly to the user's location when the next GPS fix arrives. */
  const flyOnNextFix = useRef(false)
  /** Set once a shape was opened (history or file), so auto-locate doesn't move the map away from it. */
  const shapeLoaded = useRef(false)
  const autoLocated = useRef(false)
  const meMarker = useRef<Marker | null>(null)
  const liveFix = useRef(geo.fix)
  /** Space kept clear at the map's edges when centring (the walk panel covers the bottom). */
  const cameraPadding = useRef({ top: 0, left: 0, right: 0, bottom: 0 })
  /** The history entry this shape is saved as, so later edits update it instead of adding new ones. */
  const savedId = useRef<string | null>(null)

  // Latest values for map event handlers, which are attached once.
  const live = useRef({ points, closed, mode, aiming })
  useEffect(() => {
    live.current = { points, closed, mode, aiming }
  })

  const isArea = mode === 'area'
  const shapeClosed = isArea && closed
  const sides = useMemo(() => sideLengthsM(points, shapeClosed), [points, shapeClosed])
  const area = shapeClosed ? areaM2(points) : 0
  const previewArea = isArea && !closed && points.length >= 3 ? areaM2(points) : 0
  const totalLength = sides.reduce((s, d) => s + d, 0)

  const appliedStyle = useRef<MapStyle>('satellite')
  const limitZoomRef = useRef<() => void>(() => {})
  /** Bumped on every zoom-limit check, so stale answers are ignored. */
  const zoomCheck = useRef(0)

  /**
   * Moves the map somewhere new. The satellite zoom limit belongs to the spot the map is leaving, so lift it
   * and set off at once, while looking up how deep the imagery goes at the destination. If that's shallower
   * than `zoom`, re-aim mid-flight (or clamp, if already there). The usual check on arrival agrees, so
   * nothing jumps.
   */
  function moveTo(lng: number, lat: number, zoom: number, go: (map: MapLibreMap, zoom: number) => void) {
    const map = mapRef.current
    if (!map) return
    const seq = ++zoomCheck.current // Ignore checks still running for the old spot.
    map.setMaxZoom(MAP_MAX_ZOOM)
    go(map, zoom)
    if (appliedStyle.current !== 'satellite') return
    void imageryMaxZoomAt(lng, lat).then((max) => {
      if (seq !== zoomCheck.current || appliedStyle.current !== 'satellite') return
      // Land on the sharpest real imagery; people can then zoom further into the enlarged version.
      const sharp = mapZoomLimit(max)
      if (map.isMoving()) {
        if (sharp < zoom) go(map, sharp)
        return
      }
      map.setMaxZoom(stretchedZoomLimit(max, MAP_MAX_ZOOM))
      if (sharp < zoom && map.getZoom() > sharp) go(map, sharp)
    })
  }

  // ---- Create the map once ----
  useEffect(() => {
    if (!containerRef.current) return
    const map = new MapLibreMap({
      container: containerRef.current,
      style: STYLES.satellite,
      center: [0, 20],
      zoom: 1.6,
      maxZoom: stretchedZoomLimit(IMAGERY_MAX_ZOOM, MAP_MAX_ZOOM),
      doubleClickZoom: false,
      attributionControl: { compact: true },
    })
    map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right')
    map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left')
    mapRef.current = map

    // Our layers have to be added again whenever the base style changes.
    map.on('style.load', () => {
      if (!map.getSource(ME_SOURCE)) {
        // The circle around the user's position: how accurate the GPS currently is.
        map.addSource(ME_SOURCE, { type: 'geojson', data: meData(liveFix.current) })
        map.addLayer({
          id: 'me-accuracy',
          type: 'fill',
          source: ME_SOURCE,
          paint: { 'fill-color': '#2F6BFF', 'fill-opacity': 0.15 },
        })
        map.addLayer({
          id: 'me-accuracy-line',
          type: 'line',
          source: ME_SOURCE,
          paint: { 'line-color': '#2F6BFF', 'line-width': 1.5, 'line-opacity': 0.6 },
        })
      }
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
      if (!map.getSource(AIM_SOURCE)) {
        // Crosshair mode: a dashed line from the last point to the crosshair, showing the next side.
        map.addSource(AIM_SOURCE, { type: 'geojson', data: emptyFC })
        map.addLayer({
          id: 'aim-line',
          type: 'line',
          source: AIM_SOURCE,
          paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-dasharray': [2, 2] },
        })
      }
      const { points: p, closed: c, mode: m } = live.current
      ;(map.getSource(SOURCE) as GeoJSONSource).setData(shapeData(p, m === 'area' && c, m === 'area'))
      updateAim()
    })

    // Crosshair mode: keep the preview line, its length and the "close shape" snap in step with the map.
    const updateAim = () => {
      const { points: p, closed: c, mode: m, aiming: on } = live.current
      const shapeDone = m === 'area' && c
      const center = map.getCenter()
      let target: LngLat = [center.lng, center.lat]
      let near = false
      if (on && !shapeDone && m === 'area' && p.length >= 3) {
        const first = map.project(p[0]!)
        const mid = map.project(center)
        near = Math.hypot(first.x - mid.x, first.y - mid.y) < SNAP_PX
        if (near) target = p[0]!
      }
      const last = p.at(-1)
      const show = on && !shapeDone && last !== undefined
      ;(map.getSource(AIM_SOURCE) as GeoJSONSource | undefined)?.setData(
        show
          ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [last, target] } }
          : emptyFC,
      )
      if (aimLabelRef.current)
        aimLabelRef.current.textContent = show ? formatLength(distanceM(last, target)) : ''
      setAimNearFirst(near)
    }
    updateAimRef.current = updateAim
    map.on('move', updateAim)

    // Satellite: allow zooming a few levels past Esri's real imagery here (enlarged), then stop.
    const limitZoom = async () => {
      if (appliedStyle.current !== 'satellite') {
        map.setMaxZoom(MAP_MAX_ZOOM)
        return
      }
      const seq = ++zoomCheck.current
      const { lng, lat } = map.getCenter()
      const max = await imageryMaxZoomAt(lng, lat)
      // Ignore answers that arrive after the map has moved on or switched style. Changing the limit
      // mid-flight could also cut a fly-to short; the check when it lands sets it.
      if (seq !== zoomCheck.current || appliedStyle.current !== 'satellite' || map.isMoving()) return
      map.setMaxZoom(stretchedZoomLimit(max, MAP_MAX_ZOOM))
    }
    limitZoomRef.current = () => void limitZoom()
    map.on('moveend', () => void limitZoom())

    map.on('dragstart', () => {
      follow.current = false
    })

    map.on('click', (e) => {
      const { points: p, closed: c, mode: m, aiming: on } = live.current
      // In crosshair mode, points are added with the button, so a stray tap doesn't add one.
      if (on || (m === 'area' && c)) return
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
    shapeLoaded.current = true
    follow.current = false
    setMode(shape.closed ? 'area' : 'distance')
    setPoints(shape.points)
    setClosed(shape.closed)
    const map = mapRef.current
    if (map && shape.points.length) {
      const lngs = shape.points.map((p) => p[0])
      const lats = shape.points.map((p) => p[1])
      const [w, s, e, n] = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)]
      moveTo((w + e) / 2, (s + n) / 2, 18, (m, max) =>
        m.fitBounds(
          [
            [w, s],
            [e, n],
          ],
          {
            padding: { top: 110, bottom: 130, left: 110, right: 60 },
            maxZoom: Math.min(18, max),
            duration: 0,
          },
        ),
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
    // The user picked a place: stop following their GPS position, and don't auto-fly to it later.
    follow.current = false
    autoLocated.current = true
    const coords = parseCoordinates(q)
    if (coords) {
      moveTo(coords[0], coords[1], 17, (m, z) => m.flyTo({ center: coords, zoom: z }))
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
      moveTo((w + ea) / 2, (s + n) / 2, 18, (m, max) =>
        m.fitBounds(
          [
            [w, s],
            [ea, n],
          ],
          { maxZoom: max, padding: 40 },
        ),
      )
    } catch {
      setNotice('Search isn’t available right now. You can paste coordinates instead.')
    } finally {
      setSearching(false)
    }
  }

  // ---- The user's location: blue dot, accuracy circle, auto-zoom and following ----
  useEffect(() => {
    liveFix.current = geo.fix
    const map = mapRef.current
    if (!map) return
    ;(map.getSource(ME_SOURCE) as GeoJSONSource | undefined)?.setData(meData(geo.fix))
    if (!geo.fix) {
      meMarker.current?.remove()
      meMarker.current = null
      return
    }
    const at: LngLat = [geo.fix.lng, geo.fix.lat]
    if (!meMarker.current) {
      const el = document.createElement('span')
      el.className = 'me-dot'
      el.setAttribute('aria-label', 'Your location')
      el.setAttribute('role', 'img')
      meMarker.current = new Marker({ element: el }).setLngLat(at).addTo(map)
    } else {
      meMarker.current.setLngLat(at)
    }
    // First fix with permission already granted: go there, unless a saved shape or file was opened.
    const autoLocate = !autoLocated.current && !shapeLoaded.current && live.current.points.length === 0
    if (flyOnNextFix.current || autoLocate) {
      autoLocated.current = true
      flyOnNextFix.current = false
      follow.current = true
      moveTo(at[0], at[1], LOCATE_ZOOM, (m, z) =>
        m.flyTo({ center: at, zoom: z, padding: cameraPadding.current }),
      )
    } else if (follow.current && !map.isMoving()) {
      // Skipped while a fly-to is running: starting another animation would cancel its zoom.
      map.easeTo({ center: at, duration: 600, padding: cameraPadding.current })
    }
  }, [geo.fix])

  useEffect(
    () => () => {
      meMarker.current?.remove()
      meMarker.current = null
    },
    [],
  )

  // While walking, keep the user's position above the walk panel instead of hidden behind it.
  // Changing it directly would cut a flight short, so moving camera calls carry it along, and it's only
  // applied directly when the map is idle.
  const walkPanelRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const bottom = walking ? (walkPanelRef.current?.offsetHeight ?? 0) + 36 : 0
    cameraPadding.current = { top: 0, left: 0, right: 0, bottom }
    const map = mapRef.current
    if (map && !map.isMoving()) map.easeTo({ padding: cameraPadding.current, duration: 400 })
  }, [walking])

  useEffect(() => {
    updateAimRef.current()
  }, [points, closed, mode, aiming])

  useEffect(() => {
    if (!detailsOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDetailsOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [detailsOpen])

  /** Crosshair mode: add a point exactly under the crosshair (or close the shape on the first corner). */
  function addAtCrosshair() {
    const map = mapRef.current
    if (!map) return
    if (isArea && aimNearFirst && points.length >= 3) {
      setClosed(true)
      return
    }
    const c = map.getCenter()
    const last = points.at(-1)
    if (last) {
      const a = map.project(last)
      const b = map.project(c)
      if (Math.hypot(a.x - b.x, a.y - b.y) < 4) return // Same spot as the last point.
    }
    setPoints([...points, [c.lng, c.lat]])
  }

  function saveLocationChoice(on: boolean) {
    setLocationOn(on)
    try {
      localStorage.setItem(LOCATION_PREF, on ? 'on' : 'off')
    } catch {
      // Private mode etc.: the choice just isn't remembered.
    }
  }

  /** The location button: turns location on (and goes there), or off (stops GPS, removes the dot). */
  function toggleLocation() {
    if (tracking) {
      saveLocationChoice(false)
      geo.stop()
      follow.current = false
      flyOnNextFix.current = false
      setWalking(false)
      return
    }
    saveLocationChoice(true)
    locate()
  }

  function locate() {
    if (geo.status === 'denied') {
      setNotice('Location is blocked for this site. Allow it in your browser settings, then try again.')
      return
    }
    if (geo.fix) {
      const { lng, lat } = geo.fix
      follow.current = true
      moveTo(lng, lat, LOCATE_ZOOM, (m, z) =>
        m.flyTo({ center: [lng, lat], zoom: z, padding: cameraPadding.current }),
      )
      return
    }
    flyOnNextFix.current = true
    geo.start()
  }

  function startWalking() {
    if (geo.status === 'denied') {
      setNotice('Walking a boundary needs your location. Allow it for this site in your browser settings.')
      return
    }
    saveLocationChoice(true)
    setWalking(true)
    // The panel isn't on screen yet: estimate its height so the first flight already lands above it.
    cameraPadding.current = { top: 0, left: 0, right: 0, bottom: 260 }
    locate()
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
  // The phone top bar: the one number that matters, and a line of context.
  const noun = isArea ? 'corner' : 'point'
  const count = `${points.length} ${noun}${points.length === 1 ? '' : 's'}`
  const headline = !points.length
    ? 'Land measure'
    : isArea
      ? `${formatArea(area || previewArea, unit)} ${AREA_UNITS[unit].short}`
      : formatLength(totalLength)
  const subline = !points.length
    ? isArea
      ? 'Add corners to measure an area'
      : 'Add points to measure a distance'
    : isArea
      ? points.length === 1
        ? '1 corner · keep adding'
        : `${count} · ${formatLength(totalLength)} ${closed ? 'perimeter' : 'so far'}`
      : `${count} along the line`

  const crosshairHint = isArea
    ? closed
      ? 'Shape closed. Drag a corner to adjust it.'
      : points.length === 0
        ? 'Move the map to put the crosshair on a corner.'
        : points.length < 3
          ? 'Move the crosshair to the next corner.'
          : aimNearFirst
            ? 'On the first corner: close the shape.'
            : 'Add corners, or aim at the first one to close.'
    : points.length === 0
      ? 'Move the map to put the crosshair where the line starts.'
      : 'Move the crosshair to the next point.'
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
      {/* Phones: the top bar shows the live measurement; everything else is a tap away. */}
      <header className="flex h-14 shrink-0 items-center gap-1 border-b border-line px-2 lg:hidden">
        <Link to="/" aria-label="All tools" className="grid size-10 shrink-0 place-items-center">
          <LogoMark size={24} />
        </Link>
        <h1 className="sr-only">Land measure</h1>
        <button
          type="button"
          onClick={() => setDetailsOpen(true)}
          aria-haspopup="dialog"
          aria-label={`${headline}, ${subline}. Show measurement details`}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1 text-left hover:bg-surface"
        >
          <span className="min-w-0 flex-1" aria-hidden="true">
            <span
              data-testid="headline"
              className={`block truncate font-display leading-tight font-extrabold tracking-[-0.03em] ${points.length ? 'text-xl' : 'text-lg'}`}
            >
              {headline}
            </span>
            <span data-testid="subline" className="block truncate text-xs text-muted">
              {subline}
            </span>
          </span>
          <span className="shrink-0 rounded-full border border-edge-strong px-3 py-1.5 text-xs font-semibold text-soft">
            Details
          </span>
        </button>
        <ToolMenu tool={getTool('land-measure')!} />
      </header>

      <div className="relative max-lg:h-[calc(100dvh-56px)] lg:min-h-0 lg:flex-1">
        {/* MapLibre's CSS sets position: relative on the map element, so size it from a wrapper. */}
        <div className="absolute inset-0">
          <div ref={containerRef} className="h-full w-full" />
        </div>

        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start gap-2 lg:inset-x-4 lg:top-4 lg:flex-wrap lg:gap-3">
          <form
            onSubmit={search}
            role="search"
            className="pointer-events-auto flex min-w-0 flex-1 flex-col gap-2 lg:flex-[0_1_420px]"
          >
            <div className="flex min-h-11 items-center gap-2 rounded-full bg-ink pr-1 pl-3.5 lg:min-h-12 lg:gap-2.5 lg:px-4">
              <SearchIcon size={18} className="text-muted" />
              <label htmlFor="place" className="sr-only">
                Search a place or paste coordinates
              </label>
              <input
                id="place"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search a place or coordinates"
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
          <div className="flex-1 max-lg:hidden" />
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
                className={`min-h-9 rounded-full px-3 text-[13px] font-semibold capitalize lg:min-h-10 lg:px-4 lg:text-sm ${mapStyle === s ? 'bg-paper text-ink' : 'text-soft'}`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div
          role="toolbar"
          aria-label="Drawing tools"
          className={`absolute left-3 flex flex-col gap-0.5 rounded-[18px] bg-ink p-1.5 max-lg:top-[64px] lg:top-1/2 lg:left-4 lg:-translate-y-1/2 lg:gap-1 lg:rounded-[22px] lg:p-2 ${walking ? 'max-lg:hidden' : ''}`}
        >
          <ToolButton label="Measure area" active={isArea} onClick={() => changeMode('area')}>
            <AreaIcon />
          </ToolButton>
          <ToolButton label="Measure distance" active={!isArea} onClick={() => changeMode('distance')}>
            <RulerIcon />
          </ToolButton>
          <ToolButton label="Crosshair mode" active={crosshair} onClick={() => setCrosshair((on) => !on)}>
            <CrosshairIcon />
          </ToolButton>
          <span className="mx-1.5 my-1 h-px bg-edge" />
          {/* On phones in crosshair mode, Undo sits next to "Add corner" instead. */}
          <div className={aiming ? 'max-lg:hidden' : ''}>
            <ToolButton label="Undo last point" onClick={undo} disabled={!points.length}>
              <UndoIcon />
            </ToolButton>
          </div>
          <ToolButton label="Clear" onClick={clear} disabled={!points.length}>
            <TrashIcon />
          </ToolButton>
          <ToolButton
            label={tracking ? 'Stop using my location' : 'Use my location'}
            active={tracking}
            onClick={toggleLocation}
          >
            <LocateIcon />
          </ToolButton>
          <ToolButton
            label="Walk the boundary with GPS"
            active={walking}
            onClick={() => (walking ? setWalking(false) : startWalking())}
          >
            <WalkIcon />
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

        {walking ? (
          <WalkPanel
            ref={walkPanelRef}
            fix={geo.fix}
            error={geo.error}
            isArea={isArea}
            pointCount={points.length}
            closed={shapeClosed}
            onMark={(p) => setPoints((prev) => [...prev, [p.lng, p.lat]])}
            onUndo={undo}
            onFinish={() => setClosed(true)}
            onExit={() => setWalking(false)}
          />
        ) : aiming ? (
          <div className="absolute inset-x-3 bottom-8 z-10 mx-auto flex max-w-[480px] flex-col gap-2 rounded-[22px] bg-ink p-2.5 shadow-2xl lg:bottom-9 lg:p-3">
            <p aria-live="polite" className="px-2 pt-0.5 text-center text-[13px] text-soft lg:text-sm">
              {crosshairHint}
            </p>
            <div className="flex gap-2">
              {points.length > 0 && (
                <button
                  type="button"
                  onClick={undo}
                  aria-label="Undo last point"
                  className="grid min-h-12 w-12 place-items-center rounded-full border border-edge-strong lg:hidden"
                >
                  <UndoIcon />
                </button>
              )}
              {shapeClosed && (
                <button
                  type="button"
                  onClick={() => setDetailsOpen(true)}
                  className="min-h-12 flex-1 rounded-full bg-paper text-base font-semibold text-ink lg:hidden"
                >
                  See details
                </button>
              )}
              {!shapeClosed && (
                <button
                  type="button"
                  onClick={addAtCrosshair}
                  className="min-h-12 flex-1 rounded-full bg-image text-base font-semibold text-ink lg:min-h-14 lg:text-lg"
                >
                  {isArea && aimNearFirst && points.length >= 3
                    ? 'Close shape'
                    : `Add ${isArea ? 'corner' : 'point'} ${String.fromCharCode(65 + (points.length % 26))}`}
                </button>
              )}
            </div>
          </div>
        ) : (
          <p
            aria-live="polite"
            className="absolute bottom-10 left-1/2 max-w-[calc(100%-32px)] -translate-x-1/2 rounded-full bg-ink px-5 py-3 text-center text-sm text-soft"
          >
            {hint}
          </p>
        )}

        {aiming && !shapeClosed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 z-[5] -translate-x-1/2 -translate-y-1/2"
          >
            <svg width="48" height="48" viewBox="0 0 48 48" className="block">
              <g strokeLinecap="round">
                <path d="M24 4v14M24 30v14M4 24h14M30 24h14" stroke="#0A0A0B" strokeWidth="5" />
                <path d="M24 4v14M24 30v14M4 24h14M30 24h14" stroke="#fff" strokeWidth="2.5" />
              </g>
              <circle cx="24" cy="24" r="2.5" fill="#fff" stroke="#0A0A0B" strokeWidth="1.5" />
            </svg>
            <span
              ref={aimLabelRef}
              className="absolute top-full left-1/2 mt-1 -translate-x-1/2 rounded-full bg-ink px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-paper empty:hidden"
            />
          </div>
        )}
      </div>

      {detailsOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setDetailsOpen(false)}
        />
      )}
      {/* Desktop: the side panel. Phones: a bottom sheet opened from the top bar. */}
      <aside
        role={compact ? 'dialog' : undefined}
        aria-modal={compact ? true : undefined}
        aria-label={compact ? 'Measurement details' : undefined}
        className={`flex w-full flex-col gap-5 border-line p-7 lg:w-[380px] lg:border-l max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-50 max-lg:max-h-[85dvh] max-lg:overflow-y-auto max-lg:rounded-t-[28px] max-lg:border-t max-lg:border-edge max-lg:bg-ink max-lg:p-5 max-lg:pb-[max(20px,env(safe-area-inset-bottom))] ${detailsOpen ? '' : 'max-lg:hidden'}`}
      >
        <div className="flex items-center justify-between lg:hidden">
          <h2 className="font-display text-xl font-extrabold tracking-[-0.03em]">Details</h2>
          <button
            type="button"
            onClick={() => setDetailsOpen(false)}
            aria-label="Close details"
            className="grid size-10 place-items-center rounded-full bg-surface"
          >
            <CloseIcon size={18} />
          </button>
        </div>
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

function meData(fix: { lng: number; lat: number; accuracy: number } | null): GeoJSON.FeatureCollection {
  if (!fix) return emptyFC
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [circleRing(fix.lng, fix.lat, Math.max(fix.accuracy, 1))] },
      },
    ],
  }
}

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
      className={`grid size-10 place-items-center rounded-xl disabled:opacity-35 lg:size-12 lg:rounded-[14px] ${active ? 'bg-image text-ink' : 'text-soft hover:bg-surface'}`}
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
