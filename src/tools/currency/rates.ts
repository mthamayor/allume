/**
 * Exchange rates from ExchangeRate-API's free open endpoint (no key, updated daily, 160+ currencies including
 * NGN, GHS and KES). Kept in localStorage so the converter works offline with the last rates it saw.
 */

export interface Rates {
  /** Units of each currency per 1 USD. */
  rates: Record<string, number>
  /** When the provider last updated them (ms). */
  updated: number
  /** When we fetched them (ms). */
  fetched: number
}

const URL_ = 'https://open.er-api.com/v6/latest/USD'
const KEY = 'allume:rates'
/** The provider updates once a day; checking every 6 hours is plenty. */
export const MAX_AGE_MS = 6 * 3600_000

export function readCachedRates(storage: Pick<Storage, 'getItem'> = localStorage): Rates | null {
  try {
    const r = JSON.parse(storage.getItem(KEY) ?? '') as Rates
    return r && typeof r.rates?.USD === 'number' ? r : null
  } catch {
    return null
  }
}

export async function fetchRates(
  fetchImpl: typeof fetch = fetch,
  storage: Pick<Storage, 'setItem'> = localStorage,
  now = Date.now(),
): Promise<Rates> {
  const res = await fetchImpl(URL_)
  if (!res.ok) throw new Error(`Rates request failed (${res.status})`)
  const data = (await res.json()) as {
    result: string
    rates: Record<string, number>
    time_last_update_unix: number
  }
  if (data.result !== 'success' || !data.rates?.USD) throw new Error('Unexpected rates response')
  const rates: Rates = { rates: data.rates, updated: data.time_last_update_unix * 1000, fetched: now }
  try {
    storage.setItem(KEY, JSON.stringify(rates))
  } catch {
    // Storage full or blocked: still usable for this visit.
  }
  return rates
}

export const isStale = (r: Rates, now = Date.now()) => now - r.fetched > MAX_AGE_MS

/** Converts through USD, which every rate is quoted against. */
export function convertMoney(amount: number, from: string, to: string, rates: Record<string, number>) {
  const f = rates[from]
  const t = rates[to]
  if (!f || !t) return NaN
  return (amount / f) * t
}

const names =
  typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], { type: 'currency' }) : null
/** "NGN" → "Nigerian Naira" */
export function currencyName(code: string) {
  try {
    return names?.of(code) ?? code
  } catch {
    return code
  }
}

/** ₦1,384.67 · $0.0007: two decimals normally, more for tiny amounts so they don't show as 0.00. */
export function formatMoney(value: number, code: string) {
  if (!Number.isFinite(value)) return '–'
  const abs = Math.abs(value)
  const digits = abs === 0 || abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6
  try {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: abs >= 1 ? 2 : 0,
      maximumFractionDigits: digits,
    }).format(value)
  } catch {
    return `${value.toFixed(digits)} ${code}`
  }
}

export const DEFAULT_LIST = ['NGN', 'USD', 'EUR', 'GBP', 'CAD', 'GHS', 'KES', 'ZAR']
