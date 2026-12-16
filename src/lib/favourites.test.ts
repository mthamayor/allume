import { beforeEach, describe, expect, it } from 'vitest'

const store = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage

const { getFavourites, resetFavouritesCache, toggleFavourite } = await import('./favourites')

describe('favourites', () => {
  beforeEach(() => {
    store.clear()
    resetFavouritesCache()
  })
  it('toggles and persists', () => {
    toggleFavourite('mp4-to-gif')
    toggleFavourite('land-measure')
    expect(getFavourites()).toEqual(['mp4-to-gif', 'land-measure'])
    toggleFavourite('mp4-to-gif')
    resetFavouritesCache()
    expect(getFavourites()).toEqual(['land-measure'])
  })
  it('survives corrupted storage', () => {
    store.set('allume:favourites', '{nope')
    expect(getFavourites()).toEqual([])
  })
})
