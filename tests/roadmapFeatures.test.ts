import { beforeEach, describe, expect, it, vi } from 'vitest'

// Roadmap features 2–8: star chests, cube skins, first-play tutorial, near-miss
// feedback, pre-level boosters, the Daily Challenge, and combo insurance.

vi.mock('@/use/useSound', () => ({
  default: () => ({ playSound: vi.fn(), playRandomVariant: vi.fn(), playLoop: vi.fn() }),
  useMusic: () => ({}),
  forceStopMusic: vi.fn(),
  SFX_FALLBACKS: {},
  markSfxPresent: vi.fn(),
  resolveSfxName: (n: string) => n
}))
vi.mock('@/use/useScreenshake', () => ({
  useScreenshake: () => ({ triggerShake: vi.fn(), shakeStyle: { value: {} } })
}))

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})

const loadGame = async () => await import('@/use/useCandyGame')

/** Put the cube somewhere known, with a known colour up. */
const setupLevel = async (levelId = 1) => {
  const g = await loadGame()
  g.resetForLevel(levelId)
  g.begin()
  g.game.facets = ['pink', 'green', 'blue', 'yellow']
  g.game.rot = 0            // pink is up
  g.game.cubeLane = 1
  return g
}

/**
 * A level with the first-play tutorial armed.
 *
 * The arm MUST happen before `begin()` — that is the order production uses
 * (`CandyScene.launch`), and it matters: `begin()` seeds the preview queue, and
 * the constraint that the beginner's first candy demands BOTH a move and a turn
 * is applied when that candy is ROLLED, not when it spawns.
 */
const setupTutorial = async (levelId = 1) => {
  const g = await loadGame()
  g.resetForLevel(levelId)
  g.game.facets = ['pink', 'green', 'blue', 'yellow']
  g.game.rot = 0            // pink is up
  g.game.cubeLane = 1
  g.armTutorial()
  g.begin()
  return g
}

const drop = (
  g: Awaited<ReturnType<typeof loadGame>>,
  color: 'green' | 'pink' | 'blue' | 'yellow',
  lane: number
) => {
  g.game.items.push({ id: Math.random(), color, t: 0.999, lane, targetLane: lane, spin: 0, dead: false })
  g.step(1000 / 60)
}

// ─── #5 Near-miss feedback ──────────────────────────────────────────────────

describe('near-miss feedback', () => {
  it('halves the combo when the player was ONE input away', async () => {
    const g = await setupLevel()
    g.combo.value = 8

    // `green` sits at facet index 1; pink (up) is index 0 → one quarter-turn out.
    drop(g, 'green', 1)

    // They read it right and were merely late. Wiping the whole streak for that
    // makes the miss feel arbitrary; the punishment should fit the mistake.
    expect(g.combo.value).toBe(4)
    expect(g.misses.value).toBe(1)
  })

  it('wipes the combo when the player was on the OPPOSITE face', async () => {
    const g = await setupLevel()
    g.combo.value = 8

    // `blue` is index 2 — two turns away, as wrong as it is possible to be.
    drop(g, 'blue', 1)

    expect(g.combo.value).toBe(0)
  })

  it('treats an adjacent-lane miss as near, and a two-lane miss as not', async () => {
    const near = await setupLevel()
    near.combo.value = 8
    drop(near, 'pink', 2)                 // right colour, one lane over
    expect(near.combo.value).toBe(4)

    const far = await setupLevel()
    far.game.cubeLane = 0
    far.combo.value = 8
    drop(far, 'pink', 2)                  // two lanes away
    expect(far.combo.value).toBe(0)
  })
})

// ─── #8 Combo shield (streak insurance) ─────────────────────────────────────

describe('combo shield', () => {
  it('burns a hot streak down instead of wiping it — once per level', async () => {
    const g = await setupLevel()
    const { COMBO_SHIELD_MIN, COMBO_SHIELD_KEEP } = g

    g.combo.value = 20                    // well past the arming threshold
    drop(g, 'blue', 1)                    // opposite face: normally a full wipe

    // Losing a 20-streak to one mistake is the #1 rage-quit moment in the genre.
    expect(g.combo.value).toBe(COMBO_SHIELD_KEEP)
    expect(COMBO_SHIELD_MIN).toBe(10)

    // …but only ONCE. An unlimited shield would make the combo meaningless.
    g.combo.value = 20
    drop(g, 'blue', 1)
    expect(g.combo.value).toBe(0)
  })

  it('does not arm below the threshold', async () => {
    const g = await setupLevel()
    g.combo.value = 5                     // under COMBO_SHIELD_MIN
    drop(g, 'blue', 1)
    expect(g.combo.value).toBe(0)
  })

  it('still counts the miss — it protects the streak, not the level', async () => {
    const g = await setupLevel()
    g.combo.value = 20
    drop(g, 'blue', 1)
    expect(g.misses.value).toBe(1)
  })
})

