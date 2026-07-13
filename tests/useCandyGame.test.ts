import { beforeEach, describe, expect, it, vi } from 'vitest'

// The rotation maths is the single highest-leverage piece of logic in the game:
// an off-by-one in `topColor()` makes every catch resolve against the wrong
// facet, which does not crash and does not fail a typecheck — it just makes the
// game quietly, unplayably wrong. These tests pin it.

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

const load = async () => await import('@/use/useCandyGame')

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})

describe('cube rotation → catching surface', () => {
  it('maps rotation to the facet actually facing UP', async () => {
    const { game, topColor, resetForLevel, begin, rotate } = await load()
    resetForLevel(1)
    begin()

    // Pin the facets so the assertions are about the MATHS, not the shuffle.
    game.facets = ['green', 'pink', 'blue', 'yellow']
    game.rot = 0

    // Facet i sits at local direction i (0=up, 1=right, 2=down, 3=left).
    // Turning the square clockwise by one quarter-turn brings the facet that
    // was on the LEFT (index 3) around to the top.
    expect(topColor()).toBe('green')
    rotate(1)
    expect(topColor()).toBe('yellow') // was left
    rotate(1)
    expect(topColor()).toBe('blue')   // was down
    rotate(1)
    expect(topColor()).toBe('pink')   // was right
    rotate(1)
    expect(topColor()).toBe('green')  // full turn — back to the start
  })

  it('handles counter-clockwise and large negative rotations', async () => {
    const { game, topColor, resetForLevel, begin, rotate } = await load()
    resetForLevel(1)
    begin()
    game.facets = ['green', 'pink', 'blue', 'yellow']
    game.rot = 0

    rotate(-1)
    expect(topColor()).toBe('pink')

    // The modulo must survive an arbitrarily negative rotation count — a plain
    // `%` in JS returns a NEGATIVE remainder, which would index out of bounds.
    game.rot = -403
    expect(['green', 'pink', 'blue', 'yellow']).toContain(topColor())
    expect(topColor()).toBe(game.facets[((-game.rot % 4) + 4) % 4])
  })

  it('refuses rotation unless the level is actually being played', async () => {
    const { game, resetForLevel, rotate, phase } = await load()
    resetForLevel(1)
    expect(phase.value).toBe('idle')
    const before = game.rot
    rotate(1)
    expect(game.rot).toBe(before) // idle → input is inert
  })
})

describe('level lifecycle', () => {
  it('resets every counter when a level loads', async () => {
    const { resetForLevel, score, combo, misses, caught, phase } = await load()
    resetForLevel(5)
    expect(score.value).toBe(0)
    expect(combo.value).toBe(0)
    expect(misses.value).toBe(0)
    expect(caught.pink).toBe(0)
    expect(phase.value).toBe('idle')
  })

  it('a rewarded continue keeps quota progress but restores the miss budget', async () => {
    const g = await load()
    g.resetForLevel(1)
    g.begin()

    g.caught.pink = 2
    g.misses.value = 99
    g.phase.value = 'failed'

    g.revive()

    expect(g.phase.value).toBe('playing')
    expect(g.misses.value).toBe(0)   // budget handed back
    expect(g.caught.pink).toBe(2)    // …but the catches are KEPT — that's the
                                     // entire value proposition of the watch
  })

  it('does not advance the simulation while the game is paused', async () => {
    const { game, resetForLevel, begin, step } = await load()
    const { isAdShowing } = await import('@/use/useGamePause')

    resetForLevel(1)
    begin()
    step(500)
    const ranClock = game.clock
    expect(ranClock).toBeGreaterThan(0)

    isAdShowing.value = true // an ad is on screen
    step(500)
    expect(game.clock).toBe(ranClock) // frozen — no physics under an ad
    isAdShowing.value = false
  })
})

describe('lane movement', () => {
  it('starts in the middle lane and steps one lane per input', async () => {
    const { game, resetForLevel, begin, moveLane } = await load()
    resetForLevel(1)
    begin()

    expect(game.cubeLane).toBe(1)
    moveLane(-1)
    expect(game.cubeLane).toBe(0)
    moveLane(1)
    moveLane(1)
    expect(game.cubeLane).toBe(2)
  })

  it('refuses to move past the edge lanes rather than wrapping', async () => {
    const { game, resetForLevel, begin, moveLane } = await load()
    resetForLevel(1)
    begin()

    moveLane(-1)
    moveLane(-1)
    moveLane(-1)
    expect(game.cubeLane).toBe(0) // clamped, NOT wrapped round to lane 2

    moveLane(1); moveLane(1); moveLane(1); moveLane(1)
    expect(game.cubeLane).toBe(2)
  })

  it('is inert unless the level is being played', async () => {
    const { game, resetForLevel, moveLane, phase } = await load()
    resetForLevel(1)
    expect(phase.value).toBe('idle')
    moveLane(1)
    expect(game.cubeLane).toBe(1)
  })
})

