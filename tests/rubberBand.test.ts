import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  timeScaleForFails, ASSIST_STEP, ASSIST_FLOOR
} from '@/use/useCandyProgress'

// ─── Rubber-band assist ─────────────────────────────────────────────────────
//
// Each consecutive loss on a level slows the next attempt. It is the difference
// between "this level is hard" and "this level is a wall" — the players who quit
// are the ones who lose the same level three times running.

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})

describe('timeScaleForFails', () => {
  it('runs at full speed until the player actually loses', () => {
    expect(timeScaleForFails(0)).toBe(1)
  })

  it('slows by one step per consecutive loss', () => {
    expect(timeScaleForFails(1)).toBeCloseTo(1 - ASSIST_STEP, 5)      // 0.85
    expect(timeScaleForFails(2)).toBeCloseTo(1 - ASSIST_STEP * 2, 5)  // 0.70
  })

  it('bottoms out at the floor and never goes below it', () => {
    // Past the floor the level stops being the level you failed and becomes a
    // different, duller one — so the assist stops helping there.
    expect(timeScaleForFails(3)).toBe(ASSIST_FLOOR)
    expect(timeScaleForFails(10)).toBe(ASSIST_FLOOR)
    expect(timeScaleForFails(1000)).toBe(ASSIST_FLOOR)
  })

  it('tolerates junk without ever speeding the game UP', () => {
    expect(timeScaleForFails(-5)).toBe(1)
    expect(timeScaleForFails(0.4)).toBe(1)
  })
})

describe('fail tracking', () => {
  it('accumulates losses per level, independently', async () => {
    const { default: useCandyProgress, failsFor, assistTimeScale } =
      await import('@/use/useCandyProgress')
    const p = useCandyProgress()

    expect(failsFor(7)).toBe(0)
    expect(assistTimeScale(7)).toBe(1)

    p.recordFail(7)
    expect(failsFor(7)).toBe(1)
    expect(assistTimeScale(7)).toBeCloseTo(0.85, 5)

    p.recordFail(7)
    expect(assistTimeScale(7)).toBeCloseTo(0.70, 5)

    // A different level is untouched — the band is per-level, not global.
    expect(failsFor(8)).toBe(0)
    expect(assistTimeScale(8)).toBe(1)
  })

  it('clearing a level retires its rubber band', async () => {
    const { default: useCandyProgress, failsFor, assistTimeScale } =
      await import('@/use/useCandyProgress')
    const p = useCandyProgress()

    p.recordFail(3)
    p.recordFail(3)
    expect(assistTimeScale(3)).toBeCloseTo(0.70, 5)

    p.recordClear(3, 1)

    // Coming back later to chase a missing third star must be the REAL level, at
    // full speed — the assist exists to get you past a wall, not to permanently
    // discount a level you have already beaten.
    expect(failsFor(3)).toBe(0)
    expect(assistTimeScale(3)).toBe(1)
  })

  it('survives a reload mid-losing-streak', async () => {
    {
      const { default: useCandyProgress } = await import('@/use/useCandyProgress')
      useCandyProgress().recordFail(12)
      useCandyProgress().recordFail(12)
    }

    // Fresh module graph = a fresh page load reading the persisted blob.
    vi.resetModules()
    const { assistTimeScale } = await import('@/use/useCandyProgress')

    // The player this helps is precisely the one who rage-quit and came back.
    expect(assistTimeScale(12)).toBeCloseTo(0.70, 5)
  })
})