// ─── #6 Boosters ────────────────────────────────────────────────────────────

describe('shield booster', () => {
  it('buys survival, but NOT stars', async () => {
    const g = await setupLevel()
    g.armBoosters({ shield: 1 })

    drop(g, 'blue', 1)                    // wrong colour

    // The mistake still happened, so it still costs a star…
    expect(g.misses.value).toBe(1)
    // …but it does not count against the FAIL threshold.
    expect(g.effectiveMisses()).toBe(0)
    expect(g.game.shieldCharges).toBe(0)  // consumed

    // A shield that also protected your stars would let you BUY a 3-star clear,
    // which cheapens every honestly-earned one on the level grid.
    const { starsForMisses } = await import('@/use/useCandyLevels')
    expect(starsForMisses(g.misses.value)).toBe(2)
  })

  it('lets the level survive one more miss than it otherwise would', async () => {
    const g = await setupLevel(1)         // level 1: maxMisses 5
    g.armBoosters({ shield: 1 })

    for (let i = 0; i < 6; i++) drop(g, 'blue', 1)
    expect(g.phase.value).toBe('playing') // 6 misses, but one was shielded

    drop(g, 'blue', 1)
    expect(g.phase.value).toBe('failed')
  })
})

describe('auto-pilot booster', () => {
  it('solves BOTH axes for the first few candies, then stops', async () => {
    const g = await setupLevel()
    g.armBoosters({ autoPilot: 2 })
    g.game.cubeLane = 0

    // A yellow candy heading for lane 2 — wrong lane AND wrong colour.
    g.game.items.push({
      id: 1, color: 'yellow', t: 0.5, lane: 2, targetLane: 2, spin: 0, dead: false
    })
    g.step(1000 / 60)

    // In a three-lane game a booster that only fixed the colour would be half a
    // booster, so it takes the wheel on both.
    expect(g.game.cubeLane).toBe(2)
    expect(g.topColor()).toBe('yellow')
    expect(g.game.autoPilotCharges).toBe(1)
  })

  it('never burns two charges on the same candy', async () => {
    const g = await setupLevel()
    g.armBoosters({ autoPilot: 3 })
    g.game.items.push({
      id: 1, color: 'yellow', t: 0.5, lane: 2, targetLane: 2, spin: 0, dead: false
    })
    for (let i = 0; i < 5; i++) g.step(1000 / 60)
    expect(g.game.autoPilotCharges).toBe(2)
  })
})

describe('booster arming', () => {
  it('persists while armed, so a paid booster survives a reload', async () => {
    {
      const { default: useBoosters } = await import('@/use/useBoosters')
      const { default: useCandyConfig } = await import('@/use/useCandyConfig')
      useCandyConfig().addCoins(5000)
      expect(useBoosters().buy('shield')).toBe(true)
    }

    // Fresh module graph = a fresh page load reading the persisted blob. Buying a
    // booster and then losing it to a refresh is the fastest way to make someone
    // never buy another one.
    vi.resetModules()
    const { isArmed } = await import('@/use/useBoosters')
    expect(isArmed('shield')).toBe(true)
  })

  it('is consumed by the level it was bought for, exactly once', async () => {
    const { default: useBoosters, boosterEffects } = await import('@/use/useBoosters')
    const { default: useCandyConfig } = await import('@/use/useCandyConfig')
    const b = useBoosters()
    useCandyConfig().addCoins(5000)

    b.buy('slowmo')
    expect(boosterEffects().timeScale).toBeLessThan(1)

    b.consume()
    expect(boosterEffects().timeScale).toBe(1)
    expect(boosterEffects().shield).toBe(0)
  })

  it('refuses to double-charge for a booster already armed', async () => {
    const { default: useBoosters } = await import('@/use/useBoosters')
    const { default: useCandyConfig } = await import('@/use/useCandyConfig')
    const cfg = useCandyConfig()
    const b = useBoosters()
    cfg.addCoins(5000)

    b.buy('shield')
    const after = cfg.coins.value
    expect(b.buy('shield')).toBe(false)
    expect(cfg.coins.value).toBe(after)     // not charged twice
  })
})

// ─── #2 Star chests ─────────────────────────────────────────────────────────