describe('catch resolution — three outcomes', () => {
  /** Drop one item of `color` into `lane` and run it to the cube. */
  const dropItem = async (
    g: Awaited<ReturnType<typeof load>>,
    color: 'green' | 'pink' | 'blue' | 'yellow',
    lane: number
  ) => {
    g.game.items.push({
      id: 999, color, t: 0.999, lane, targetLane: lane, spin: 0, dead: false
    })
    g.step(1000 / 60) // one frame is enough to push t past 1 and resolve it
  }

  it('right lane + right colour → CATCH', async () => {
    const g = await load()
    g.resetForLevel(1)
    g.begin()
    g.game.facets = ['pink', 'green', 'blue', 'yellow']
    g.game.rot = 0            // pink is up
    g.game.cubeLane = 2

    await dropItem(g, 'pink', 2)

    expect(g.caught.pink).toBe(1)
    expect(g.misses.value).toBe(0)
    expect(g.combo.value).toBe(1)
  })

  it('right lane + WRONG colour → wrong-colour collision (cube shakes)', async () => {
    const g = await load()
    g.resetForLevel(1)
    g.begin()
    g.game.facets = ['pink', 'green', 'blue', 'yellow']
    g.game.rot = 0            // pink is up
    g.game.cubeLane = 2
    g.game.shake = 0

    await dropItem(g, 'blue', 2)

    expect(g.caught.blue).toBe(0)
    expect(g.misses.value).toBe(1)
    // GDD 2.1: a failure catch shakes the cube. It was hit, so it reacts.
    expect(g.game.shake).toBeGreaterThan(0)
  })

  it('WRONG lane → missed outright, and the cube is NOT shaken', async () => {
    const g = await load()
    g.resetForLevel(1)
    g.begin()
    g.game.facets = ['pink', 'green', 'blue', 'yellow']
    g.game.rot = 0            // pink is up — the colour WOULD have matched
    g.game.cubeLane = 0       // …but the cube is nowhere near it
    g.game.shake = 0

    await dropItem(g, 'pink', 2)

    expect(g.caught.pink).toBe(0)
    expect(g.misses.value).toBe(1)
    // The candy never reached the cube, so shaking the cube would be a lie
    // about what just happened.
    expect(g.game.shake).toBe(0)
  })

  it('resolves against the LOGICAL lane, so a last-instant move still counts', async () => {
    const g = await load()
    g.resetForLevel(1)
    g.begin()
    g.game.facets = ['pink', 'green', 'blue', 'yellow']
    g.game.rot = 0
    g.game.cubeLane = 1
    g.game.cubeLaneVisual = 1  // the slide animation has not even begun

    g.moveLane(1)              // player dives right at the last moment
    await dropItem(g, 'pink', 2)

    // The catch lands even though the cube is still visually mid-slide — input
    // must not have to wait out an animation.
    expect(g.caught.pink).toBe(1)
    expect(g.misses.value).toBe(0)
  })
})

describe('particle feedback', () => {
  const drop = (
    g: Awaited<ReturnType<typeof load>>,
    color: 'green' | 'pink' | 'blue' | 'yellow',
    lane: number
  ) => {
    g.game.items.push({ id: Math.random(), color, t: 0.999, lane, targetLane: lane, spin: 0, dead: false })
    g.step(1000 / 60)
  }
  const liveShapes = (g: Awaited<ReturnType<typeof load>>) =>
    new Set(g.game.particles.filter((p) => p.life > 0).map((p) => p.shape))

  const setup = async () => {
    const g = await load()
    g.resetForLevel(1)
    g.begin()
    g.game.facets = ['pink', 'green', 'blue', 'yellow']
    g.game.rot = 0        // pink is up
    g.game.cubeLane = 1
    return g
  }

  it('a catch emits a shockwave ring and luminous debris — and never smoke', async () => {
    const g = await setup()
    drop(g, 'pink', 1)                       // correct lane + colour

    const shapes = liveShapes(g)
    expect(shapes.has('ring')).toBe(true)    // the impact punch
    expect(shapes.has('spark')).toBe(true)
    expect(shapes.has('smoke')).toBe(false)  // smoke is a FAILURE cue only
  })

  it('a miss emits smoke and dull debris — and never stars or streaks', async () => {
    const g = await setup()
    drop(g, 'blue', 1)                       // right lane, WRONG colour

    const shapes = liveShapes(g)
    expect(shapes.has('smoke')).toBe(true)   // the "that was bad" cue
    expect(shapes.has('shard')).toBe(true)
    // Stars and streaks are celebratory shapes. If a failure could emit them,
    // a miss would read as a reward at a glance.
    expect(shapes.has('star')).toBe(false)
    expect(shapes.has('streak')).toBe(false)
  })

  it('miss debris is dull and heavy; catch debris is bright', async () => {
    const miss = await setup()
    drop(miss, 'blue', 1)
    const missBits = miss.game.particles.filter((p) => p.life > 0 && p.shape === 'shard')
    for (const p of missBits) {
      expect(p.glow).toBeLessThan(0.5)   // barely luminous
      expect(p.grav).toBeGreaterThan(2)  // sags hard
    }

    const hit = await setup()
    drop(hit, 'pink', 1)
    const lit = hit.game.particles.filter((p) => p.life > 0 && p.shape === 'spark')
    expect(lit.some((p) => p.glow >= 1)).toBe(true)
  })

  it('consecutive catches never repeat the same burst STYLE back to back', async () => {
    const g = await setup()
    const styles: (string | null)[] = []

    for (let i = 0; i < 10; i++) {
      drop(g, 'pink', 1)
      styles.push(g.getLastBurstStyle())
    }

    // A back-to-back repeat is exactly what the eye reads as "canned", so the
    // picker explicitly refuses one. (The shape-set is a leaky proxy for style —
    // `pop` and `confetti` emit the same SHAPES, just very differently — which is
    // why this asserts against the style itself.)
    for (let i = 1; i < styles.length; i++) {
      expect(styles[i]).not.toBe(styles[i - 1])
    }
    // …and across a run it should actually visit several of the four.
    expect(new Set(styles).size).toBeGreaterThan(1)
  })
})

