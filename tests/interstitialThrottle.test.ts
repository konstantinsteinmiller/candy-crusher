import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

// Phase 6 — ad ordering + frequency cap.
//
// The ordering rule (ad BEFORE the result screen, never after or on top of it)
// is a CrazyGames QA rejection cause, and the frequency cap is what stops a
// player grinding a hard level from eating an ad every 30 seconds.

beforeEach(async () => {
  vi.resetModules()
  const { __resetInterstitialThrottle } = await import('@/use/useInterstitialThrottle')
  __resetInterstitialThrottle()
})

describe('interstitial frequency cap', () => {
  it('lets the first interstitial of the session through', async () => {
    const { isInterstitialThrottled } = await import('@/use/useInterstitialThrottle')
    expect(isInterstitialThrottled()).toBe(false)
  })

  it('blocks a second one inside the gap, and allows it after', async () => {
    const m = await import('@/use/useInterstitialThrottle')
    const t0 = 1_000_000
    m.recordInterstitialShown(t0)

    expect(m.isInterstitialThrottled(t0 + 1_000)).toBe(true)
    expect(m.isInterstitialThrottled(t0 + m.INTERSTITIAL_MIN_GAP_MS - 1)).toBe(true)
    expect(m.isInterstitialThrottled(t0 + m.INTERSTITIAL_MIN_GAP_MS)).toBe(false)
  })

  it('caps at a gap long enough to be a real gameplay break', async () => {
    const { INTERSTITIAL_MIN_GAP_MS } = await import('@/use/useInterstitialThrottle')
    // A "cap" of a few seconds would be a cap in name only.
    expect(INTERSTITIAL_MIN_GAP_MS).toBeGreaterThanOrEqual(60_000)
  })

  it('counts EVERY interstitial, including the first-play one', async () => {
    // The first-play ad bypasses the GATE (it is a moderation requirement) but it
    // must still start the CLOCK — otherwise clearing level 1 ten seconds later
    // fires a second ad back-to-back.
    const ads = readFileSync('src/use/useAds.ts', 'utf8')
    const midgame = ads.slice(ads.indexOf('export const showMidgameAd'))
    expect(midgame).toContain('recordInterstitialShown()')
  })
})

describe('result-screen ad ordering', () => {
  const scene = readFileSync('src/views/CandyScene.vue', 'utf8')

  it('fires the ad on BOTH the clear and the fail path', () => {
    // The fail screen is the most-repeated screen in the game. Skipping it was a
    // missed impression on every single loss.
    const cleared = scene.slice(scene.indexOf("if (p === 'cleared')"), scene.indexOf("if (p === 'failed')"))
    const failed = scene.slice(scene.indexOf("if (p === 'failed')"))
    expect(cleared).toContain('playResultAd()')
    expect(failed.slice(0, 400)).toContain('playResultAd()')
  })

  it('holds BOTH result panels back until the ad closes', () => {
    // This is the whole rule: the panel must not be visible under/behind the ad.
    expect(scene).toContain("v-if=\"phase === 'cleared' && !resultAdPending\"")
    expect(scene).toContain("v-if=\"phase === 'failed' && !resultAdPending\"")
  })

  it('does not ALSO fire an ad on the Next tap', () => {
    // Two ads either side of one result panel is worse than the bug we fixed.
    const next = scene.slice(scene.indexOf('const handleNext ='), scene.indexOf('const handleRetry'))
    expect(next).not.toContain('showMidgameAd')
  })

  it('respects the frequency cap', () => {
    const fn = scene.slice(scene.indexOf('const playResultAd'))
    expect(fn.slice(0, 300)).toContain('isInterstitialThrottled()')
  })

  it('freezes the board behind the ad rather than tearing it down', () => {
    // The candy that killed you should still be sitting there when the ad closes.
    // The loop only advances on `phase === 'playing'`, so leaving the phase alone
    // (and NOT resetting the level) is what keeps the final frame on screen.
    const cleared = scene.slice(scene.indexOf("if (p === 'cleared')"), scene.indexOf("if (p === 'failed')"))
    expect(cleared).not.toContain('resetForLevel')
    expect(cleared).not.toContain('loadLevel')
  })
})