describe('star chests', () => {
  it('opens only once the star requirement is actually met', async () => {
    const { default: useStarChests } = await import('@/use/useStarChests')
    const { default: useCandyProgress } = await import('@/use/useCandyProgress')
    const { default: useCandyConfig } = await import('@/use/useCandyConfig')
    const chests = useStarChests()
    const progress = useCandyProgress()
    const cfg = useCandyConfig()

    expect(chests.claim('sc15')).toBe(0)   // 0 stars — nothing owed

    for (let id = 1; id <= 5; id++) progress.recordClear(id, 0)  // 5 × 3 = 15 stars
    expect(progress.totalStars.value).toBe(15)

    const before = cfg.coins.value
    const paid = chests.claim('sc15')
    expect(paid).toBeGreaterThan(0)
    expect(cfg.coins.value).toBe(before + paid)
  })

  it('cannot be claimed twice', async () => {
    const { default: useStarChests } = await import('@/use/useStarChests')
    const { default: useCandyProgress } = await import('@/use/useCandyProgress')
    const chests = useStarChests()
    const progress = useCandyProgress()

    for (let id = 1; id <= 5; id++) progress.recordClear(id, 0)
    expect(chests.claim('sc15')).toBeGreaterThan(0)
    expect(chests.claim('sc15')).toBe(0)
  })
})

// ─── #3 Cube skins ──────────────────────────────────────────────────────────

describe('cube skins', () => {
  it('never touches the four gameplay colours — only the material', async () => {
    const { SKINS } = await import('@/use/useCandySkins')
    for (const s of SKINS) {
      // A skin that recoloured a facet would turn a cosmetic into a difficulty
      // modifier — a PAID one. The style may only describe rim / body / sheen.
      expect(Object.keys(s.style).sort()).toEqual(
        ['body', 'fillDark', 'fillLight', 'gloss', 'rim', 'rimWidth', 'shimmer'].sort()
      )
    }
  })

  it('gates the premium skins behind stars, at any price', async () => {
    const { default: useCandySkins } = await import('@/use/useCandySkins')
    const { default: useCandyConfig } = await import('@/use/useCandyConfig')
    const skins = useCandySkins()
    useCandyConfig().addCoins(999_999)     // rich, but starless

    expect(skins.buy('gold')).toBe(false)  // needs 30 stars
    expect(skins.buy('chrome')).toBe(true) // no star gate
  })

  it('buying equips it — nobody buys a skin to not wear it', async () => {
    const { default: useCandySkins, selectedSkinId } = await import('@/use/useCandySkins')
    const { default: useCandyConfig } = await import('@/use/useCandyConfig')
    const skins = useCandySkins()
    useCandyConfig().addCoins(5000)

    expect(selectedSkinId.value).toBe('neon')
    skins.buy('chrome')
    expect(selectedSkinId.value).toBe('chrome')
  })

  it('refuses a skin the player cannot afford, and charges nothing', async () => {
    const { default: useCandySkins } = await import('@/use/useCandySkins')
    const { default: useCandyConfig } = await import('@/use/useCandyConfig')
    const cfg = useCandyConfig()
    const skins = useCandySkins()
    cfg.addCoins(10)

    expect(skins.buy('chrome')).toBe(false)
    expect(cfg.coins.value).toBe(10)
  })
})

// ─── #7 Daily Challenge ─────────────────────────────────────────────────────

describe('daily challenge', () => {
  it('is the same level for everyone on a given day, and changes tomorrow', async () => {
    const { getDailyLevel } = await import('@/use/useCandyLevels')
    // "We all played the same one today" is what makes a daily worth talking
    // about; a privately-rolled random level is just another level.
    expect(getDailyLevel('2026-07-13')).toEqual(getDailyLevel('2026-07-13'))
    expect(getDailyLevel('2026-07-13')).not.toEqual(getDailyLevel('2026-07-14'))
  })

  it('carries its own level id so it can never write into a campaign level', async () => {
    const { getDailyLevel, DAILY_LEVEL_ID } = await import('@/use/useCandyLevels')
    expect(getDailyLevel().id).toBe(DAILY_LEVEL_ID)
    expect(DAILY_LEVEL_ID).toBeLessThan(1)
  })

  it('spends the one attempt on a LOSS as well as a win', async () => {
    const { default: useDailyChallenge } = await import('@/use/useDailyChallenge')
    const d = useDailyChallenge()

    expect(d.isDailyDone.value).toBe(false)
    expect(d.recordAttempt(false, 0)).toBe(0)   // failed: no payout
    // One attempt per day is what gives it stakes.
    expect(d.isDailyDone.value).toBe(true)
  })

  it('pays out on a clear, scaled by stars, and only once', async () => {
    const { default: useDailyChallenge, DAILY_BASE_COINS, DAILY_STAR_COINS } =
      await import('@/use/useDailyChallenge')
    const { default: useCandyConfig } = await import('@/use/useCandyConfig')
    const d = useDailyChallenge()
    const cfg = useCandyConfig()

    const paid = d.recordAttempt(true, 3)
    expect(paid).toBe(DAILY_BASE_COINS + DAILY_STAR_COINS * 3)
    expect(cfg.coins.value).toBe(paid)

    // A phase watcher can fire more than once across a remount — the payout must
    // land exactly once.
    expect(d.recordAttempt(true, 3)).toBe(0)
    expect(cfg.coins.value).toBe(paid)
  })
})

