import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useSearchParams } from 'react-router'
import { FieldLabel, inputClass, SidePanel } from '../../components/ui'
import { DownloadIcon, FileIcon, LocateIcon, ShareIcon, TrashIcon } from '../../components/icons'
import { circleRing, signalQuality, useGeolocation, useWakeLock } from '../../lib/geolocation'
import { addHistory, getHistory, updateHistory } from '../../lib/history'
import { clearHandOff, peekHandOff } from '../../lib/handoff'
import { copyText, downloadBlob } from '../../lib/format'
import { formatLength, shapeThumbnail } from '../land-measure/geo'
import { qrMatrix, qrSvg } from '../qr-code/qr'
import {
  judgeReading,
  lengthM,
  notesNear,
  parseGPX,
  progressOn,
  routeFromHash,
  routeTitle,
  shareUrl,
  simplify,
  toGPX,
  trim,
  type LngLat,
  type Reading,
  type Route,
  type RouteNote,
} from './route'

setWorkerUrl(maplibreWorkerUrl)

type MapStyle = 'map' | 'satellite'
type View = 'start' | 'recording' | 'route' | 'following'

// Free, no API key. The street map is the default here: this tool is about roads.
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
const MAX_ZOOM: Record<MapStyle, number> = { map: 20, satellite: 18.49 }

const ROUTE_COLOR = '#F4B63F'
const TRIMMED_COLOR = '#A3A3A8'
const RECORD_COLOR = '#22B8A4'
const ME_COLOR = '#2F6BFF'

/** A follower further than this from the line (or than their GPS error) is told they're off the route. */
const OFF_ROUTE_M = 40
const ARRIVED_M = 25
/** Show a note as "coming up" this far ahead. */
const NOTE_AHEAD_M = 200
const MAX_TRIM_M = 1000

const DRAFT_KEY = 'allume:share-route:draft'

interface Draft {
  from: string
  points: LngLat[]
  notes: RouteNote[]
  last: Reading | null
  startedAt: number
}

/** What history keeps, so a route can be reopened (with its trim settings, if it's yours). */
interface Saved {
  route: Route
  own: boolean
  trimStart: number
  trimEnd: number
}

const emptyFC: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
const line = (coords: LngLat[]): GeoJSON.Feature => ({
  type: 'Feature',
  properties: {},
  geometry: { type: 'LineString', coordinates: coords },
})
const fc = (...lines: LngLat[][]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: lines.filter((l) => l.length > 1).map(line),
})

function readDraft(): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Draft | null
    return d && Array.isArray(d.points) ? d : null
  } catch {
    return null
  }
}
function writeDraft(d: Draft | null) {
  try {
    if (d) localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
    else localStorage.removeItem(DRAFT_KEY)
  } catch {
    // Storage full or blocked: the recording still works, it just won't survive a reload.
  }
}

function formatDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

const reverseRoute = (r: Route): Route => ({
  from: r.to,
  to: r.from,
  points: r.points.slice().reverse(),
  notes: r.notes,
})

