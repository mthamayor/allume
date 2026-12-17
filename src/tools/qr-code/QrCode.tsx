import { useMemo, useState } from 'react'
import { FieldLabel, inputClass, Pill, SidePanel } from '../../components/ui'
import { downloadBlob } from '../../lib/format'
import {
  contrastRatio,
  drawQr,
  ECC_LEVELS,
  isInverted,
  qrMatrix,
  qrSvg,
  wifiPayload,
  type Ecc,
  type WifiSecurity,
} from './qr'

type Mode = 'text' | 'wifi'
const PNG_SIZES = [512, 1024, 2048]

/** Make a QR code from a link, text or Wi-Fi details. Drawn on the device; nothing is sent anywhere. */
export default function QrCode() {
  const [mode, setMode] = useState<Mode>('text')
  const [text, setText] = useState('')
  const [wifi, setWifi] = useState({ ssid: '', password: '', security: 'WPA' as WifiSecurity, hidden: false })
  const [ecc, setEcc] = useState<Ecc>('M')
  const [fg, setFg] = useState('#0a0a0b')
  const [bg, setBg] = useState('#ffffff')
  const [pngSize, setPngSize] = useState(1024)

  const payload = mode === 'text' ? text.trim() : wifi.ssid ? wifiPayload(wifi) : ''
  const qr = useMemo(() => {
    if (!payload) return null
    try {
      return { matrix: qrMatrix(payload, ecc) }
    } catch {
      return { error: 'That’s too much text for a QR code. Shorten it, or lower the error correction.' }
    }
  }, [payload, ecc])
  const matrix = qr && 'matrix' in qr ? qr.matrix : null
  const svg = matrix ? qrSvg(matrix, { fg, bg, margin: 4 }) : null

  const contrast = contrastRatio(fg, bg)
  const warning =
    contrast < 3
      ? 'These colours are too close: many phones won’t be able to scan it.'
      : isInverted(fg, bg)
        ? 'Light codes on a dark background don’t scan on some phones. Dark on light is safest.'
        : null

  const name = mode === 'wifi' ? `wifi-${wifi.ssid || 'network'}` : 'qr-code'
  const downloadPng = () => {
    if (!matrix) return
    const canvas = document.createElement('canvas')
    drawQr(canvas, matrix, { fg, bg, margin: 4, size: pngSize })
    canvas.toBlob((b) => b && downloadBlob(b, `${name}.png`), 'image/png')
  }

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-4 p-4 md:p-8">
        <div className="grid aspect-square w-full max-w-[420px] place-items-center rounded-[28px] bg-surface p-6">
          {svg ? (
            <img
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
              alt={
                mode === 'wifi' ? `QR code to join the Wi-Fi network ${wifi.ssid}` : `QR code for: ${payload}`
              }
              className="w-full rounded-xl [image-rendering:pixelated]"
            />
          ) : (
            <p className="max-w-[240px] text-center text-muted">
              {qr && 'error' in qr ? qr.error : 'Your QR code will appear here as you type.'}
            </p>
          )}
        </div>
        {matrix && (
          <p className="text-[13px] text-muted">
            {matrix.length} × {matrix.length} modules · scan it with your phone camera to check
          </p>
        )}
      </div>

      <SidePanel title="QR code">
        <div className="flex gap-2" role="group" aria-label="What the code holds">
          <Pill selected={mode === 'text'} onClick={() => setMode('text')}>
            Link or text
          </Pill>
          <Pill selected={mode === 'wifi'} onClick={() => setMode('wifi')}>
            Wi‑Fi
          </Pill>
        </div>

        {mode === 'text' ? (
          <div>
            <FieldLabel htmlFor="qr-text">Link or text</FieldLabel>
            <textarea
              id="qr-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              placeholder="https://example.com"
              className={`${inputClass} resize-y py-3`}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div>
              <FieldLabel htmlFor="ssid">Network name</FieldLabel>
              <input
                id="ssid"
                value={wifi.ssid}
                onChange={(e) => setWifi({ ...wifi, ssid: e.target.value })}
                autoCapitalize="off"
                className={inputClass}
              />
            </div>
            <div>
              <FieldLabel id="security">Security</FieldLabel>
              <div className="flex gap-2" role="group" aria-labelledby="security">
                {(
                  [
                    ['WPA', 'WPA/WPA2'],
                    ['WEP', 'WEP'],
                    ['nopass', 'None'],
                  ] as const
                ).map(([id, label]) => (
                  <Pill
                    key={id}
                    selected={wifi.security === id}
                    onClick={() => setWifi({ ...wifi, security: id })}
                  >
                    {label}
                  </Pill>
                ))}
              </div>
            </div>
            {wifi.security !== 'nopass' && (
              <div>
                <FieldLabel htmlFor="wifi-pass">Password</FieldLabel>
                <input
                  id="wifi-pass"
                  value={wifi.password}
                  onChange={(e) => setWifi({ ...wifi, password: e.target.value })}
                  autoCapitalize="off"
                  autoCorrect="off"
                  className={inputClass}
                />
              </div>
            )}
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={wifi.hidden}
                onChange={(e) => setWifi({ ...wifi, hidden: e.target.checked })}
                className="size-5 accent-[var(--color-text)]"
              />
              Hidden network
            </label>
          </div>
        )}

        <div>
          <FieldLabel id="ecc">Error correction</FieldLabel>
          <div className="grid grid-cols-4 gap-2" role="group" aria-labelledby="ecc">
            {ECC_LEVELS.map((l) => (
              <Pill key={l.id} selected={ecc === l.id} onClick={() => setEcc(l.id)}>
                {l.label}
              </Pill>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-muted">
            {ECC_LEVELS.find((l) => l.id === ecc)!.detail}. Higher still scans when part of the code is
            covered or worn, but makes it denser.
          </p>
        </div>

        <div className="flex gap-4">
          <ColourField label="Code colour" value={fg} onChange={setFg} />
          <ColourField label="Background" value={bg} onChange={setBg} />
        </div>
        {warning && (
          <p role="alert" className="-mt-2 text-[13px] text-image">
            {warning}
          </p>
        )}

        <div>
          <FieldLabel id="png-size">PNG size</FieldLabel>
          <div className="flex gap-2" role="group" aria-labelledby="png-size">
            {PNG_SIZES.map((s) => (
              <Pill key={s} selected={pngSize === s} onClick={() => setPngSize(s)}>
                {s}px
              </Pill>
            ))}
          </div>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={!matrix}
            onClick={downloadPng}
            className="min-h-14 flex-1 rounded-full bg-text font-semibold text-ink disabled:opacity-50"
          >
            Download PNG
          </button>
          <button
            type="button"
            disabled={!svg}
            onClick={() => svg && downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${name}.svg`)}
            className="min-h-14 rounded-full border border-edge-strong px-5 font-semibold disabled:opacity-50"
          >
            SVG
          </button>
        </div>
        <p className="mt-auto text-[13px] text-muted">
          Made on your device. QR codes made here never expire and don’t track scans.
        </p>
      </SidePanel>
    </div>
  )
}

function ColourField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (v: string) => void
}) {
  const id = label.toLowerCase().replace(/\s/g, '-')
  return (
    <div className="flex-1">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex min-h-11 items-center gap-2.5 rounded-xl border border-edge bg-surface px-2">
        <input
          id={id}
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="size-8 cursor-pointer rounded-lg border-0 bg-transparent p-0"
        />
        <span className="font-mono text-sm uppercase">{value}</span>
      </div>
    </div>
  )
}