// ─── #4 First-play tutorial ─────────────────────────────────────────────────

describe('first-play tutorial', () => {
  it('holds the candy in mid-air until BOTH axes are solved', async () => {
    const g = await setupTutorial()
    g.game.cubeLane = 0

    // A yellow candy bearing down on lane 2, frozen past the hold point.
    g.game.items.push({
      id: 1, color: 'yellow', t: 0.6, lane: 2, targetLane: 2, spin: 0, dead: false
    })

    // Run a full second. A new player has to grasp two things or they churn —
    // and no amount of time pressure teaches them.
    for (let i = 0; i < 60; i++) g.step(1000 / 60)
    expect(g.game.items[0]?.t).toBeCloseTo(0.6, 2)   // hasn't moved an inch
    expect(g.misses.value).toBe(0)                    // and cannot be failed

    // Solve the lane only — still not enough.
    g.game.cubeLane = 2
    for (let i = 0; i < 10; i++) g.step(1000 / 60)
    expect(g.game.tutorialHold).toBe(true)

    // Now the colour too.
    const wantIdx = g.game.facets.indexOf('yellow')
    g.game.rot = -wantIdx
    g.step(1000 / 60)

    expect(g.game.tutorialHold).toBe(false)           // let go
    g.step(1000 / 60)
    expect(g.game.items[0]!.t).toBeGreaterThan(0.6)   // and it starts falling again
  })

  it('freezes the WHOLE board, so a player who reads the card cannot fail', async () => {
    const g = await setupTutorial(1)

    // Play the level for a full 30 seconds without touching a single control —
    // a brand-new player stopping to actually read the coach card.
    for (let i = 0; i < 30 * 60; i++) g.step(1000 / 60)

    // Holding only the ONE candy was worse than useless: the spawn director kept
    // firing, the rest of the board kept falling, and the player lost the level
    // while reading the instructions. The one thing a tutorial must guarantee is
    // that you cannot fail it.
    expect(g.misses.value).toBe(0)
    expect(g.phase.value).toBe('playing')
    // …and the board hasn't piled up behind the held candy either.
    expect(g.game.items.filter((i) => !i.dead).length).toBe(1)
  })

  it('resumes the whole board — spawns included — once the player solves it', async () => {
    const g = await setupTutorial(1)
    for (let i = 0; i < 10 * 60; i++) g.step(1000 / 60)   // let it freeze

    const held = g.game.items.find((i) => !i.dead)!
    expect(g.game.tutorialHold).toBe(true)

    // Solve both axes.
    g.game.cubeLane = held.targetLane
    g.game.rot = -g.game.facets.indexOf(held.color)
    g.step(1000 / 60)
    expect(g.game.tutorialHold).toBe(false)

    // The world starts turning again: the held candy lands, and spawning resumes.
    for (let i = 0; i < 10 * 60; i++) g.step(1000 / 60)
    expect(g.caught[held.color]).toBeGreaterThan(0)
  })

  it('always gives the beginner a candy that needs BOTH inputs', async () => {
    // Run it many times: the spawn roll must never hand a first-timer a candy
    // that already matches where the cube stands and what it has facing up.
    //
    // If it does, the tutorial counts itself solved the instant it engages,
    // releases without teaching a thing, and drops a player who has never
    // pressed a key into a live level — which they promptly fail. This was a
    // genuinely flaky failure before it was a fixed one.
    for (let attempt = 0; attempt < 40; attempt++) {
      vi.resetModules()
      const g = await loadGame()
      g.resetForLevel(1)
      g.armTutorial()
      g.begin()   // arm BEFORE begin: begin() seeds the preview the roll constrains

      // Let the first candy spawn and reach the hold point.
      for (let i = 0; i < 10 * 60; i++) g.step(1000 / 60)

      const held = g.game.items.find((i) => !i.dead)
      expect(held).toBeDefined()
      // It must demand a MOVE…
      expect(held!.targetLane).not.toBe(g.game.cubeLane)
      // …and a TURN.
      expect(held!.color).not.toBe(g.topColor())
      // …and therefore still be held, with nothing lost.
      expect(g.game.tutorialHold).toBe(true)
      expect(g.misses.value).toBe(0)
    }
  })

  it('does not hold anything when it isn’t armed', async () => {
    const g = await setupLevel()
    g.game.items.push({
      id: 1, color: 'yellow', t: 0.6, lane: 2, targetLane: 2, spin: 0, dead: false
    })
    g.step(1000 / 60)
    expect(g.game.items[0]!.t).toBeGreaterThan(0.6)
  })
})
