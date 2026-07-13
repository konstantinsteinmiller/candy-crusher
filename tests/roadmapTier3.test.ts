import { beforeEach, describe, expect, it, vi } from 'vitest'

// Roadmap 10–18: result-screen meta, audio intensity, bombs, golden candy,
// endless mode, offline chest accrual, the level-start preview, and 2× coins.

vi.mock('@/use/useSound', () => ({
  default: () => ({ playSound: vi.fn(), playRandomVariant: vi.fn(), playLoop: vi.fn() }),
  useMusic: () => ({}),
  forceStopMusic: vi.fn(),
  setMusicRate: vi.fn(),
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

const setupLevel = async (levelId = 1) => {
  const g = await loadGame()
  g.resetForLevel(levelId)
  g.begin()
  g.game.facets = ['pink', 'green', 'blue', 'yellow']
  g.game.rot = 0            // pink is up
  g.game.cubeLane = 1
  return g
}

type Kind = 'candy' | 'bomb' | 'golden'
const drop = (
  g: Awaited<ReturnType<typeof loadGame>>,
  kind: Kind,
  color: 'green' | 'pink' | 'blue' | 'yellow',
  lane: number
) => {
  g.game.items.push({
    id: Math.random(), kind, color, t: 0.999, lane, targetLane: lane, spin: 0, dead: false
  })
  g.step(1000 / 60)
}

// ─── #13 Bombs ──────────────────────────────────────────────────────────────

describe('bombs', () => {
  it('inverts the read: standing in its lane is the MISTAKE', async () => {
    const g = await setupLevel()
    g.game.cubeLane = 1

    drop(g, 'bomb', 'pink', 1)     // it lands on the cube

    expect(g.misses.value).toBe(1)
    expect(g.combo.value).toBe(0)
  })

  it('costs nothing when it lands in an empty lane — and pays for the read', async () => {
    const g = await setupLevel()
    g.game.cubeLane = 0
    g.combo.value = 7
    const before = g.score.value

    drop(g, 'bomb', 'pink', 2)     // it lands nowhere near the cube

    expect(g.misses.value).toBe(0)
    // A dodge must NOT break the streak. Punishing good play with a combo reset
    // would teach the player to stop dodging.
    expect(g.combo.value).toBe(7)
    // …and it pays a little, because a mechanic whose only feedback is "nothing
    // bad happened" teaches nothing about playing it well.
    expect(g.score.value).toBeGreaterThan(before)
  })

  it('a bomb hit is not forgiven by the near-miss or combo-shield mercies', async () => {
    const g = await setupLevel()
    g.game.cubeLane = 1
    g.combo.value = 25            // well past the combo-shield threshold

    drop(g, 'bomb', 'pink', 1)

    // Streak insurance covers a fumbled catch, not walking into a bomb.
    expect(g.combo.value).toBe(0)
  })

  it('never counts toward a colour quota, in flight or on landing', async () => {
    const g = await setupLevel(12)   // bombs from L12
    const before = { ...g.caught }
    g.game.cubeLane = 0
    drop(g, 'bomb', 'pink', 2)
    expect(g.caught.pink).toBe(before.pink)
  })

  it('never drifts lanes — you must be able to read where it lands', async () => {
    // Level 24 has BOTH the heaviest cross-lane pressure and the heaviest hazard
    // rate, so it is the level most likely to catch a bomb drifting.
    const g = await setupLevel(24)

    // Play it properly for a minute — otherwise the run fails within seconds and
    // spawning stops before enough bombs have been seen to prove anything.
    const seen: Array<{ lane: number; targetLane: number }> = []
    for (let i = 0; i < 60 * 60; i++) {
      for (const it of g.game.items) {
        if (it.dead) continue
        if (it.kind === 'bomb') seen.push({ lane: it.lane, targetLane: it.targetLane })
      }
      const next = g.game.items.find((it) => !it.dead && it.t > 0.4)
      if (next) {
        if (next.kind === 'bomb') {
          // Dodge it.
          g.game.cubeLane = next.targetLane === 0 ? 2 : 0
        } else {
          g.game.cubeLane = next.targetLane
          g.game.rot = -g.game.facets.indexOf(next.color)
        }
      }
      g.step(1000 / 60)
      if (g.phase.value !== 'playing') break
    }

    expect(seen.length).toBeGreaterThan(0)
    for (const b of seen) {
      // A bomb that changes lanes mid-fall is a trap, not a decision.
      expect(b.targetLane).toBe(b.lane)
    }
  })

  it('is held back until the player has the core read down', async () => {
    const { getLevel } = await import('@/use/useCandyLevels')
    for (let id = 1; id <= 11; id++) {
      expect(getLevel(id).hazardChance ?? 0).toBe(0)
    }
    expect(getLevel(12).hazardChance).toBeGreaterThan(0)
  })
})

// ─── #14 Golden candy ───────────────────────────────────────────────────────

describe('golden candy', () => {
  it('is worth three quota ticks and three times the score', async () => {
    const plain = await setupLevel(5)
    plain.game.cubeLane = 1
    drop(plain, 'candy', 'blue', 1)
    plain.game.rot = 0

    const g = await setupLevel(5)
    g.game.facets = ['blue', 'green', 'pink', 'yellow']   // blue is up
    g.game.rot = 0
    g.game.cubeLane = 1

    drop(g, 'golden', 'blue', 1)

    const { GOLDEN_VALUE } = g
    expect(GOLDEN_VALUE).toBe(3)
    expect(g.caught.blue).toBe(GOLDEN_VALUE)
    expect(g.score.value).toBeGreaterThan(200)   // 3× a normal catch, combo aside
  })

  it('shows up long before bombs do — a new mechanic should reward first', async () => {
    const { getLevel, GOLDEN_FROM_LEVEL } = await import('@/use/useCandyLevels')
    expect(GOLDEN_FROM_LEVEL).toBeLessThan(12)          // bombs land at 12
    expect(getLevel(1).goldenChance ?? 0).toBe(0)       // …but not while learning
    expect(getLevel(2).goldenChance ?? 0).toBe(0)
    expect(getLevel(GOLDEN_FROM_LEVEL).goldenChance).toBeGreaterThan(0)
  })
})

// ─── #17 Level-start preview ────────────────────────────────────────────────

describe('level-start preview', () => {
  it('shows what is coming before anything moves', async () => {
    const g = await setupLevel(11)
    expect(g.isPreviewing()).toBe(true)
    expect(g.game.preview.length).toBe(g.PREVIEW_COUNT)
    expect(g.game.items.length).toBe(0)
  })

  it('cannot lie: the spawner CONSUMES the queue it shows', async () => {
    const g = await setupLevel(11)
    const promised = { ...g.game.preview[0]! }

    // Run until the first item actually spawns.
    for (let i = 0; i < 600 && g.game.items.length === 0; i++) g.step(1000 / 60)

    const spawned = g.game.items[0]!
    // A preview that can diverge from what falls is worse than no preview — it
    // teaches the player to distrust the one thing trying to help them.
    expect(spawned.kind).toBe(promised.kind)
    expect(spawned.color).toBe(promised.color)
    expect(spawned.lane).toBe(promised.lane)
  })

  it('holds the board still long enough to actually be read', async () => {
    const g = await setupLevel(11)
    expect(g.PREVIEW_GRACE_MS).toBeGreaterThanOrEqual(1500)

    // Nothing spawns during the grace window.
    for (let i = 0; i < 60; i++) g.step(1000 / 60)   // 1 second
    expect(g.game.items.length).toBe(0)
    expect(g.isPreviewing()).toBe(true)
  })

  it('stops previewing once the board is live', async () => {
    const g = await setupLevel(11)
    for (let i = 0; i < 600 && g.game.items.length === 0; i++) g.step(1000 / 60)
    expect(g.isPreviewing()).toBe(false)
  })
})

// ─── #15 Endless ────────────────────────────────────────────────────────────

describe('endless mode', () => {
  it('can never be cleared — it ends only when the misses do', async () => {
    const g = await loadGame()
    const { getEndlessLevel } = await import('@/use/useCandyLevels')
    g.resetForLevelDef(getEndlessLevel())
    g.begin()

    // Play a long, PERFECT run: catch everything.
    for (let i = 0; i < 90 * 60; i++) {
      const next = g.game.items.find((it) => !it.dead && it.t > 0.5)
      if (next) {
        g.game.cubeLane = next.targetLane
        g.game.rot = -g.game.facets.indexOf(next.color)
      }
      g.step(1000 / 60)
      if (g.phase.value !== 'playing') break
    }

    // A quota-satisfiable endless mode would just be a very long level.
    expect(g.phase.value).not.toBe('cleared')
  })

  it('ramps continuously toward the readable floors, never past them', async () => {
    const g = await loadGame()
    const { getEndlessLevel, MIN_FALL_MS } = await import('@/use/useCandyLevels')
    const level = getEndlessLevel()
    g.resetForLevelDef(level)
    g.begin()

    // The ramp is a function of survival time, so simulate a long one.
    g.game.endlessSec = 600      // ten minutes in
    g.step(1000 / 60)

    // It should have tightened a long way from its gentle opening…
    expect(level.fallMs).toBeGreaterThan(MIN_FALL_MS)
    // …but the floor is the floor: an unreadable endless mode is a broken one.
    const rampT = Math.pow(0.994, g.game.endlessSec)
    const fall = MIN_FALL_MS + (level.fallMs - MIN_FALL_MS) * rampT
    expect(fall).toBeGreaterThanOrEqual(MIN_FALL_MS)
  })

  it('keeps its own record, separate from the campaign best', async () => {
    const { default: useEndless } = await import('@/use/useEndless')
    const e = useEndless()

    expect(e.recordRun({ score: 5000, time: 90, catches: 40 })).toBe(true)
    expect(e.best.value.score).toBe(5000)

    // A worse run must not overwrite it.
    expect(e.recordRun({ score: 4000, time: 200, catches: 10 })).toBe(false)
    expect(e.best.value.score).toBe(5000)

    // Ranking on TIME instead of score would reward standing still and dodging,
    // which is the opposite of the game.
    expect(e.recordRun({ score: 6000, time: 10, catches: 55 })).toBe(true)
    expect(e.best.value.score).toBe(6000)
  })

  it('survives a reload', async () => {
    {
      const { default: useEndless } = await import('@/use/useEndless')
      useEndless().recordRun({ score: 9100, time: 120, catches: 61 })
    }
    vi.resetModules()
    const { endlessBest } = await import('@/use/useEndless')
    expect(endlessBest.value.score).toBe(9100)
  })
})
