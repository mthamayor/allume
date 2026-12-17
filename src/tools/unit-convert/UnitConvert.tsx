import { useEffect, useState } from 'react'
import { Pill } from '../../components/ui'
import { copyText } from '../../lib/format'
import { convert, formatValue, getKind, KINDS, parseValue } from './units'

const PREF = 'allume:units'

function loadPref(): { kind: string; unit: string } {
  try {
    const p = JSON.parse(localStorage.getItem(PREF) ?? '') as { kind: string; unit: string }
    if (getKind(p.kind).units.some((u) => u.id === p.unit)) return p
  } catch {
    // First visit, or storage unavailable.
  }
  return { kind: 'length', unit: getKind('length').defaultUnit }
}

/** Type a value once and see it in every unit of that kind. Remembers the last kind and unit used. */
export default function UnitConvert() {
  const [pref, setPref] = useState(loadPref)
  const [text, setText] = useState('1')
  const [copied, setCopied] = useState<string | null>(null)
  const kind = getKind(pref.kind)
  const from = kind.units.find((u) => u.id === pref.unit) ?? kind.units[0]!
  const value = parseValue(text)

  useEffect(() => {
    try {
      localStorage.setItem(PREF, JSON.stringify(pref))
    } catch {
      // Not remembered; fine.
    }
  }, [pref])

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(null), 1500)
    return () => clearTimeout(t)
  }, [copied])

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-4 md:p-8">
      <div
        role="tablist"
        aria-label="What to convert"
        className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
      >
        {KINDS.map((k) => (
          <button
            key={k.id}
            role="tab"
            aria-selected={k.id === kind.id}
            onClick={() => setPref({ kind: k.id, unit: k.defaultUnit })}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold ${
              k.id === kind.id ? 'border-units bg-units text-white' : 'border-edge-strong hover:border-soft'
            }`}
          >
            {k.name}
          </button>
        ))}
      </div>

      <div className="rounded-[24px] bg-surface p-4 md:p-6">
        <label htmlFor="amount" className="text-[13px] font-semibold text-muted">
          Amount in {from.name.toLowerCase()}
        </label>
        <div className="mt-2 flex items-center gap-3">
          <input
            id="amount"
            inputMode="decimal"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={(e) => e.target.select()}
            className="display min-w-0 flex-1 bg-transparent text-[clamp(40px,9vw,64px)] leading-none outline-none"
          />
          <span className="font-display text-2xl font-extrabold text-soft">{from.symbol}</span>
        </div>
        {value === null && text.trim() && <p className="mt-2 text-sm text-image">Type a number, like 12.5</p>}
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Convert from">
          {kind.units.map((u) => (
            <Pill
              key={u.id}
              grow={false}
              selected={u.id === from.id}
              onClick={() => setPref({ kind: kind.id, unit: u.id })}
            >
              {u.symbol}
            </Pill>
          ))}
        </div>
      </div>

      <ul aria-label="Converted values" className="flex flex-col divide-y divide-line">
        {kind.units
          .filter((u) => u.id !== from.id)
          .map((u) => {
            const out = value === null ? '–' : formatValue(convert(value, from, u))
            return (
              <li key={u.id}>
                <button
                  type="button"
                  onClick={async () =>
                    value !== null && (await copyText(out.replace(/,/g, ''))) && setCopied(u.id)
                  }
                  className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 text-left hover:bg-surface"
                  aria-label={`${out} ${u.name}. Copy`}
                >
                  <span className="min-w-0 flex-1 truncate text-[22px] font-semibold tabular-nums">
                    {out}
                    <span className="ml-1.5 text-base font-medium text-muted">{u.symbol}</span>
                  </span>
                  <span className="text-right text-sm text-muted">
                    {copied === u.id ? <span className="font-semibold text-maps">Copied</span> : u.name}
                  </span>
                </button>
              </li>
            )
          })}
      </ul>
      <p className="text-[13px] text-muted">
        Tap a result to copy it. US cups, spoons and gallons are used unless marked UK.
      </p>
    </div>
  )
}
