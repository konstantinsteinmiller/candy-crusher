import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

// Roadmap #16 — the chest accrues while the game is CLOSED, capped at 8h.
//
// These mount the real component rather than re-deriving its arithmetic: the one
// bug this feature actually shipped (a never-collected chest reading as epoch,
// and so as a fully-capped 600-coin welcome gift) lived in the default, not in
// the maths, and a test that recomputed the formula would have sailed past it.

vi.mock('@/use/useSound', () => ({
  default: () => ({ playSound: vi.fn(), playRandomVariant: vi.fn(), playLoop: vi.fn() }),
  useMusic: () => ({}),
  forceStopMusic: vi.fn(),
  setMusicRate: vi.fn()
}))
vi.mock('@/use/useCoinExplosion', () => ({ spawnCoinExplosion: vi.fn() }))

const addCoins = vi.fn()
vi.mock('@/use/useCandyConfig', () => ({ default: () => ({ addCoins }) }))

const CHEST_KEY = 'spinner_chest_last_collected_at'

const HOUR = 60 * 60 * 1000
const MIN = 60 * 1000

beforeEach(() => {
  localStorage.clear()
  addCoins.mockClear()
  vi.resetModules()
})

/** Mount the chest as if the player last collected `agoMs` ago. */
const chestLastCollected = async (agoMs: number | null) => {
  const { setState } = await import('@/use/useCandyState')
  if (agoMs !== null) setState(CHEST_KEY, Date.now() - agoMs)
  const { default: TreasureChest } = await import('@/components/organisms/TreasureChest.vue')
  return mount(TreasureChest)
}

/** The coins the chest is currently offering, read off the rendered badge. */
const offered = (w: Awaited<ReturnType<typeof chestLastCollected>>) => {
  const m = w.text().match(/\+([\d,]+)/)
  return m ? Number(m[1]!.replace(/,/g, '')) : 0
}

const isCapped = (w: Awaited<ReturnType<typeof chestLastCollected>>) =>
  w.find('.treasure-chest').classes().includes('is-full')

const isReady = (w: Awaited<ReturnType<typeof chestLastCollected>>) =>
  w.find('.treasure-chest').classes().includes('is-ready')

describe('treasure chest — offline accrual', () => {
  it('does not hand a brand-new player the fully-accrued chest', async () => {
    const w = await chestLastCollected(null)

    // The whole bug: no timestamp read as epoch, i.e. ~56 years of accrual, i.e.
    // the single biggest payout in the game for never having played.
    expect(isCapped(w)).toBe(false)
    expect(offered(w)).toBeLessThanOrEqual(25)
  })

  it('…but still greets them with a chest worth opening', async () => {
    // An early, cheap taste of the meta loop is the reason it sits on the idle
    // overlay at all. Making a new player stare at a countdown teaches nothing.
    const w = await chestLastCollected(null)
    expect(isReady(w)).toBe(true)
    expect(offered(w)).toBe(25)
  })

  it('grows with time away, one hour at a time', async () => {
    expect(offered(await chestLastCollected(1 * MIN))).toBe(0)      // cooling down
    expect(offered(await chestLastCollected(5 * MIN))).toBe(25)     // small
    expect(offered(await chestLastCollected(30 * MIN))).toBe(100)   // big
    expect(offered(await chestLastCollected(1 * HOUR))).toBe(250)   // full
    expect(offered(await chestLastCollected(3 * HOUR))).toBe(350)   // +2 hours
  })

  it('stops accruing at eight hours', async () => {
    const capped = offered(await chestLastCollected(8 * HOUR))
    expect(capped).toBe(600)

    // Coming back in a week must not beat coming back tomorrow — otherwise the
    // optimal play is to stop playing.
    expect(offered(await chestLastCollected(24 * HOUR))).toBe(capped)
    expect(offered(await chestLastCollected(7 * 24 * HOUR))).toBe(capped)
  })

  it('advertises the cap, so a full chest is impossible to walk past', async () => {
    expect(isCapped(await chestLastCollected(3 * HOUR))).toBe(false)
    expect(isCapped(await chestLastCollected(8 * HOUR))).toBe(true)
  })

  it('collecting pays out and restarts the clock in the candy_state blob', async () => {
    const w = await chestLastCollected(8 * HOUR)
    await w.find('.treasure-chest').trigger('click')

    expect(addCoins).toHaveBeenCalledWith(600)

    const { getState } = await import('@/use/useCandyState')
    const at = getState<number>(CHEST_KEY)
    expect(Date.now() - at!).toBeLessThan(2000)

    // …and it is worth nothing again immediately after.
    expect(isReady(w)).toBe(false)
    expect(offered(w)).toBe(0)
  })

  it('cannot be collected twice on a cold chest', async () => {
    const w = await chestLastCollected(30 * MIN)
    await w.find('.treasure-chest').trigger('click')
    await w.find('.treasure-chest').trigger('click')
    expect(addCoins).toHaveBeenCalledTimes(1)
  })
})