/** Record the way you really go from a landmark to a place, and send it as a link others can follow. */
export default function ShareRoute() {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markers = useRef<Marker[]>([])
  const meMarker = useRef<Marker | null>(null)

  const [view, setView] = useState<View>('start')
  const [mapStyle, setMapStyle] = useState<MapStyle>('map')
  const [notice, setNotice] = useState<string | null>(null)

  // Recording
  const [draft, setDraft] = useState<Draft | null>(null)
  const [pendingDraft, setPendingDraft] = useState<Draft | null>(readDraft)
  const [fromName, setFromName] = useState('')
  const [noteText, setNoteText] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [awayMs, setAwayMs] = useState(0)

  // A finished route
  const [route, setRoute] = useState<Route | null>(null)
  const [own, setOwn] = useState(false)
  const [trimStart, setTrimStart] = useState(0)
  const [trimEnd, setTrimEnd] = useState(0)
  const [reversed, setReversed] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const savedId = useRef<string | null>(null)

  // Following
  const [following, setFollowing] = useState(true)
  const hintAlong = useRef<number | undefined>(undefined)

  const geo = useGeolocation(false)
  const fix = geo.fix
  useWakeLock(view === 'recording' || view === 'following')

  // ---- What's being shown ----

  /** The route as it will be shared: trimmed, with notes from trimmed-off parts dropped. */
  const shared = useMemo<Route | null>(() => {
    if (!route) return null
    if (!own || (!trimStart && !trimEnd)) return route
    const points = trim(route.points, trimStart, trimEnd)
    return { ...route, points, notes: notesNear(points, route.notes) }
  }, [route, own, trimStart, trimEnd])
  const active = useMemo(() => (shared && reversed ? reverseRoute(shared) : shared), [shared, reversed])
  const totalM = useMemo(() => (route ? lengthM(route.points) : 0), [route])
  const maxTrim = Math.max(0, Math.min(MAX_TRIM_M, Math.floor(totalM / 2 / 10) * 10 - 10))
  const url = useMemo(
    () => (shared ? shareUrl(typeof location !== 'undefined' ? location.origin : '', shared) : ''),
    [shared],
  )

  const progress = useMemo(() => {
    if (view !== 'following' || !active || !fix) return null
    return progressOn(active.points, [fix.lng, fix.lat], hintAlong.current)
  }, [view, active, fix])
  useEffect(() => {
    if (progress && progress.offRouteM < OFF_ROUTE_M * 2) hintAlong.current = progress.alongM
  }, [progress])
  const offRoute =
    progress !== null && fix !== null && progress.offRouteM > Math.max(OFF_ROUTE_M, fix.accuracy * 1.5)
  const arrived = progress !== null && !offRoute && progress.remainingM < ARRIVED_M

  /** Notes in route order, with how far along the route each is. */
  const notesAlong = useMemo(() => {
    if (!active) return []
    return active.notes
      .map((n) => ({ ...n, alongM: progressOn(active.points, n.at).alongM }))
      .sort((a, b) => a.alongM - b.alongM)
  }, [active])
  const nextNote =
    progress && !offRoute
      ? notesAlong.find((n) => n.alongM >= progress.alongM - 15 && n.alongM - progress.alongM <= NOTE_AHEAD_M)
      : undefined

  // Buzz once when someone drifts off the route.
  const wasOff = useRef(false)
  useEffect(() => {
    if (offRoute && !wasOff.current) navigator.vibrate?.(300)
    wasOff.current = offRoute
  }, [offRoute])

  // ---- The map ----

  const live = useRef({ view, draft, shared, active, route, own, fix, progress, offRoute })
  useEffect(() => {
    live.current = { view, draft, shared, active, route, own, fix, progress, offRoute }
  })

  const syncData = useRef(() => {})
  syncData.current = () => {
    const map = mapRef.current
    if (!map) return
    const set = (id: string, data: GeoJSON.FeatureCollection) =>
      (map.getSource(id) as GeoJSONSource | undefined)?.setData(data)
    const {
      view: v,
      draft: d,
      active: a,
      route: r,
      own: o,
      fix: f,
      progress: p,
      offRoute: off,
    } = live.current
    const showRoute = v === 'route' || v === 'following'
    set('route', showRoute && a ? fc(a.points) : emptyFC)
    // Your own route: show the trimmed-off ends faintly, so you can see what won't be shared.
    set('trimmed', v === 'route' && o && r ? fc(r.points) : emptyFC)
    set('recording', v === 'recording' && d ? fc(d.points) : emptyFC)
    set(
      'me',
      f
        ? {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'Polygon',
                  coordinates: [circleRing(f.lng, f.lat, Math.max(f.accuracy, 1))],
                },
              },
            ],
          }
        : emptyFC,
    )
    set('guide', v === 'following' && off && p && f ? fc([[f.lng, f.lat], p.nearest]) : emptyFC)
  }

  useEffect(() => {
    if (!containerRef.current) return
    const map = new MapLibreMap({
      container: containerRef.current,
      style: STYLES.map,
      center: [8.6753, 9.082], // Nigeria
      zoom: 5,
      maxZoom: MAX_ZOOM.map,
      attributionControl: { compact: true },
    })
    map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right')
    map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left')
    mapRef.current = map
    const addLine = (source: string, id: string, paint: Record<string, unknown>) =>
      map.addLayer({
        id,
        type: 'line',
        source,
        paint,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
      } as Parameters<typeof map.addLayer>[0])

    map.on('style.load', () => {
      for (const id of ['trimmed', 'route', 'recording', 'me', 'guide'])
        if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: emptyFC })
      if (!map.getLayer('trimmed-line'))
        addLine('trimmed', 'trimmed-line', {
          'line-color': TRIMMED_COLOR,
          'line-width': 3,
          'line-dasharray': [1, 2],
        })
      if (!map.getLayer('route-casing'))
        addLine('route', 'route-casing', { 'line-color': '#0A0A0B', 'line-width': 9, 'line-opacity': 0.8 })
      if (!map.getLayer('route-line'))
        addLine('route', 'route-line', { 'line-color': ROUTE_COLOR, 'line-width': 5 })
      if (!map.getLayer('recording-line'))
        addLine('recording', 'recording-line', { 'line-color': RECORD_COLOR, 'line-width': 5 })
      if (!map.getLayer('guide-line'))
        addLine('guide', 'guide-line', { 'line-color': ME_COLOR, 'line-width': 3, 'line-dasharray': [2, 2] })
      if (!map.getLayer('me-accuracy'))
        map.addLayer({
          id: 'me-accuracy',
          type: 'fill',
          source: 'me',
          paint: { 'fill-color': ME_COLOR, 'fill-opacity': 0.15 },
        })
      syncData.current()
    })
    // Dragging the map stops it following you, until "Re-centre".
    map.on('dragstart', () => setFollowing(false))
    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    syncData.current()
  }, [view, draft, shared, active, route, own, fix, progress, offRoute])

  const appliedStyle = useRef<MapStyle>('map')
  useEffect(() => {
    const map = mapRef.current
    if (!map || appliedStyle.current === mapStyle) return
    appliedStyle.current = mapStyle
    map.setMaxZoom(MAX_ZOOM[mapStyle])
    map.setStyle(STYLES[mapStyle])
  }, [mapStyle])

  // Your position: a blue dot.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!fix) {
      meMarker.current?.remove()
      meMarker.current = null
      return
    }
    if (!meMarker.current) {
      const el = document.createElement('div')
      el.className = 'me-dot'
      meMarker.current = new Marker({ element: el }).setLngLat([fix.lng, fix.lat]).addTo(map)
    } else meMarker.current.setLngLat([fix.lng, fix.lat])
  }, [fix])

  // Start, end and note pins.
  const pinRoute = view === 'route' || view === 'following' ? active : null
  const draftNotes = draft?.notes
  const pinNotes = useMemo(
    () => (view === 'recording' ? (draftNotes ?? []) : pinRoute ? notesAlong : []),
    [view, draftNotes, pinRoute, notesAlong],
  )
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    markers.current.forEach((m) => m.remove())
    const pin = (at: LngLat, kind: string, label: string, popup: string) => {
      const el = document.createElement('button')
      el.type = 'button'
      el.className = 'route-pin'
      el.dataset.kind = kind
      el.textContent = label
      el.setAttribute('aria-label', popup)
      return new Marker({ element: el })
        .setLngLat(at)
        .setPopup(new Popup({ offset: 16, closeButton: false }).setText(popup))
        .addTo(map)
    }
    const list: Marker[] = []
    if (pinRoute && pinRoute.points.length > 1) {
      list.push(pin(pinRoute.points[0]!, 'start', 'A', `Start: ${pinRoute.from || 'Start'}`))
      list.push(pin(pinRoute.points.at(-1)!, 'end', 'B', `Destination: ${pinRoute.to || 'Destination'}`))
    }
    pinNotes.forEach((n, i) => list.push(pin(n.at, 'note', String(i + 1), n.text)))
    markers.current = list
  }, [pinRoute, pinNotes])

  const fitRoute = (points: LngLat[]) => {
    const map = mapRef.current
    if (!map || !points.length) return
    let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const [x, y] of points) {
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
    map.fitBounds(
      [
        [minX, minY],
        [maxX, maxY],
      ],
      { padding: 60, maxZoom: 17, duration: 600 },
    )
  }

  // Keep you in view while recording or following, unless you've dragged the map away.
  const centred = useRef(false)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !fix || !following || (view !== 'recording' && view !== 'following')) return
    if (!centred.current) {
      centred.current = true
      map.jumpTo({ center: [fix.lng, fix.lat], zoom: Math.max(map.getZoom(), 17) })
    } else map.easeTo({ center: [fix.lng, fix.lat], duration: 600 })
  }, [fix, following, view])

  // ---- Opening routes: from a link, from history, from a GPX file ----

  const openRoute = (
    r: Route,
    opts: { own: boolean; trimStart?: number; trimEnd?: number; historyId?: string },
  ) => {
    setRoute(r)
    setOwn(opts.own)
    setTrimStart(opts.trimStart ?? 0)
    setTrimEnd(opts.trimEnd ?? 0)
    setReversed(false)
    setShowQr(false)
    setNotice(null)
    savedId.current = opts.historyId ?? null
    setView('route')
    fitRoute(r.points)
  }
  const openRouteRef = useRef(openRoute)
  openRouteRef.current = openRoute

  useEffect(() => {
    const fromHash = () => {
      const r = routeFromHash(location.hash)
      if (r) openRouteRef.current(r, { own: false })
      else if (/[#&]r=/.test(location.hash))
        setNotice('This route link is incomplete or damaged. Ask for it to be sent again.')
    }
    // Wait for the map so the route can be framed.
    const map = mapRef.current
    if (map?.loaded()) fromHash()
    else map?.once('load', fromHash)
    window.addEventListener('hashchange', fromHash)
    return () => window.removeEventListener('hashchange', fromHash)
  }, [])

  const [searchParams] = useSearchParams()
  const historyId = searchParams.get('history')
  useEffect(() => {
    if (!historyId) return
    let alive = true
    getHistory(historyId)
      .then((entry) => {
        const data = entry?.data as Saved | undefined
        if (!alive || !data?.route?.points?.length) return
        const open = () =>
          openRouteRef.current(data.route, {
            own: data.own,
            trimStart: data.trimStart,
            trimEnd: data.trimEnd,
            historyId: entry!.id,
          })
        const map = mapRef.current
        if (map?.loaded()) open()
        else map?.once('load', open)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [historyId])

  async function openGpxFile(file: File) {
    const r = parseGPX(await file.text(), file.name)
    if (r) openRoute(r, { own: true })
    else setNotice('No route found in that file. It needs a track or route in GPX format.')
  }
  function openGpx(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) void openGpxFile(file)
  }
  const openGpxRef = useRef(openGpxFile)
  openGpxRef.current = openGpxFile

  // A GPX file dropped on the home page. Read in an initializer, so it survives effects running twice.
  const [incoming] = useState(() => peekHandOff('share-route'))
  useEffect(() => {
    clearHandOff('share-route')
    if (!incoming) return
    const map = mapRef.current
    const open = () => void openGpxRef.current(incoming)
    if (map?.loaded()) open()
    else map?.once('load', open)
  }, [incoming])

  // Save routes to history, quietly, a moment after the last change.
  useEffect(() => {
    if (view !== 'route' || !route || !shared) return
    const timer = setTimeout(() => {
      const entry = {
        toolId: 'share-route',
        title: routeTitle(shared),
        detail: `${formatLength(lengthM(shared.points))} · ${own ? 'recorded by you' : 'shared with you'}`,
        thumb: shapeThumbnail(shared.points, false),
        data: { route, own, trimStart, trimEnd } satisfies Saved,
      }
      const id = savedId.current
      const save = id
        ? updateHistory(id, entry).then((ok) => (ok ? id : addHistory(entry)))
        : addHistory(entry)
      save.then((newId) => (savedId.current = newId)).catch(() => {})
    }, 800)
    return () => clearTimeout(timer)
  }, [view, route, shared, own, trimStart, trimEnd])

  // ---- Recording ----

  // Each new GPS reading: keep it if it's precise and actually moved. (Done while rendering, when the
  // reading changes, rather than in an effect, so the line updates in the same render.)
  const [seenFix, setSeenFix] = useState(fix)
  if (fix !== seenFix) {
    setSeenFix(fix)
    if (view === 'recording' && fix && draft) {
      const reading: Reading = { lng: fix.lng, lat: fix.lat, accuracy: fix.accuracy, time: fix.time }
      if (judgeReading(draft.last, reading) === 'keep')
        setDraft({ ...draft, points: [...draft.points, [fix.lng, fix.lat]], last: reading })
    }
  }
  // Save the recording as it grows, so a reload or crash doesn't lose it.
  useEffect(() => {
    if (view === 'recording' && draft) writeDraft(draft)
  }, [view, draft])

  // A ticking clock, and noticing time spent in the background (where browsers pause GPS).
  useEffect(() => {
    if (view !== 'recording') return
    const tick = setInterval(() => setNow(Date.now()), 1000)
    let hiddenAt: number | null = null
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else if (hiddenAt) {
        const gap = Date.now() - hiddenAt
        hiddenAt = null
        if (gap > 15_000) setAwayMs((a) => a + gap)
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(tick)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [view])

  function startRecording(resume?: Draft) {
    const d: Draft = resume ?? {
      from: fromName.trim(),
      points: [],
      notes: [],
      last: null,
      startedAt: Date.now(),
    }
    // A resumed recording's last reading is old: don't let it make the next one look like a jump.
    if (resume?.last) d.last = { ...resume.last, time: 0 }
    setDraft(d)
    writeDraft(d)
    setPendingDraft(null)
    setAwayMs(0)
    setNotice(null)
    setFollowing(true)
    centred.current = false
    history.replaceState(null, '', location.pathname)
    setView('recording')
    geo.start()
  }

  function addNote() {
    const text = noteText.trim()
    if (!text || !draft) return
    const at: LngLat | undefined = fix ? [fix.lng, fix.lat] : draft.points.at(-1)
    if (!at) return
    setDraft({ ...draft, notes: [...draft.notes, { at, text }] })
    setNoteText('')
  }

  function finishRecording() {
    if (!draft || draft.points.length < 2) return
    writeDraft(null)
    geo.stop()
    const r: Route = { from: draft.from, to: '', points: simplify(draft.points), notes: draft.notes }
    setDraft(null)
    openRoute(r, { own: true })
  }

  function discardRecording() {
    if (draft && draft.points.length > 5 && !confirm('Throw away this recording?')) return
    writeDraft(null)
    setDraft(null)
    geo.stop()
    setView('start')
  }

  // ---- Following ----

  function startFollowing() {
    hintAlong.current = undefined
    centred.current = false
    setFollowing(true)
    setView('following')
    geo.start()
  }
  function stopFollowing() {
    geo.stop()
    setView('route')
    if (active) fitRoute(active.points)
  }

  function recentre() {
    setFollowing(true)
    if (fix)
      mapRef.current?.easeTo({ center: [fix.lng, fix.lat], zoom: Math.max(mapRef.current.getZoom(), 17) })
    else geo.start()
  }

  // ---- Sharing ----

  const shareText = shared ? `Follow my route: ${routeTitle(shared)}` : ''
  async function share() {
    if (!shared) return
    if (navigator.share) {
      try {
        await navigator.share({ title: routeTitle(shared), text: shareText, url })
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
      }
    }
    await copy()
  }
  async function copy() {
    if (await copyText(url)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } else setNotice('Couldn’t copy. Press and hold the link below to copy it.')
  }
  const qr = useMemo(() => {
    if (!showQr || !url) return null
    try {
      return qrSvg(qrMatrix(url, 'L'), { fg: '#0a0a0b', bg: '#ffffff', margin: 4 })
    } catch {
      return 'too-long'
    }
  }, [showQr, url])

  function newRoute() {
    history.replaceState(null, '', location.pathname)
    geo.stop()
    setRoute(null)
    setView('start')
  }

  const updateRoute = (changes: Partial<Route>) => route && setRoute({ ...route, ...changes })
  const removeNote = (note: RouteNote) =>
    route && updateRoute({ notes: route.notes.filter((n) => n.at !== note.at) })
  const leftOffNotes = own && route && shared ? route.notes.length - shared.notes.length : 0

  // ---- Layout ----

  const recordedM = draft ? lengthM(draft.points) : 0
  const quality = fix ? signalQuality(fix.accuracy) : null
  const primary =
    'flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-paper px-6 font-semibold text-ink disabled:opacity-40'
  const secondary =
    'flex min-h-11 items-center justify-center gap-2 rounded-full border border-edge-strong px-4 text-sm font-semibold hover:border-soft'

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="relative h-[58dvh] shrink-0 lg:h-auto lg:min-h-0 lg:flex-1">
        <div className="absolute inset-0">
          <div ref={containerRef} className="h-full w-full" />
        </div>

        {/* Live numbers over the map while moving, so the phone can stay on the map. */}
        {(view === 'recording' || view === 'following') && (
          <div className="pointer-events-none absolute inset-x-3 top-3 flex justify-center">
            <div
              role="status"
              className={`rounded-2xl px-4 py-2.5 text-center shadow-xl ${
                view === 'following' && offRoute
                  ? 'bg-pdf text-white'
                  : view === 'following' && arrived
                    ? 'bg-maps text-ink'
                    : 'bg-ink text-paper'
              }`}
            >
              {view === 'recording' ? (
                <p className="font-display text-xl font-extrabold">
                  <span className="mr-2 inline-block size-2.5 animate-pulse rounded-full bg-pdf align-middle" />
                  {formatLength(recordedM)} · {draft ? formatDuration(now - draft.startedAt) : ''}
                </p>
              ) : !fix ? (
                <p className="font-semibold">Finding your location…</p>
              ) : arrived ? (
                <p className="font-display text-xl font-extrabold">You’ve arrived</p>
              ) : offRoute ? (
                <p className="font-semibold">
                  Off the route by {formatLength(progress!.offRouteM)}. Follow the blue dashes back.
                </p>
              ) : (
                <>
                  <p className="font-display text-xl font-extrabold">
                    {formatLength(progress!.remainingM)} to go
                  </p>
                  {nextNote && (
                    <p className="text-sm font-semibold text-image">
                      {nextNote.alongM - progress!.alongM > 15
                        ? `In ${formatLength(nextNote.alongM - progress!.alongM)}: `
                        : 'Here: '}
                      {nextNote.text}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        <div className="absolute right-3 bottom-32 flex flex-col items-end gap-2 lg:right-4">
          <div className="flex gap-1 rounded-full bg-ink p-1" role="group" aria-label="Map style">
            {(['map', 'satellite'] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={mapStyle === s}
                onClick={() => setMapStyle(s)}
                className={`min-h-9 rounded-full px-3 text-xs font-semibold capitalize ${mapStyle === s ? 'bg-paper text-ink' : 'text-soft'}`}
              >
                {s}
              </button>
            ))}
          </div>
          {(view === 'recording' || view === 'following') && !following && (
            <button
              type="button"
              onClick={recentre}
              className="flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold"
            >
              <LocateIcon size={18} /> Re-centre
            </button>
          )}
        </div>
      </div>

      <SidePanel title="Share a route">
        {notice && (
          <p role="alert" className="rounded-2xl border border-pdf/50 bg-pdf/10 px-4 py-3 text-sm">
            {notice}
          </p>
        )}

        {view === 'start' && (
          <>
            <div>
              <p className="display text-[26px] leading-tight font-extrabold tracking-[-0.03em] lg:hidden">
                Show people the way you really go.
              </p>
              <p className="mt-2 text-[15px] text-soft">
                Map apps sometimes send visitors down bad roads. Record the route you trust, from a place
                people know to your door, and send it as a link. They follow your line on the map, with their
                own GPS.
              </p>
            </div>

            {pendingDraft && pendingDraft.points.length > 0 && (
              <div className="rounded-2xl border border-edge bg-surface p-4">
                <p className="font-semibold">Unfinished recording</p>
                <p className="mt-1 text-sm text-muted">
                  {formatLength(lengthM(pendingDraft.points))} recorded
                  {pendingDraft.from ? ` from ${pendingDraft.from}` : ''}.
                </p>
                <div className="mt-3 flex gap-2">
                  <button type="button" className={secondary} onClick={() => startRecording(pendingDraft)}>
                    Continue recording
                  </button>
                  <button
                    type="button"
                    className={secondary}
                    onClick={() => {
                      writeDraft(null)
                      setPendingDraft(null)
                    }}
                  >
                    Discard
                  </button>
                </div>
              </div>
            )}

            <div>
              <FieldLabel htmlFor="route-from">Starting point (a place people know)</FieldLabel>
              <input
                id="route-from"
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                placeholder="e.g. Shoprite, Lekki roundabout"
                className={inputClass}
              />
            </div>
            <button type="button" className={primary} onClick={() => startRecording()}>
              <span className="size-3 rounded-full bg-pdf" /> Start recording
            </button>
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm text-muted">
              <li>Go to the starting point and tap Start.</li>
              <li>Drive or walk to your destination. Keep Allume open with the screen on.</li>
              <li>Add notes like “turn at the blue gate” as you go.</li>
              <li>Tap Finish, then share the link.</li>
            </ol>
            <label className={`${secondary} cursor-pointer`}>
              <FileIcon size={18} /> Open a GPX file
              <input type="file" accept=".gpx,application/gpx+xml" className="sr-only" onChange={openGpx} />
            </label>
          </>
        )}

        {view === 'recording' && draft && (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              <Stat label="Distance" value={formatLength(recordedM)} />
              <Stat label="Time" value={formatDuration(now - draft.startedAt)} />
              <Stat
                label="GPS"
                value={fix ? `±${Math.round(fix.accuracy)} m` : '—'}
                tone={quality === 'good' ? 'text-maps' : quality === 'fair' ? 'text-image' : 'text-pdf'}
              />
            </div>
            {geo.error && <p className="text-sm text-image">{geo.error}</p>}
            {!fix && !geo.error && <p className="text-sm text-muted">Waiting for your location…</p>}
            {fix && fix.accuracy > 35 && (
              <p className="text-sm text-image">
                Weak GPS signal: those readings are skipped until it improves.
              </p>
            )}
            {awayMs > 0 && (
              <p className="rounded-2xl border border-image/50 bg-image/10 px-4 py-3 text-sm">
                Allume was in the background for {formatDuration(awayMs)}. Phones pause GPS then, so that part
                may be a straight line. Keep Allume open with the screen on.
              </p>
            )}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                addNote()
              }}
            >
              <label htmlFor="route-note" className="sr-only">
                Note at this spot
              </label>
              <input
                id="route-note"
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Note here, e.g. turn at the blue gate"
                className={inputClass}
              />
              <button type="submit" className={secondary} disabled={!noteText.trim()}>
                Add
              </button>
            </form>
            {draft.notes.length > 0 && <NoteList notes={draft.notes} />}
            <button
              type="button"
              className={primary}
              onClick={finishRecording}
              disabled={draft.points.length < 2}
            >
              Finish
            </button>
            <button type="button" className={`${secondary} text-pdf`} onClick={discardRecording}>
              <TrashIcon size={18} /> Discard recording
            </button>
          </>
        )}

        {view === 'route' && route && shared && (
          <>
            {own ? (
              <div className="flex flex-col gap-4">
                <div>
                  <FieldLabel htmlFor="route-from-2">From</FieldLabel>
                  <input
                    id="route-from-2"
                    value={route.from}
                    onChange={(e) => updateRoute({ from: e.target.value })}
                    placeholder="A place people know"
                    className={inputClass}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="route-to">To</FieldLabel>
                  <input
                    id="route-to"
                    value={route.to}
                    onChange={(e) => updateRoute({ to: e.target.value })}
                    placeholder="e.g. Ada’s house"
                    className={inputClass}
                  />
                </div>
              </div>
            ) : (
              <div>
                <p className="text-[13px] font-semibold text-muted">Route shared with you</p>
                <p className="mt-1 font-display text-2xl font-extrabold tracking-[-0.02em]">
                  {routeTitle(active ?? shared)}
                </p>
              </div>
            )}
            <p className="text-sm text-muted">
              {formatLength(lengthM(shared.points))}
              {shared.notes.length
                ? ` · ${shared.notes.length} note${shared.notes.length > 1 ? 's' : ''}`
                : ''}
            </p>

            <div className="flex flex-col gap-2">
              <button type="button" className={primary} onClick={startFollowing}>
                <LocateIcon size={18} /> Follow this route
              </button>
              <label className="flex items-center gap-2 text-sm text-soft">
                <input type="checkbox" checked={reversed} onChange={(e) => setReversed(e.target.checked)} />
                Going the other way (from {shared.to || 'the destination'} back to{' '}
                {shared.from || 'the start'})
              </label>
            </div>

            {own && maxTrim > 0 && (
              <div className="flex flex-col gap-3 rounded-2xl border border-edge p-4">
                <p className="text-sm text-soft">
                  The link shows exactly where the route ends. To keep your gate private, stop it a little
                  before.
                </p>
                <RangeField
                  id="trim-end"
                  label="Leave off the end"
                  value={Math.min(trimEnd, maxTrim)}
                  max={maxTrim}
                  onChange={setTrimEnd}
                />
                <RangeField
                  id="trim-start"
                  label="Leave off the start"
                  value={Math.min(trimStart, maxTrim)}
                  max={maxTrim}
                  onChange={setTrimStart}
                />
              </div>
            )}

            {notesAlong.length > 0 && <NoteList notes={notesAlong} onRemove={own ? removeNote : undefined} />}
            {leftOffNotes > 0 && (
              <p className="text-sm text-muted">
                {leftOffNotes} note{leftOffNotes > 1 ? 's are' : ' is'} on the part you left off, so{' '}
                {leftOffNotes > 1 ? 'they won’t' : 'it won’t'} be shared.
              </p>
            )}

            <div className="flex flex-col gap-2">
              <FieldLabel>Send it</FieldLabel>
              <button type="button" className={primary} onClick={() => void share()}>
                <ShareIcon size={18} /> {copied ? 'Link copied' : 'Share link'}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <a
                  className={secondary}
                  href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  WhatsApp
                </a>
                <button type="button" className={secondary} onClick={() => void copy()}>
                  {copied ? 'Copied' : 'Copy link'}
                </button>
                <button type="button" className={secondary} onClick={() => setShowQr((s) => !s)}>
                  {showQr ? 'Hide QR code' : 'QR code'}
                </button>
                <button
                  type="button"
                  className={secondary}
                  onClick={() =>
                    downloadBlob(
                      new Blob([toGPX(shared)], { type: 'application/gpx+xml' }),
                      `${
                        routeTitle(shared)
                          .replace(/[^\w-]+/g, '-')
                          .replace(/^-|-$/g, '') || 'route'
                      }.gpx`,
                    )
                  }
                >
                  <DownloadIcon size={16} /> GPX
                </button>
              </div>
              {qr === 'too-long' ? (
                <p className="text-sm text-muted">
                  This route is too long for a QR code. Share the link instead.
                </p>
              ) : qr ? (
                <img
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr)}`}
                  alt="QR code for the route link"
                  className="mx-auto w-full max-w-[280px] rounded-xl [image-rendering:pixelated]"
                />
              ) : null}
              <p className="text-xs text-muted">
                The whole route is inside the link, so it isn’t stored on any server. Anyone with the link can
                see the route, so send it only to people you trust.
              </p>
            </div>

            <button type="button" className={secondary} onClick={newRoute}>
              Record a new route
            </button>
          </>
        )}

        {view === 'following' && active && (
          <>
            <p className="font-display text-2xl font-extrabold tracking-[-0.02em]">{routeTitle(active)}</p>
            {progress && (
              <div>
                <div className="h-2 overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full rounded-full bg-maps"
                    style={{
                      width: `${Math.min(100, (progress.alongM / Math.max(progress.totalM, 1)) * 100)}%`,
                    }}
                  />
                </div>
                <p className="mt-2 text-sm text-muted">
                  {formatLength(progress.alongM)} of {formatLength(progress.totalM)}
                </p>
              </div>
            )}
            {geo.error && <p className="text-sm text-image">{geo.error}</p>}
            {notesAlong.length > 0 && <NoteList notes={notesAlong} />}
            <p className="text-xs text-muted">
              Keep Allume open with the screen on while you follow the route.
            </p>
            <button type="button" className={primary} onClick={stopFollowing}>
              Stop following
            </button>
          </>
        )}
      </SidePanel>
    </div>
  )
}

function Stat({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-2xl bg-surface px-2 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 font-display text-lg font-extrabold ${tone}`}>{value}</p>
    </div>
  )
}

function RangeField({
  id,
  label,
  value,
  max,
  onChange,
}: {
  id: string
  label: string
  value: number
  max: number
  onChange: (v: number) => void
}) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <label htmlFor={id} className="font-semibold text-soft">
          {label}
        </label>
        <span className="text-muted">{value ? formatLength(value) : 'Nothing'}</span>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={max}
        step={10}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--color-image)]"
      />
    </div>
  )
}

function NoteList({ notes, onRemove }: { notes: RouteNote[]; onRemove?: (note: RouteNote) => void }) {
  return (
    <div>
      <FieldLabel>Notes</FieldLabel>
      <ol className="flex flex-col gap-2">
        {notes.map((n, i) => (
          <li key={i} className="flex items-start gap-3 text-sm">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-paper text-xs font-extrabold text-ink">
              {i + 1}
            </span>
            <span className="min-w-0 flex-1 pt-0.5">{n.text}</span>
            {onRemove && (
              <button
                type="button"
                aria-label={`Remove note: ${n.text}`}
                onClick={() => onRemove(n)}
                className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-surface"
              >
                <TrashIcon size={16} />
              </button>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}
