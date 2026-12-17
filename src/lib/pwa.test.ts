import { describe, expect, it } from 'vitest'
import { isIos } from './pwa'

const iphone =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
const ipadOs =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15'
const android =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'

describe('isIos', () => {
  it('detects iPhone', () => expect(isIos(iphone, 5)).toBe(true))
  it('detects iPad, which reports itself as a Mac with touch', () => expect(isIos(ipadOs, 5)).toBe(true))
  it('does not treat a real Mac as iOS', () => expect(isIos(ipadOs, 0)).toBe(false))
  it('does not treat Android as iOS', () => expect(isIos(android, 5)).toBe(false))
})
