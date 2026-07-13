import { beforeEach, describe, expect, it, vi } from 'vitest'

// ─── Level select / replay ──────────────────────────────────────────────────
//
// The load-bearing rule: replaying an OLD level must never move the campaign
// frontier. A player sitting on level 18 who goes back to 3-star level 3 must
// still be on level 18 afterwards — silently resetting them to level 4 would be
// the single worst bug this feature could ship with, and it is invisible until
// someone loses a dozen levels of progress.

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})

const load = async () => await import('@/use/useCandyProgress')

/** Play the campaign forward to `upTo` so there is real history to replay. */
const clearUpTo = async (upTo: number) => {
  const { default: useCandyProgress } = await load()
  const p = useCandyProgress()
  for (let id = 1; id <= upTo; id++) p.recordClear(id, 0)
  return p
}

describe('replaying an old level', () => {
  it('does NOT drag the campaign frontier backwards', async () => {
    const p = await clearUpTo(17)          // frontier is now level 18
    const { starsFor } = await load()

    expect(p.level.value).toBe(18)
    expect(p.maxLevel.value).toBe(18)

    // Go back and replay level 3 — badly this time (1 star).
    p.recordClear(3, 5)

    // The frontier must be untouched. `recordClear` only advances when you clear
    // the level you are actually ON.
    expect(p.level.value).toBe(18)
    expect(p.maxLevel.value).toBe(18)
    // …and the earlier, BETTER result must survive: a worse replay can't
    // downgrade a star rating you already earned.
    expect(starsFor(3)).toBe(3)
  })

  it('banks an IMPROVED star rating on a replay', async () => {
    const { default: useCandyProgress, starsFor } = await load()
    const p = useCandyProgress()

    p.recordClear(1, 5)                    // scraped it: 1 star
    expect(starsFor(1)).toBe(1)
    expect(p.level.value).toBe(2)

    p.recordClear(1, 0)                    // came back and aced it: 3 stars
    expect(starsFor(1)).toBe(3)
    // Still must not shove the frontier around.
    expect(p.level.value).toBe(2)
  })

  it('grows totalStars — the number the whole screen exists to move', async () => {
    const { default: useCandyProgress } = await load()
    const p = useCandyProgress()

    p.recordClear(1, 5)   // 1 star
    p.recordClear(2, 1)   // 2 stars
    expect(p.totalStars.value).toBe(3)

    p.recordClear(1, 0)   // replay level 1 for the missing two
    expect(p.totalStars.value).toBe(5)
  })
})

describe('unlock gating', () => {
  it('locks every level past the frontier', async () => {
    const p = await clearUpTo(4)  // frontier = level 5
    const isUnlocked = (id: number) => id <= p.maxLevel.value

    expect(isUnlocked(1)).toBe(true)
    expect(isUnlocked(5)).toBe(true)   // the one you're on
    expect(isUnlocked(6)).toBe(false)  // never reached
    expect(isUnlocked(24)).toBe(false)
  })

  it('a brand-new player has nothing to replay', async () => {
    const { default: useCandyProgress } = await load()
    const p = useCandyProgress()
    expect(p.maxLevel.value).toBe(1)
    expect(p.totalStars.value).toBe(0)
  })
})
