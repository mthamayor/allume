import { describe, expect, it } from 'vitest'
import {
  convertMoney,
  currencyName,
  fetchRates,
  formatMoney,
  isStale,
  MAX_AGE_MS,
  readCachedRates,
} from './rates'

const RATES = { USD: 1, NGN: 1500, GBP: 0.8, EUR: 0.9 }

function memoryStorage() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}

describe('convertMoney', () => {
  it('converts through USD', () => {
    expect(convertMoney(10, 'USD', 'NGN', RATES)).toBe(15_000)
    expect(convertMoney(1500, 'NGN', 'GBP', RATES)).toBeCloseTo(0.8)
    expect(convertMoney(100, 'GBP', 'EUR', RATES)).toBeCloseTo(112.5)
  })
  it('gives NaN for unknown currencies', () => {
    expect(convertMoney(1, 'USD', 'XYZ', RATES)).toBeNaN()
  })
})

describe('fetchRates and the cache', () => {
  it('fetches, stores and reads back', async () => {
    const storage = memoryStorage()
    const fake = (async () =>
      new Response(
        JSON.stringify({ result: 'success', rates: RATES, time_last_update_unix: 1_800_000_000 }),
      )) as typeof fetch
    const r = await fetchRates(fake, storage, 5)
    expect(r).toEqual({ rates: RATES, updated: 1_800_000_000_000, fetched: 5 })
    expect(readCachedRates(storage)).toEqual(r)
  })
  it('rejects bad responses and ignores a broken cache', async () => {
    const bad = (async () => new Response('{"result":"error"}')) as typeof fetch
    await expect(fetchRates(bad, memoryStorage())).rejects.toThrow()
    expect(readCachedRates({ getItem: () => '{oops' })).toBeNull()
  })
  it('knows when rates are stale', () => {
    expect(isStale({ rates: RATES, updated: 0, fetched: 0 }, MAX_AGE_MS + 1)).toBe(true)
    expect(isStale({ rates: RATES, updated: 0, fetched: 0 }, 1000)).toBe(false)
  })
})

describe('formatting', () => {
  it('uses currency symbols and sensible decimals', () => {
    expect(formatMoney(15_000, 'NGN')).toBe('₦15,000.00')
    expect(formatMoney(0.000667, 'USD')).toBe('$0.000667')
    expect(formatMoney(0.5, 'GBP')).toBe('£0.5')
  })
  it('names currencies', () => {
    expect(currencyName('NGN')).toBe('Nigerian Naira')
    expect(currencyName('GHS')).toMatch(/Ghanaian Cedi/)
  })
})
