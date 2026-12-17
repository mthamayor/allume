import { useEffect, useMemo, useRef, useState } from 'react'
import { CloseIcon, SearchIcon } from '../../components/icons'
import { copyText } from '../../lib/format'
import { useOnline } from '../../lib/pwa'
import { parseValue } from '../unit-convert/units'
import {
  convertMoney,
  currencyName,
  DEFAULT_LIST,
  fetchRates,
  formatMoney,
  isStale,
  readCachedRates,
  type Rates,
} from './rates'

const PREF = 'allume:currencies'

function loadPref(): { base: string; list: string[] } {
  try {
    const p = JSON.parse(localStorage.getItem(PREF) ?? '') as { base: string; list: string[] }
    if (typeof p.base === 'string' && Array.isArray(p.list)) return p
  } catch {
    // First visit.
  }
  return { base: 'USD', list: DEFAULT_LIST }
}

/** Convert an amount into your list of currencies at once. Rates are cached for offline use. */
export default function Currency() {
  const [pref, setPref] = useState(loadPref)
  const [text, setText] = useState('100')
  const [rates, setRates] = useState<Rates | null>(() => readCachedRates())
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [picker, setPicker] = useState<'base' | 'add' | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const online = useOnline()
  const amount = parseValue(text)

  useEffect(() => {
    try {
      localStorage.setItem(PREF, JSON.stringify(pref))
    } catch {
      // Not remembered.
    }
  }, [pref])

  // Fetch fresh rates when there are none or they're old (and we're online).
  const needsFetch = !rates || isStale(rates)
  useEffect(() => {
    if (!needsFetch || !online) return
    let cancelled = false
    void Promise.resolve().then(async () => {
      setStatus('loading')
      try {
        const r = await fetchRates()
        if (!cancelled) {
          setRates(r)
          setStatus('idle')
        }
      } catch {
        if (!cancelled) setStatus('error')
      }
    })
    return () => {
      cancelled = true
    }
  }, [needsFetch, online])

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(null), 1500)
    return () => clearTimeout(t)
  }, [copied])

  const codes = useMemo(() => (rates ? Object.keys(rates.rates).sort() : []), [rates])
  const others = pref.list.filter((c) => c !== pref.base)

  const updated = rates
    ? new Date(rates.updated).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null

  if (!rates) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        {status === 'error' || !online ? (
          <>
            <p className="font-semibold">Couldn’t get exchange rates.</p>
            <p className="max-w-sm text-muted">
              {online
                ? 'The rates service didn’t answer. Try again in a moment.'
                : 'Connect to the internet once to download today’s rates. After that, this works offline.'}
            </p>
          </>
        ) : (
          <p className="text-muted">Getting today’s rates…</p>
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 p-4 md:p-8">
      <div className="rounded-[24px] bg-surface p-4 md:p-6">
        <label htmlFor="amount" className="text-[13px] font-semibold text-muted">
          Amount in {currencyName(pref.base)}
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
          <button
            type="button"
            onClick={() => setPicker('base')}
            aria-label={`Change currency, now ${currencyName(pref.base)}`}
            className="min-h-12 rounded-full bg-units px-4 font-display text-xl font-extrabold text-white"
          >
            {pref.base} ▾
          </button>
        </div>
        {amount === null && text.trim() && <p className="mt-2 text-sm text-image">Type a number, like 250</p>}
      </div>

      <ul aria-label="Converted amounts" className="flex flex-col divide-y divide-line">
        {others.map((code) => {
          const value = amount === null ? NaN : convertMoney(amount, pref.base, code, rates.rates)
          const shown = formatMoney(value, code)
          return (
            <li key={code} className="flex items-center gap-1">
              <button
                type="button"
                onClick={async () =>
                  Number.isFinite(value) && (await copyText(value.toFixed(2))) && setCopied(code)
                }
                aria-label={`${shown} ${currencyName(code)}. Copy`}
                className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 text-left hover:bg-surface"
              >
                <span className="w-12 shrink-0 font-display text-sm font-extrabold text-soft">{code}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[22px] font-semibold tabular-nums">{shown}</span>
                  <span className="block truncate text-[13px] text-muted">
                    {copied === code ? (
                      <span className="font-semibold text-maps">Copied</span>
                    ) : (
                      currencyName(code)
                    )}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => setPref({ base: code, list: pref.list })}
                className="min-h-10 rounded-full px-3 text-[13px] font-semibold text-soft hover:bg-surface"
                aria-label={`Convert from ${currencyName(code)} instead`}
              >
                Use
              </button>
              <button
                type="button"
                onClick={() => setPref({ ...pref, list: pref.list.filter((c) => c !== code) })}
                className="grid size-10 place-items-center rounded-full text-muted hover:bg-surface"
                aria-label={`Remove ${currencyName(code)}`}
              >
                <CloseIcon size={16} />
              </button>
            </li>
          )
        })}
      </ul>

      <button
        type="button"
        onClick={() => setPicker('add')}
        className="min-h-12 self-start rounded-full border border-dashed border-edge-strong px-5 text-sm font-semibold hover:border-soft"
      >
        + Add a currency
      </button>

      <p className="text-[13px] text-muted">
        Official mid-market rates, updated daily (last: {updated}
        {status === 'loading' ? ', checking for newer…' : ''}
        {!online ? ', offline' : ''}). Banks, apps and street rates can differ a lot. Rates by{' '}
        <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer" className="underline">
          ExchangeRate-API
        </a>
        .
      </p>

      {picker && (
        <CurrencyPicker
          title={picker === 'base' ? 'Convert from' : 'Add a currency'}
          codes={picker === 'add' ? codes.filter((c) => !pref.list.includes(c)) : codes}
          onClose={() => setPicker(null)}
          onPick={(code) => {
            setPref(
              picker === 'base'
                ? { base: code, list: pref.list.includes(code) ? pref.list : [code, ...pref.list] }
                : { ...pref, list: [...pref.list, code] },
            )
            setPicker(null)
          }}
        />
      )}
    </div>
  )
}

function CurrencyPicker({
  title,
  codes,
  onPick,
  onClose,
}: {
  title: string
  codes: string[]
  onPick: (code: string) => void
  onClose: () => void
}) {
  const [q, setQ] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    inputRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  const query = q.trim().toLowerCase()
  const shown = codes.filter(
    (c) => !query || c.toLowerCase().includes(query) || currencyName(c).toLowerCase().includes(query),
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-[28px] border border-edge bg-ink sm:rounded-[28px]"
      >
        <div className="flex items-center gap-2 p-4 pb-2">
          <h2 className="flex-1 font-display text-xl font-extrabold tracking-[-0.03em]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-10 place-items-center rounded-full bg-surface"
          >
            <CloseIcon size={18} />
          </button>
        </div>
        <div className="mx-4 mb-2 flex min-h-11 items-center gap-2 rounded-full bg-surface px-3.5">
          <SearchIcon size={18} className="text-muted" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search, e.g. naira or CAD"
            aria-label="Search currencies"
            className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
          />
        </div>
        <ul className="overflow-y-auto px-2 pb-4">
          {shown.map((c) => (
            <li key={c}>
              <button
                type="button"
                onClick={() => onPick(c)}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface"
              >
                <span className="w-12 font-display font-extrabold">{c}</span>
                <span className="text-soft">{currencyName(c)}</span>
              </button>
            </li>
          ))}
          {!shown.length && (
            <li className="px-3 py-6 text-center text-muted">
              {query ? `No currency matches “${q}”.` : 'Every currency is already in your list.'}
            </li>
          )}
        </ul>
      </div>
    </div>
  )
}