describe('cube tweens never overshoot', () => {
  /** Run the sim for `ms` and return the peak value `read` ever reached. */
  const peakOver = (
    g: Awaited<ReturnType<typeof load>>,
    ms: number,
    read: () => number
  ): number => {
    let peak = -Infinity
    for (let t = 0; t < ms; t += 1000 / 60) {
      g.step(1000 / 60)
      peak = Math.max(peak, read())
    }
    return peak
  }

  it('the lane slide settles on its target without sailing past it', async () => {
    const g = await load()
    g.resetForLevel(1)
    g.begin()

    g.moveLane(1) // lane 1 → 2
    const peak = peakOver(g, 1000, () => g.game.cubeLaneVisual)

    // Lane position is INFORMATION, not juice. A cube drawn in a lane it is not
    // logically in makes "which lane am I in?" unanswerable by looking.
    expect(peak).toBeLessThanOrEqual(2.001)
    expect(g.game.cubeLaneVisual).toBeCloseTo(2, 2)
  })

  it('the turn settles on its target without wobbling past it', async () => {
    const g = await load()
    g.resetForLevel(1)
    g.begin()

    g.rotate(1)
    const peak = peakOver(g, 1000, () => g.game.rotVisual)

    // The spin used to overshoot and ring, which fought the player for attention
    // at the exact moment they were reading the cube's face.
    expect(peak).toBeLessThanOrEqual(1.001)
    expect(g.game.rotVisual).toBeCloseTo(1, 2)
  })

  it('turns fast — a quarter turn is essentially done within ~150ms', async () => {
    const g = await load()
    g.resetForLevel(1)
    g.begin()
    g.rotate(1)
    for (let t = 0; t < 150; t += 1000 / 60) g.step(1000 / 60)
    // Snappy: input must not feel like it is waiting out an animation.
    expect(g.game.rotVisual).toBeGreaterThan(0.9)
  })
})

describe('rubber-band time scale', () => {
  it('slows candy and spawning, but NOT the controls', async () => {
    const g = await load()
    const { setTimeScale } = g

    // Baseline: how far an item falls in 1s at full speed.
    g.resetForLevel(1)
    g.begin()
    setTimeScale(1)
    g.game.items.push({ id: 1, color: 'pink', t: 0, lane: 1, targetLane: 1, spin: 0, dead: false })
    for (let i = 0; i < 60; i++) g.step(1000 / 60)
    const fullSpeedT = g.game.items[0]?.t ?? 1

    // Same second, at 70%.
    g.resetForLevel(1)
    g.begin()
    setTimeScale(0.7)
    g.game.items.push({ id: 2, color: 'pink', t: 0, lane: 1, targetLane: 1, spin: 0, dead: false })
    for (let i = 0; i < 60; i++) g.step(1000 / 60)
    const slowedT = g.game.items[0]?.t ?? 1

    // Candy really is 30% slower.
    expect(slowedT).toBeCloseTo(fullSpeedT * 0.7, 2)

    // …but the cube still turns at full speed. "Slow the game down" must mean
    // the player gets more time to THINK, not that their controls turn to
    // treacle — scaling the input tweens too would make an assisted level feel
    // laggy and broken, the exact opposite of the help it is trying to give.
    g.rotate(1)
    for (let i = 0; i < 9; i++) g.step(1000 / 60) // ~150ms
    expect(g.game.rotVisual).toBeGreaterThan(0.9)

    setTimeScale(1)
  })

  it('clamps the scale so it can never speed the game UP', async () => {
    const g = await load()
    g.setTimeScale(3)
    expect(g.timeScale).toBe(1)
    g.setTimeScale(0)
    expect(g.timeScale).toBe(1)
    g.setTimeScale(0.6)
    expect(g.timeScale).toBeCloseTo(0.6, 5)
    g.setTimeScale(1)
  })
})
