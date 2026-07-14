import { ref, reactive, computed, type Ref } from 'vue'
import {
  getLevel, totalQuota, levelColors, CANDY_COLORS,
  LANE_COUNT, LANES, START_LANE, laneX,
  MIN_FALL_MS, MIN_SPAWN_INTERVAL_MS,
  type CandyColor, type LevelDef
} from '@/use/useCandyLevels'
import useSounds from '@/use/useSound'
import { useScreenshake } from '@/use/useScreenshake'
import { isGamePaused } from '@/use/useGamePause'

// ─── Candy Crusher engine ───────────────────────────────────────────────────
//
// One fixed-step logic loop (120 Hz accumulator) driven from a single RAF in
// the scene; the renderer (`useCandyArt`) reads the same plain `game` object.
//
// **The hot path deliberately bypasses Vue reactivity.** Items, particles and
// float-texts live in plain arrays on the module-level `game` object and are
// mutated in place. Only the handful of values the HUD actually renders
// (score, combo, misses, per-colour caught counts, phase) are refs. Making the
// item list reactive would fire a dependency notification for every particle
// integration — several hundred per frame.
//
// **Motion is parameterised by TIME, not pixels.** An item carries `t` ∈ [0,1],
// its progress from spawn node to the cube's catching face, advanced by
// `dt / level.fallMs`. `itemPos()` maps that onto the current playfield rect at
// draw time. A 320×658 phone and a 4K desktop therefore play identically — a
// px/s fall speed would make tall screens strictly harder.
//
// **Three lanes.** Candy falls down one of three fixed columns; the cube slides
// between them. Every item is therefore two decisions — be in its lane, and have
// its colour facing up — and there are three distinct outcomes rather than two:
//   • right lane + right colour → CATCH
//   • right lane + wrong colour → wrong-colour collision (the cube shakes)
//   • wrong lane                → the item is missed outright (GDD's "completely
//     missed"), and it detonates on the floor where it lands.

export type Phase = 'idle' | 'playing' | 'cleared' | 'failed'

/** What a falling object IS. `candy` is caught; `bomb` must be dodged; `golden`
 *  is candy worth three. */
export type ItemKind = 'candy' | 'bomb' | 'golden'

export interface Item {
  id: number
  kind: ItemKind
  color: CandyColor
  /** 0 → 1 progress along the trajectory, spawn node to cube face. */
  t: number
  /** Lane it launched from — the renderer pulses that spawn node. */
  lane: number
  /** Lane it will LAND in. Differs from `lane` on a cross-lane item, which
   *  curves out of its spawn column during the fall. This is the lane the cube
   *  has to be standing in, and it is decided at spawn — never mid-flight, so a
   *  player who reads the arc is never cheated. */
  targetLane: number
  /** Free-running phase for the sprite's idle bob/spin. */
  spin: number
  /** Set the frame the item resolves, so the renderer can pop it out. */
  dead: boolean
  /** True once Auto-Pilot has solved this item, so it can't burn two charges
   *  on the same candy. */
  autoPiloted?: boolean
}

/** How many quota ticks one golden candy is worth. */
export const GOLDEN_VALUE = 3

/**
 * Particle shapes. Having several is what stops a burst reading as "a puff of
 * identical dots" — the eye latches onto the DIFFERENCES between marks, so a
 * mix of a few shapes at different sizes looks dramatically richer than more
 * copies of one shape (and costs the same).
 */
export type ParticleShape =
  | 'spark'    // glowing dot — the bright core of every burst
  | 'shard'    // tumbling chip of the candy itself
  | 'ring'     // expanding shockwave ring, drawn as a stroke
  | 'star'     // 4-point twinkle
  | 'streak'   // motion-stretched dash, oriented along its velocity
  | 'smoke'    // soft dark puff that swells and rises (failure only)

export interface Particle {
  x: number; y: number       // normalised playfield coords
  vx: number; vy: number     // normalised units / second
  life: number; maxLife: number
  size: number
  color: string
  shape: ParticleShape
  rot: number; rotVel: number
  /** Gravity multiplier. Negative = the mark rises (smoke). */
  grav: number
  /** Velocity retained per second: 0.02 brakes hard, 0.9 barely slows. */
  drag: number
  /** Size multiplier at end of life. >1 swells (rings, smoke), <1 shrinks. */
  growth: number
  /** Extra brightness for the additive pass. */
  glow: number
}

export interface FloatText {
  text: string
  x: number; y: number
  life: number; maxLife: number
  color: string
  scale: number
}

// ─── Pools ──────────────────────────────────────────────────────────────────
// Fixed-capacity, index-swept pools. Nothing is allocated during play: a burst
// reuses dead slots, and when the pool is saturated the oldest particle is
// recycled rather than growing the array (a sustained 60-catch combo would
// otherwise let GC hitch the frame).
const MAX_PARTICLES = 320
const MAX_FLOATS = 6

const makeParticle = (): Particle => ({
  x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 0,
  color: '#fff', shape: 'spark', rot: 0, rotVel: 0,
  grav: 0, drag: 0.02, growth: 1, glow: 1
})
const makeFloat = (): FloatText => ({
  text: '', x: 0, y: 0, life: 0, maxLife: 1, color: '#fff', scale: 1
})

/** The mutable world the renderer draws. Plain object on purpose — see the
 *  file header. */
export const game = {
  items: [] as Item[],
  particles: Array.from({ length: MAX_PARTICLES }, makeParticle),
  floats: Array.from({ length: MAX_FLOATS }, makeFloat),

  /** Integer facet rotation. Negative = counter-clockwise. */
  rot: 0,
  /** Tweened rotation in the same units as `rot`, chasing it with overshoot. */
  rotVisual: 0,
  rotVel: 0,
  /** Colour bound to each LOCAL facet index (0=up, 1=right, 2=down, 3=left at
   *  rotation 0). Fixed for the run; the SQUARE turns, not the paint. */
  facets: ['green', 'pink', 'blue', 'yellow'] as CandyColor[],

  /** Lane the cube is standing in (integer, 0..LANE_COUNT-1). This is the
   *  LOGICAL position — catches resolve against it, so a lane change registers
   *  the instant the key is pressed rather than when the slide animation ends. */
  cubeLane: START_LANE,
  /** Tweened lane, chasing `cubeLane`. Fractional mid-slide; the renderer reads
   *  THIS for the cube's x so the movement is smooth. */
  cubeLaneVisual: START_LANE as number,
  cubeLaneVel: 0,

  /** Horizontal cube shake on a wrong-colour hit (GDD 2.1 "failure catch"). */
  shake: 0,
  /** Squash-and-stretch impulse on a successful catch. */
  squash: 0,
  /** Rim-light flash: >0 on a catch (white), <0 on a miss (red). */
  flash: 0,
  /** Guide-node pulse energy, one per lane. */
  nodePulse: [0, 0, 0] as number[],
  /** Full-screen error vignette, decays after a miss. */
  errorGlow: 0,
  /** Blue rim flash when the Shield booster eats a miss. */
  shieldFlash: 0,
  /** Cyan sweep when Auto-Pilot takes the wheel. */
  autoPilotFlash: 0,
  /** Free-running clock (seconds) — drives ambient shimmer in the renderer. */
  clock: 0,

  // ─── Boosters (armed before the level, consumed during it) ───
  /** Shield: extra misses the level can absorb before it fails. */
  shieldCharges: 0,
  /** Misses that the Shield paid for. Refunded against the FAIL threshold but
   *  not against the star rating — see `onMiss`. */
  shieldedMisses: 0,
  /** Auto-Pilot: items it will still solve for you (lane + colour). */
  autoPilotCharges: 0,

  /** Combo shield (streak insurance) — once per level. */
  comboShieldUsed: false,

  /** Seconds of ENDLESS survived — drives the continuous ramp and the score. */
  endlessSec: 0,

  /**
   * The next few items, rolled BEFORE they spawn.
   *
   * Two jobs. It backs the level-start preview (the player sees the opening
   * three coming and can plan a first move instead of reacting to a surprise),
   * and it means the preview cannot lie: the queue IS what spawns.
   */
  preview: [] as Array<{ kind: ItemKind; color: CandyColor; lane: number }>,

  // ─── Tutorial (first-ever level only) ───
  /** While true the closest item is HELD in mid-air and the renderer dims
   *  everything except it and the cube. Cleared once the player solves it. */
  tutorialHold: false,

  /** Level being played. */
  level: getLevel(1) as LevelDef
}

/** Combo at which streak insurance arms, and what a saved streak drops to. */
export const COMBO_SHIELD_MIN = 10
export const COMBO_SHIELD_KEEP = 5
/** Where the tutorial freezes the first candy — low enough that the player can
 *  see it bearing down on them, high enough that they still have room to act. */
const TUTORIAL_HOLD_T = 0.55

let nextItemId = 1
let particleCursor = 0
let floatCursor = 0

// ─── HUD-facing reactive state ──────────────────────────────────────────────

export const phase: Ref<Phase> = ref('idle')
export const score = ref(0)
export const combo = ref(0)
export const misses = ref(0)
/** Per-colour catches this level. Reactive so the target bar ticks live. */
export const caught = reactive<Record<CandyColor, number>>({
  green: 0, pink: 0, blue: 0, yellow: 0
})
/** Peak combo this level (banked into the personal best on finish). */
export const peakCombo = ref(0)
/** Level definition, exposed for the HUD (quotas, theme, maxMisses). */
export const currentLevel: Ref<LevelDef> = ref(getLevel(1))

/** Score multiplier from the current combo, capped so a long clean streak
 *  can't run away with the scoreboard. */
export const comboMult = computed(() => Math.min(4, 1 + combo.value * 0.15))

/** Items caught / items required — drives the bottom progress slider (GDD 3.2). */
export const levelProgress = computed(() => {
  const total = totalQuota(currentLevel.value)
  if (total <= 0) return 0
  let done = 0
  for (const c of CANDY_COLORS) {
    done += Math.min(caught[c], currentLevel.value.quotas[c] ?? 0)
  }
  return Math.min(1, done / total)
})

/** True once every colour's quota is filled. */
export const isQuotaComplete = computed(() => {
  for (const c of CANDY_COLORS) {
    if (caught[c] < (currentLevel.value.quotas[c] ?? 0)) return false
  }
  return true
})

/** Misses left before the level FAILS. Shield-absorbed misses are refunded here
 *  (they still count against the star rating — see `onMiss`), and the remaining
 *  shield charges add to the budget, so the meter shows the truth. */
export const missesLeft = computed(() =>
  Math.max(0, currentLevel.value.maxMisses - misses.value + shieldedMissesRef.value) + shieldChargesRef.value
)

// The engine's hot state is a plain object (no reactivity — see the file
// header), but the HUD needs these two values to tick live. Mirrored into refs
// at the end of each tick rather than making the whole `game` object reactive,
// which would fire a notification per particle.
const shieldChargesRef = ref(0)
const shieldedMissesRef = ref(0)
/** Blue pips on the miss meter — one per unused Shield charge. */
export const shieldPips = computed(() => shieldChargesRef.value)

/** The colour currently facing UP — the catching surface.
 *
 *  `facets[i]` is painted on the facet whose local direction is `i`. Turning
 *  the square by `rot` quarter-turns sends local direction `i` to world
 *  direction `i + rot`, so the facet now pointing at world-up (0) is the one
 *  with local index `-rot` (mod 4). */
export const topColor = (): CandyColor =>
  game.facets[((-game.rot % 4) + 4) % 4]!

/** Reactive mirror of `topColor()` — the HUD highlights the matching chip. */
export const topColorRef: Ref<CandyColor> = ref('green')

// ─── Trajectories ───────────────────────────────────────────────────────────

const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2

/**
 * Normalised playfield position of an item at progress `t`.
 * Returns coordinates in 0..1 space; the renderer maps them onto the current
 * playfield rect. `cubeY` is where the catching face sits (also normalised).
 *
 * A cross-lane item eases from its spawn lane to its target lane over the whole
 * fall. The ease is deliberately front-loaded-slow / back-loaded-slow (cubic
 * in-out): the item commits to its new column EARLY and visibly, so the player
 * can read the destination and reposition. A linear slide (or worse, a late
 * jump) would be indistinguishable from cheating.
 */
export const itemPos = (
  item: Item,
  _level: LevelDef,
  cubeY: number
): { x: number; y: number } => {
  const from = laneX(item.lane)
  const to = laneX(item.targetLane)
  return {
    x: from + (to - from) * easeInOutCubic(item.t),
    y: item.t * cubeY
  }
}

/** Normalised x of the cube right now (fractional while it slides). */
export const cubeX = (): number => laneX(game.cubeLaneVisual)

// ─── VFX spawners ───────────────────────────────────────────────────────────

/**
 * Playfield aspect (width / height), published by the renderer.
 *
 * Particle positions are normalised per-axis (x over the playfield WIDTH, y over
 * its HEIGHT), so a velocity that is equal in both axes covers different pixel
 * distances on a non-square playfield — a radial burst would render as an
 * ellipse, badly squashed in portrait. Scaling the y-velocity by the aspect at
 * spawn (and gravity by it per tick) makes the motion isotropic in PIXELS again,
 * whatever the viewport. Everything else stays resolution-independent.
 */
export let viewAspect = 0.6
export const setViewAspect = (a: number): void => {
  if (Number.isFinite(a) && a > 0) viewAspect = a
}

/**
 * Gameplay time scale — the rubber-band assist (see `useCandyProgress`). 1 is
 * full speed; 0.85 means candy falls and spawns 15% slower.
 *
 * It scales the GAMEPLAY clock only — how fast candy descends and how often it
 * spawns. It deliberately does NOT touch the cube's rotation/slide tweens, the
 * particles, or the impulse decays.
 *
 * That distinction matters: "slow the game down" must mean the player gets more
 * time to THINK, not that their controls turn to treacle. Scaling the input
 * tweens too would make an assisted level feel laggy and broken — the exact
 * opposite of the help it is trying to give.
 */
export let timeScale = 1
export const setTimeScale = (s: number): void => {
  timeScale = Number.isFinite(s) && s > 0 ? Math.min(1, Math.max(0.4, s)) : 1
}

interface ParticleOpts {
  x: number; y: number
  vx: number; vy: number
  life: number
  size: number
  color: string
  shape: ParticleShape
  grav?: number
  drag?: number
  growth?: number
  glow?: number
  rot?: number
  rotVel?: number
}

const spawnParticle = (o: ParticleOpts): void => {
  const p = game.particles[particleCursor]!
  particleCursor = (particleCursor + 1) % MAX_PARTICLES
  p.x = o.x; p.y = o.y
  p.vx = o.vx
  // Aspect-correct the vertical velocity so a radial burst stays CIRCULAR in
  // pixels on a tall portrait board (see `setViewAspect`).
  p.vy = o.vy * viewAspect
  p.life = o.life; p.maxLife = o.life
  p.size = o.size
  p.color = o.color
  p.shape = o.shape
  p.grav = o.grav ?? 0
  p.drag = o.drag ?? 0.02
  p.growth = o.growth ?? 1
  p.glow = o.glow ?? 1
  p.rot = o.rot ?? Math.random() * Math.PI * 2
  p.rotVel = o.rotVel ?? (Math.random() - 0.5) * 12
}

const rand = (a: number, b: number): number => a + Math.random() * (b - a)
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)]!

const WHITE = '#ffffff'

// ─── Catch VFX ──────────────────────────────────────────────────────────────
//
// Four burst STYLES, picked at random per catch and never repeating back to
// back. Two consecutive catches should not look like a copy-paste of each other
// — the variation BETWEEN emissions is most of what makes feedback feel
// expensive, far more than raw particle count. Each style then randomises its
// own angles, speeds, sizes and lifetimes, so even the same style twice differs.
//
// All four share a signature so a catch is instantly recognisable: a white-hot
// core flash, a shockwave ring, the candy's own colour on the debris, and an
// upward bias — the burst blooms UP off the cube rather than dribbling down it.

export type BurstStyle = 'bloom' | 'confetti' | 'starburst' | 'pop'
const BURST_STYLES: readonly BurstStyle[] = ['bloom', 'confetti', 'starburst', 'pop']
let lastBurstStyle: BurstStyle | null = null

/** The style the most recent catch used. Exposed so a test can assert the
 *  no-repeat rule directly — the shape-set is a leaky proxy for it (`pop` and
 *  `confetti` happen to emit the same shapes, just very differently). */
export const getLastBurstStyle = (): BurstStyle | null => lastBurstStyle

/** Shockwave ring — the punch that sells the impact. */
const spawnShockRing = (x: number, y: number, color: string, scale: number): void => {
  spawnParticle({
    x, y, vx: 0, vy: 0,
    life: rand(0.24, 0.34),
    size: 0.012 * scale,
    color,
    shape: 'ring',
    drag: 1,
    growth: rand(5.5, 7.5),
    glow: 1.4
  })
}

/**
 * The successful-catch burst. `intensity` (0..1, from the combo) scales count
 * and energy, so a hot streak visibly escalates without changing the effect's
 * character.
 */
const burstCatch = (x: number, y: number, color: string, intensity: number): void => {
  let style = pick(BURST_STYLES)
  if (style === lastBurstStyle) {
    style = pick(BURST_STYLES.filter((s) => s !== lastBurstStyle))
  }
  lastBurstStyle = style

  const boost = 1 + intensity * 0.6
  spawnShockRing(x, y, color, boost)

  // White-hot core: the flash at t=0 that makes the impact read before any of
  // the debris has had time to move.
  for (let i = 0; i < 3; i++) {
    spawnParticle({
      x, y,
      vx: rand(-0.06, 0.06), vy: rand(-0.06, 0.02),
      life: rand(0.10, 0.18),
      size: rand(0.012, 0.020) * boost,
      color: WHITE,
      shape: 'spark',
      drag: 0.01,
      growth: 0.3,
      glow: 1.6
    })
  }

  if (style === 'bloom') {
    // Even radial ring of sparks + slow drifting stars. Clean, symmetrical.
    const n = Math.round(rand(14, 18) * boost)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.18, 0.18)
      const sp = rand(0.20, 0.42) * boost
      spawnParticle({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.10,
        life: rand(0.40, 0.70),
        size: rand(0.005, 0.011),
        color: Math.random() < 0.25 ? WHITE : color,
        shape: 'spark',
        drag: 0.03, grav: 0.35, growth: 0.4, glow: 1.1
      })
    }
    for (let i = 0; i < 4; i++) {
      const a = rand(0, Math.PI * 2)
      spawnParticle({
        x, y,
        vx: Math.cos(a) * rand(0.06, 0.14), vy: Math.sin(a) * rand(0.06, 0.14) - 0.05,
        life: rand(0.5, 0.8),
        size: rand(0.010, 0.016),
        color,
        shape: 'star',
        drag: 0.08, growth: 0.2, glow: 1.3
      })
    }
    return
  }

  if (style === 'confetti') {
    // A fountain of tumbling shards — the candy visibly breaking apart.
    const n = Math.round(rand(12, 16) * boost)
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + rand(-1.05, 1.05)
      const sp = rand(0.24, 0.52) * boost
      spawnParticle({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: rand(0.55, 0.95),
        size: rand(0.008, 0.015),
        color: Math.random() < 0.2 ? WHITE : color,
        shape: 'shard',
        drag: 0.55, grav: 1.5, rotVel: rand(-14, 14), growth: 0.85, glow: 0.8
      })
    }
    for (let i = 0; i < 6; i++) {
      const a = rand(0, Math.PI * 2)
      const sp = rand(0.15, 0.3)
      spawnParticle({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.08,
        life: rand(0.3, 0.5),
        size: rand(0.005, 0.009),
        color,
        shape: 'spark',
        drag: 0.02, glow: 1.1
      })
    }
    return
  }

  if (style === 'starburst') {
    // Long streaks fired along a few spokes + twinkles. Reads as "sharp".
    const spokes = Math.round(rand(5, 8))
    const base = rand(0, Math.PI * 2)
    for (let i = 0; i < spokes; i++) {
      const a = base + (i / spokes) * Math.PI * 2 + rand(-0.1, 0.1)
      const sp = rand(0.42, 0.72) * boost
      spawnParticle({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.06,
        life: rand(0.24, 0.40),
        size: rand(0.010, 0.018),
        color: Math.random() < 0.3 ? WHITE : color,
        shape: 'streak',
        drag: 0.01, growth: 0.15, glow: 1.4
      })
      spawnParticle({
        x, y,
        vx: Math.cos(a) * sp * 0.45, vy: Math.sin(a) * sp * 0.45,
        life: rand(0.35, 0.6),
        size: rand(0.005, 0.009),
        color,
        shape: 'spark',
        drag: 0.03, grav: 0.4
      })
    }
    for (let i = 0; i < Math.round(rand(3, 6)); i++) {
      const a = rand(0, Math.PI * 2)
      spawnParticle({
        x, y,
        vx: Math.cos(a) * rand(0.05, 0.18), vy: Math.sin(a) * rand(0.05, 0.18) - 0.06,
        life: rand(0.45, 0.75),
        size: rand(0.009, 0.015),
        color: WHITE,
        shape: 'star',
        drag: 0.06, rotVel: rand(-5, 5), growth: 0.25, glow: 1.5
      })
    }
    return
  }

  // 'pop' — dense, short, punchy. Plain on its own, which is exactly why it
  // only ever turns up as one of four.
  const n = Math.round(rand(18, 24) * boost)
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2)
    const sp = rand(0.10, 0.50) * boost
    spawnParticle({
      x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.12,
      life: rand(0.22, 0.48),
      size: rand(0.004, 0.010),
      color: Math.random() < 0.3 ? WHITE : color,
      shape: 'spark',
      drag: 0.015, grav: 0.5, growth: 0.3, glow: 1.2
    })
  }
  for (let i = 0; i < 3; i++) {
    const a = rand(0, Math.PI * 2)
    spawnParticle({
      x, y,
      vx: Math.cos(a) * rand(0.2, 0.36), vy: Math.sin(a) * rand(0.2, 0.36),
      life: rand(0.4, 0.7),
      size: rand(0.008, 0.013),
      color,
      shape: 'shard',
      drag: 0.5, grav: 1.3, rotVel: rand(-12, 12), glow: 0.7
    })
  }
}

// ─── Failure VFX ────────────────────────────────────────────────────────────
//
// Deliberately the OPPOSITE of a catch on every axis the eye reads:
//   colour    — desaturated grey + a sick red, never the candy's own colour
//   direction — sags DOWNWARD under heavy gravity instead of blooming upward
//   energy    — slow, smeary smoke instead of fast, crisp sparks
//   shape     — no stars, no streaks; broken shards and soot
// You should be able to tell a catch from a miss with the sound off, out of the
// corner of your eye.

/**
 * A bomb going off. `dodged` = it hit an empty floor, so it is a small, cool,
 * harmless pop; otherwise it is a hot orange detonation on the cube.
 *
 * The two have to look completely different, because they mean opposite things —
 * one is the player doing it right, and the pop is their reward for reading it.
 */
const burstBomb = (x: number, y: number, dodged = false): void => {
  const heat = dodged ? 0.45 : 1

  spawnParticle({
    x, y, vx: 0, vy: 0,
    life: dodged ? 0.22 : 0.38,
    size: 0.014 * heat,
    color: dodged ? '#8a94a6' : '#ff9a3c',
    shape: 'ring',
    drag: 1,
    growth: dodged ? 3.5 : 9,
    glow: dodged ? 0.6 : 1.5
  })

  const n = dodged ? 8 : 26
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2)
    const sp = rand(0.12, 0.55) * heat
    spawnParticle({
      x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (dodged ? 0.02 : 0.14),
      life: rand(0.25, dodged ? 0.45 : 0.75),
      size: rand(0.004, 0.012),
      color: dodged
        ? pick(MISS_GREYS)
        : pick(['#ff9a3c', '#ffd23c', '#ff2d55', '#ffffff'] as const),
      shape: Math.random() < 0.4 ? 'shard' : 'spark',
      drag: 0.05,
      grav: dodged ? 1.6 : 0.9,
      rotVel: rand(-12, 12),
      glow: dodged ? 0.4 : 1.3
    })
  }

  // Only a real detonation smokes.
  if (!dodged) {
    for (let i = 0; i < 5; i++) {
      spawnParticle({
        x: x + rand(-0.03, 0.03), y: y + rand(-0.02, 0.02),
        vx: rand(-0.06, 0.06), vy: rand(-0.12, -0.04),
        life: rand(0.7, 1.1),
        size: rand(0.02, 0.036),
        color: pick(SMOKE_TONES),
        shape: 'smoke',
        drag: 0.35, grav: -0.14, rotVel: rand(-1.2, 1.2),
        growth: rand(2, 2.8), glow: 0
      })
    }
  }
}

const MISS_GREYS = ['#8a94a6', '#5b6478', '#c3cbd9'] as const
/** Smoke has to be LIGHTER than the backdrop it drifts across, or there is
 *  nothing for it to occlude and it simply doesn't appear. */
const SMOKE_TONES = ['#5b6478', '#6f7a88', '#4a5468'] as const

/**
 * `wrongLane` = the candy hit the FLOOR, not the cube, so it gets a flat, wide
 * ground-splat that sprays sideways. A wrong-COLOUR hit gets a sharp vertical
 * shatter off the cube's face. Two different mistakes, two different pictures.
 */
const burstMiss = (x: number, y: number, wrongLane: boolean): void => {
  // A dull red shockwave — the same beat as the catch's ring, in the wrong
  // colour. The rhyme is the point: it lands on the same frame, so the
  // DIFFERENCE is what registers.
  spawnParticle({
    x, y, vx: 0, vy: 0,
    life: rand(0.28, 0.40),
    size: 0.012,
    color: '#ff2d55',
    shape: 'ring',
    drag: 1,
    growth: rand(3.5, 4.5),
    glow: 0.9
  })

  const shards = Math.round(rand(8, 12))
  for (let i = 0; i < shards; i++) {
    const a = wrongLane
      ? (Math.random() < 0.5 ? Math.PI : 0) + rand(-0.7, 0.7) // sideways splat
      : -Math.PI / 2 + rand(-0.9, 0.9)                        // vertical shatter
    const sp = wrongLane ? rand(0.16, 0.34) : rand(0.20, 0.40)
    spawnParticle({
      x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: rand(0.5, 0.8),
      size: rand(0.006, 0.012),
      color: Math.random() < 0.3 ? '#ff4d6d' : pick(MISS_GREYS),
      shape: 'shard',
      drag: 0.6,
      grav: 2.4,   // markedly heavier than any catch debris — it SAGS
      rotVel: rand(-9, 9),
      glow: 0.35   // barely glows; a miss must look DULL next to a catch
    })
  }

  // Soot. The single strongest "that was bad" cue, because nothing in a
  // successful catch produces smoke.
  //
  // The colour is a LIGHT slate, not near-black. Soot darker than the backdrop
  // has nothing to occlude on a near-black playfield — it was invisible. Smoke
  // has to be lighter than what it drifts across to read as smoke at all.
  const puffs = Math.round(rand(3, 5))
  for (let i = 0; i < puffs; i++) {
    spawnParticle({
      x: x + rand(-0.02, 0.02), y: y + rand(-0.01, 0.01),
      vx: rand(-0.05, 0.05), vy: rand(-0.10, -0.03),
      life: rand(0.6, 1.0),
      size: rand(0.016, 0.030),
      color: pick(SMOKE_TONES),
      shape: 'smoke',
      drag: 0.35,
      grav: -0.12,  // rises
      rotVel: rand(-1.2, 1.2),
      growth: rand(1.8, 2.6),
      glow: 0
    })
  }

  for (let i = 0; i < 4; i++) {
    const a = rand(0, Math.PI * 2)
    spawnParticle({
      x, y,
      vx: Math.cos(a) * rand(0.05, 0.16), vy: Math.sin(a) * rand(0.05, 0.16),
      life: rand(0.25, 0.45),
      size: rand(0.004, 0.007),
      color: '#ff2d55',
      shape: 'spark',
      drag: 0.05, grav: 1.2, growth: 0.3, glow: 0.8
    })
  }
}

const pushFloat = (text: string, x: number, y: number, color: string, scale = 1): void => {
  const f = game.floats[floatCursor]!
  floatCursor = (floatCursor + 1) % MAX_FLOATS
  f.text = text; f.x = x; f.y = y
  f.life = 1.1; f.maxLife = 1.1
  f.color = color; f.scale = scale
}

/** Praise tiers. The GDD calls out giant "NICE" / "EXCELLENT!" popups; they
 *  fire on combo milestones so they stay meaningful instead of on every catch. */
const praiseFor = (c: number): { key: string; scale: number } | null => {
  if (c === 3) return { key: 'praise.nice', scale: 1 }
  if (c === 6) return { key: 'praise.great', scale: 1.15 }
  if (c === 10) return { key: 'praise.excellent', scale: 1.3 }
  if (c > 10 && c % 5 === 0) return { key: 'praise.excellent', scale: 1.3 }
  return null
}

/** Set by the scene so the engine can emit already-translated praise strings
 *  without importing vue-i18n (which would need an active component instance). */
let translate: (key: string) => string = (k) => k
export const setTranslator = (fn: (key: string) => string): void => { translate = fn }

// ─── Spawn director ─────────────────────────────────────────────────────────
//
// Spawns only colours the player still OWES. `outstanding` subtracts both the
// catches already banked and the items of that colour currently in flight, so
// the director never over-spawns — and when an item is fumbled, its colour's
// debt goes back up and a replacement is queued automatically. That's what
// makes "the level runs until every quota is filled" fall out for free.

let spawnTimer = 0
let lastSpawnColor: CandyColor | null = null
let sameColorRun = 0
let laneCursor = 0

/** Quota ticks a given item is worth if caught. Golden candy is worth three. */
const itemValue = (kind: ItemKind): number => (kind === 'golden' ? GOLDEN_VALUE : 1)

/** Quota ticks already promised by items still falling. Bombs are worth nothing
 *  — counting one as a pending catch would make the director under-spawn and
 *  strand the level one candy short of its quota, forever. */
const inFlight = (color: CandyColor): number => {
  let n = 0
  for (const it of game.items) {
    if (it.dead || it.kind === 'bomb' || it.color !== color) continue
    n += itemValue(it.kind)
  }
  // The preview is a commitment too — it's what will spawn next — so it counts
  // against the debt as well, or the director double-books the same quota.
  for (const p of game.preview) {
    if (p.kind === 'bomb' || p.color !== color) continue
    n += itemValue(p.kind)
  }
  return n
}

const outstanding = (color: CandyColor): number => {
  const quota = game.level.quotas[color] ?? 0
  return quota - caught[color] - inFlight(color)
}

/** Pick the next colour to spawn: weighted by how much is still owed, but
 *  refusing a third consecutive repeat when an alternative exists — a long
 *  same-colour run means no rotation, which is no gameplay. */
const pickColor = (): CandyColor | null => {
  const owed = levelColors(game.level).filter((c) => outstanding(c) > 0)
  if (owed.length === 0) return null

  let pool = owed
  if (lastSpawnColor && sameColorRun >= 2 && owed.length > 1) {
    pool = owed.filter((c) => c !== lastSpawnColor)
  }

  // Weight by remaining debt so the quotas finish at roughly the same time
  // instead of the last colour trickling out alone at the end.
  let total = 0
  for (const c of pool) total += outstanding(c)
  let roll = Math.random() * total
  for (const c of pool) {
    roll -= outstanding(c)
    if (roll <= 0) return c
  }
  return pool[pool.length - 1] ?? null
}

/**
 * Roll one upcoming item onto the preview queue.
 *
 * The queue is what the spawner CONSUMES — it is not a parallel forecast. A
 * preview that can diverge from what actually falls is worse than no preview at
 * all: it teaches the player to distrust the one thing on screen that is
 * supposed to be helping them.
 */
export const PREVIEW_COUNT = 3

const rollNext = (): boolean => {
  const level = game.level

  // ── The tutorial's first candy ──
  //
  // Constrained HERE, at roll time, not at spawn time — for two reasons.
  //
  // One: the preview is what the player is shown, and the spawner consumes it,
  // so overriding the item later would make the preview a lie about the very
  // first thing a beginner ever sees.
  //
  // Two: `outstanding()` counts the preview as already-booked quota, so by spawn
  // time every alternative colour can legitimately read as "nothing owed" and an
  // override there has nothing left to pick. It must happen before the queue
  // reserves anything.
  const isTutorialFirst =
    game.tutorialHold && game.items.length === 0 && game.preview.length === 0

  if (isTutorialFirst) {
    const up = topColor()
    // Any colour the level uses that isn't already facing up. Chosen off the
    // QUOTA, not off `outstanding` — at the first item of the level nothing can
    // possibly be filled yet, and this must never come back empty.
    const options = levelColors(level).filter((c) => c !== up)
    const color = options[Math.floor(Math.random() * options.length)] ?? pickColor()
    if (!color) return false

    const lanes = LANES.filter((l) => l !== game.cubeLane)
    const lane = lanes[Math.floor(Math.random() * lanes.length)]!
    laneCursor = lane

    // Never a bomb, never a golden: a beginner's one lesson is the core read.
    game.preview.push({ kind: 'candy', color, lane })
    return true
  }

  const color = pickColor()
  if (!color) return false

  // Round-robin the spawn lanes (with a jitter) rather than randomising: pure
  // random clumps items into one column, which both looks broken and lets the
  // player park the cube in one lane and stop moving.
  const lane = (laneCursor + 1 + Math.floor(Math.random() * (LANE_COUNT - 1))) % LANE_COUNT
  laneCursor = lane

  let kind: ItemKind = 'candy'
  if (Math.random() < (level.hazardChance ?? 0)) kind = 'bomb'
  else if (Math.random() < (level.goldenChance ?? 0)) kind = 'golden'

  game.preview.push({ kind, color, lane })
  return true
}

const refillPreview = (): void => {
  while (game.preview.length < PREVIEW_COUNT) {
    if (!rollNext()) break
  }
}

const spawnItem = (): void => {
  refillPreview()
  const next = game.preview.shift()
  if (!next) return

  const level = game.level
  let { kind, color, lane } = next
  const isTutorialFirst = game.tutorialHold && game.items.length === 0

  // The queue is rolled ahead of time, so a colour on it can go stale — the
  // player may have filled that quota in the meantime. Re-pick rather than spawn
  // an item nobody needs.
  //
  // Never on the tutorial's first candy: that one was deliberately constrained
  // at roll time to demand both a move and a turn, and a re-pick here would
  // quietly undo it.
  if (!isTutorialFirst && outstanding(color) <= 0) {
    const fresh = pickColor()
    if (!fresh) return
    color = fresh
  }

  // Cross-lane candy: drift to a NEIGHBOURING lane (never a two-lane jump — that
  // reads as teleporting rather than curving). Decided here, at spawn, so the
  // arc is honest from the first frame.
  //
  // A bomb NEVER drifts. Its whole point is that you read where it lands and get
  // out; a bomb that changes lanes mid-fall is a trap, not a decision.
  let targetLane = lane
  if (kind !== 'bomb' && Math.random() < level.crossLaneChance) {
    const options = [lane - 1, lane + 1].filter((l) => l >= 0 && l < LANE_COUNT)
    targetLane = options[Math.floor(Math.random() * options.length)] ?? lane
  }

  // The tutorial's first candy was already constrained at roll time (see
  // `rollNext`) to demand both a move and a turn. All that's left here is to
  // stop it drifting: one lesson at a time.
  if (isTutorialFirst) targetLane = lane

  game.items.push({
    id: nextItemId++,
    kind,
    color,
    t: 0,
    lane,
    targetLane,
    spin: Math.random() * Math.PI * 2,
    dead: false,
    autoPiloted: false
  })

  game.nodePulse[lane] = 1
  // Bombs carry a colour for the renderer's aura but are not part of the colour
  // rhythm, so they don't count toward the same-colour-run guard.
  if (kind !== 'bomb') {
    sameColorRun = color === lastSpawnColor ? sameColorRun + 1 : 0
    lastSpawnColor = color
  }

  refillPreview()
}

// ─── Resolution ─────────────────────────────────────────────────────────────

const { playSound } = useSounds()
const { triggerShake } = useScreenshake()

/** Where the cube's catching face sits, normalised. Kept in sync by the
 *  renderer (it owns the layout); the engine needs it to place VFX. */
export let cubeFaceY = 0.82
export const setCubeFaceY = (y: number): void => { cubeFaceY = y }

const onCatch = (item: Item): void => {
  const level = game.level
  const pos = itemPos(item, level, cubeFaceY)
  const golden = item.kind === 'golden'
  const value = itemValue(item.kind)

  caught[item.color] = Math.min(
    (level.quotas[item.color] ?? 0),
    caught[item.color] + value
  )
  combo.value += 1
  peakCombo.value = Math.max(peakCombo.value, combo.value)
  score.value += Math.round(100 * comboMult.value * value)

  const intensity = Math.min(1, combo.value / 12)
  burstCatch(pos.x, pos.y, item.color, golden ? 1 : intensity)
  if (golden) {
    // A golden candy is worth three, so it should LOOK worth three: a second
    // burst in gold on top of the colour one, and a louder squash.
    burstCatch(pos.x, pos.y, '#ffd23c', 1)
    pushFloat(`×${GOLDEN_VALUE}`, pos.x, pos.y - 0.05, '#ffd23c', 1.2)
  }
  game.squash = golden ? 1.5 : 1
  game.flash = 1

  // Pitch climbs with the combo so a streak audibly builds.
  // A golden is worth 3× — it should not sound like a normal catch played higher.
  if (golden) playSound('golden', 0.07)
  else playSound('catch', 0.05, 1 + Math.min(0.6, combo.value * 0.04))

  const praise = praiseFor(combo.value)
  if (praise) {
    pushFloat(translate(praise.key), cubeX(), cubeFaceY - 0.18, '#ffffff', praise.scale)
    playSound('praise', 0.05)
  }
}

// ─── Bombs ──────────────────────────────────────────────────────────────────
//
// A bomb inverts the question. Every other item asks "get into my lane"; a bomb
// asks "be anywhere else". That is what turns a lane change from a chore into a
// decision, and it is why bombs never drift lanes — you must be able to read
// where one is going to land and commit.

/** The bomb landed on the cube. This is a real mistake: it costs a miss and the
 *  streak, and it hits harder than a fumbled candy because you had to actively
 *  fail to move out of the way. */
const onBombHit = (item: Item): void => {
  const pos = itemPos(item, game.level, cubeFaceY)

  // A Shield charge eats a bomb exactly as it eats any other miss.
  if (game.shieldCharges > 0) {
    game.shieldCharges -= 1
    misses.value += 1
    game.shieldedMisses += 1
    combo.value = 0
    burstMiss(pos.x, pos.y, false)
    game.shieldFlash = 1
    pushFloat(translate('praise.shielded'), cubeX(), cubeFaceY - 0.18, '#3cc9ff', 1)
    playSound('shield', 0.06)
    return
  }

  misses.value += 1
  combo.value = 0                 // no near-miss mercy: you were AT the bomb
  game.comboShieldUsed = true     // and streak insurance doesn't cover carelessness

  burstBomb(pos.x, pos.y)
  game.shake = 1
  game.flash = -1
  game.errorGlow = 1
  triggerShake('big')
  // NOT the level-lost sting: a bomb costs you a life, not the run, and using the
  // lose sound tells the player they are done when they still have misses left.
  playSound('bomb', 0.05)
  pushFloat(translate('praise.boom'), cubeX(), cubeFaceY - 0.22, '#ff2d55', 1.15)
}

/** The bomb hit the floor of an empty lane — exactly as intended. Costs nothing,
 *  breaks nothing, and pays a small score bonus: a mechanic whose only feedback
 *  is "nothing bad happened" teaches the player nothing about playing it well. */
const onBombDodged = (item: Item): void => {
  const pos = itemPos(item, game.level, cubeFaceY)
  score.value += 50
  burstBomb(pos.x, pos.y, true)
  game.nodePulse[item.targetLane] = 1
  playSound('miss', 0.025, 0.7)
}

/**
 * A failed item. `wrongLane` distinguishes the two failure modes, because they
 * are different mistakes and must not feel the same:
 *
 *   • wrong COLOUR (you were there, you just had the wrong face up) — the cube
 *     takes the hit and shakes horizontally, per GDD 2.1.
 *   • wrong LANE (you weren't there at all) — the candy detonates on the floor
 *     where it landed and the cube is untouched. Shaking the cube for an item
 *     that never reached it would be a lie about what happened.
 */
/**
 * How far the player was from catching this item, in INPUTS.
 *
 * Wrong lane → how many lane steps away the cube was.
 * Wrong colour → how many quarter-turns away the matching face was. The facets
 * sit on a 4-cycle, so the answer is only ever 1 or 2: the opposite face (2) is
 * as wrong as it is possible to be, while one turn out (1) means the player read
 * it right and was simply late.
 *
 * That difference is worth surfacing. A miss that reads identically whether you
 * were one input away or three teaches nothing, and feels arbitrary.
 */
const missDistance = (item: Item, wrongLane: boolean): number => {
  if (wrongLane) return Math.abs(item.targetLane - game.cubeLane)
  const want = game.facets.indexOf(item.color)
  const have = ((-game.rot % 4) + 4) % 4
  const d = Math.abs(want - have)
  return Math.min(d, 4 - d)
}

const onMiss = (item: Item, wrongLane: boolean): void => {
  const level = game.level
  const pos = itemPos(item, level, cubeFaceY)

  // ── Booster: Shield ──
  // Buys one extra miss for the level. It does NOT hide the miss: the mistake
  // still happened, it still counts toward the star rating, and the player still
  // sees the error. It only buys survival. A shield that also protected your
  // stars would let you buy a 3-star clear, which cheapens every honestly-earned
  // one on the level grid.
  if (game.shieldCharges > 0) {
    game.shieldCharges -= 1
    misses.value += 1
    game.shieldedMisses += 1     // refunded against the fail threshold, not the stars
    combo.value = 0
    burstMiss(pos.x, pos.y, wrongLane)
    game.errorGlow = 0.5
    game.shieldFlash = 1
    pushFloat(translate('praise.shielded'), cubeX(), cubeFaceY - 0.18, '#3cc9ff', 1)
    playSound('shield', 0.06)
    return
  }

  misses.value += 1

  const dist = missDistance(item, wrongLane)
  const nearMiss = dist === 1

  // ── Combo shield (streak insurance) ──
  // Losing a 20-catch streak to one mistake is the single biggest rage-quit
  // moment in this genre. Once per level, a hot streak survives a mistake —
  // burnt down, not wiped out. It is deliberately once: an unlimited one would
  // make the combo meaningless.
  if (combo.value >= COMBO_SHIELD_MIN && !game.comboShieldUsed) {
    game.comboShieldUsed = true
    combo.value = COMBO_SHIELD_KEEP
    pushFloat(translate('praise.comboSaved'), cubeX(), cubeFaceY - 0.26, '#ffd23c', 1.15)
    playSound('shield', 0.05)
  } else if (nearMiss) {
    // One input out: you read it, you were just late. Halve the streak instead
    // of wiping it — the punishment should fit the size of the mistake.
    combo.value = Math.floor(combo.value / 2)
  } else {
    combo.value = 0
  }

  burstMiss(pos.x, pos.y, wrongLane)
  game.errorGlow = nearMiss ? 0.45 : 1

  if (wrongLane) {
    triggerShake(nearMiss ? 'small' : 'strong')
  } else {
    game.shake = nearMiss ? 0.45 : 1
    game.flash = -1
    triggerShake(nearMiss ? 'small' : 'strong')
  }

  if (nearMiss) {
    pushFloat(translate('praise.soClose'), pos.x, pos.y - 0.06, '#ff9a3c', 0.9)
  }
  // A near miss is its own event — "you almost had it" should not sound identical
  // to "you weren't close", which is the feedback that teaches the read.
  if (nearMiss) playSound('near-miss', 0.035)
  else playSound('miss', 0.05)
}

const clearItems = (): void => { game.items.length = 0 }

// ─── Lifecycle ──────────────────────────────────────────────────────────────

/** Load a level BY DEFINITION. The Daily Challenge isn't in the campaign table,
 *  so it can't be addressed by id — it hands its generated def straight in. */
export const resetForLevelDef = (level: LevelDef): void => {
  game.level = level
  currentLevel.value = level

  clearItems()
  for (const p of game.particles) p.life = 0
  for (const f of game.floats) f.life = 0
  for (let i = 0; i < game.nodePulse.length; i++) game.nodePulse[i] = 0

  // Shuffle which colour sits on which facet each level, so muscle memory from
  // the previous level doesn't trivialise the next one. Only the level's own
  // colours need to be reachable, but all four are always painted (the cube has
  // four faces regardless of how many the quota uses).
  const shuffled = [...CANDY_COLORS]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!]
  }
  game.facets = shuffled

  game.rot = 0
  game.rotVisual = 0
  game.rotVel = 0
  game.cubeLane = START_LANE
  game.cubeLaneVisual = START_LANE
  game.cubeLaneVel = 0
  game.shake = 0
  game.squash = 0
  game.flash = 0
  game.errorGlow = 0
  game.shieldFlash = 0
  game.autoPilotFlash = 0

  // Boosters are re-armed per level by the scene (`armBoosters`) — cleared here
  // so an unspent charge can never leak from one level into the next.
  game.shieldCharges = 0
  game.shieldedMisses = 0
  game.autoPilotCharges = 0
  game.comboShieldUsed = false
  game.tutorialHold = false
  game.endlessSec = 0
  game.preview = []

  for (const c of CANDY_COLORS) caught[c] = 0
  score.value = 0
  combo.value = 0
  peakCombo.value = 0
  misses.value = 0
  topColorRef.value = topColor()

  spawnTimer = 0
  lastSpawnColor = null
  sameColorRun = 0
  laneCursor = 0
  phase.value = 'idle'
}

/** Load a campaign level by id and return to the pre-start (`idle`) state. */
export const resetForLevel = (id: number): void => {
  resetForLevelDef(getLevel(id))
}

/** Arm this level's boosters. Called by the scene AFTER `resetForLevel` (which
 *  clears them), so a paid booster is applied to exactly the level it was bought
 *  for and never carries into the next one. */
export const armBoosters = (opts: { shield?: number; autoPilot?: number }): void => {
  game.shieldCharges = Math.max(0, Math.floor(opts.shield ?? 0))
  game.autoPilotCharges = Math.max(0, Math.floor(opts.autoPilot ?? 0))
}

/** Turn on the first-play tutorial: the first candy is held in mid-air until the
 *  player has moved into its lane AND turned its colour up. */
export const armTutorial = (): void => {
  game.tutorialHold = true
}

/** The item the tutorial is currently holding, or null. The coach card reads it
 *  to know which step the player still owes. */
export const tutorialItem = (): Item | null => {
  if (!game.tutorialHold) return null
  return game.items.find((i) => !i.dead && i.t >= TUTORIAL_HOLD_T) ?? null
}

/** Misses the player is actually charged against the FAIL threshold — the ones
 *  the Shield booster ate don't count here (but they DO still count against the
 *  star rating; see `onMiss`). */
export const effectiveMisses = (): number =>
  Math.max(0, misses.value - game.shieldedMisses)

/** Begin play. The first item is given a beat of air so the player can read the
 *  board before anything is falling at them. */
export const begin = (): void => {
  if (phase.value === 'playing') return
  phase.value = 'playing'

  // Seed the preview and give the player time to actually READ it.
  //
  // The grace window used to be 450ms — enough to blink, not enough to plan. On
  // the heavy cross-lane levels the first candy could feel like a gotcha before
  // you had learned to read an arc. Now the opening three are shown up front and
  // you get a beat to pick a lane before anything moves.
  game.preview = []
  refillPreview()
  spawnTimer = -PREVIEW_GRACE_MS
}

/** How long the board holds still at level start, showing what is coming. */
export const PREVIEW_GRACE_MS = 1600

/** True while the level-start preview is still on screen (nothing has spawned
 *  yet and the grace window has not run out). */
export const isPreviewing = (): boolean =>
  phase.value === 'playing' && game.items.length === 0 && spawnTimer < 0

/** Rotate the cube. `dir` is +1 (clockwise) or −1 (counter-clockwise). */
export const rotate = (dir: 1 | -1): void => {
  if (phase.value !== 'playing') return
  game.rot += dir
  // Kick the tween so the spin starts with visible momentum instead of easing
  // in from zero — this is what makes the input feel crisp.
  game.rotVel += dir * 6
  topColorRef.value = topColor()
  playSound('rotate', 0.03, 0.95 + Math.random() * 0.1)
}

/**
 * Slide the cube one lane. `dir` is −1 (left) or +1 (right).
 *
 * `cubeLane` (the LOGICAL lane) updates instantly, so a catch resolves against
 * the lane the player asked for even if the slide animation is still in flight.
 * Movement is a timing act; making the player wait out an animation before their
 * input counts would feel broken. The tween is fast enough (~150ms) that the
 * cube visibly arrives anyway.
 *
 * At the edge lanes the move is refused rather than wrapping — wrapping from
 * lane 2 to lane 0 would send the cube flying across the whole board on what the
 * player thought was a one-step nudge.
 */
export const moveLane = (dir: 1 | -1): void => {
  if (phase.value !== 'playing') return
  const next = game.cubeLane + dir
  if (next < 0 || next >= LANE_COUNT) return
  game.cubeLane = next
  playSound('move', 0.035, 0.95 + Math.random() * 0.1)
}

/** Slide the cube directly to a lane (Auto-Pilot). Unlike `moveLane` this is not
 *  a player input, so it skips the sound and the one-step limit. */
const moveLaneTo = (lane: number): void => {
  game.cubeLane = Math.max(0, Math.min(LANE_COUNT - 1, Math.floor(lane)))
}

/** Turn the cube to bring `color` up, taking the SHORT way round (the facets sit
 *  on a 4-cycle, so a naive assignment could spin the long way for no reason). */
const rotateTo = (color: CandyColor): void => {
  const want = game.facets.indexOf(color)
  if (want < 0) return
  const targetRot = -want
  const cur = game.rot
  // Pick the representative of `targetRot` (mod 4) closest to the current
  // rotation, so the visual tween takes the shortest arc.
  let best = targetRot
  let bestDist = Infinity
  for (let k = -2; k <= 2; k++) {
    const cand = targetRot + k * 4
    const d = Math.abs(cand - cur)
    if (d < bestDist) { bestDist = d; best = cand }
  }
  game.rot = best
  topColorRef.value = topColor()
}

/** Rewarded-ad continue: wipe the board, hand back the miss budget, resume.
 *  Quota progress is deliberately KEPT — that's the whole value of the watch. */
export const revive = (): void => {
  if (phase.value !== 'failed') return
  clearItems()
  misses.value = 0
  combo.value = 0
  game.errorGlow = 0
  spawnTimer = -600
  phase.value = 'playing'
}

// ─── Fixed-step tick ────────────────────────────────────────────────────────

const STEP_MS = 1000 / 120
const MAX_CATCHUP_MS = 250
let accumulator = 0

/** Advance the simulation by `frameMs` of wall time, in fixed 120 Hz steps.
 *  Called once per RAF from the scene. */
export const step = (frameMs: number): void => {
  // A paused game still gets its RAF (the scene keeps drawing so the canvas
  // doesn't go stale under a modal), but must not advance.
  if (isGamePaused.value) return

  // Clamp the catch-up budget. After a tab-restore `frameMs` can be seconds;
  // without this the loop would try to run hundreds of steps in one frame and
  // stall the main thread — the classic spiral of death.
  accumulator += Math.min(frameMs, MAX_CATCHUP_MS)

  while (accumulator >= STEP_MS) {
    accumulator -= STEP_MS
    tick(STEP_MS)
  }
}

const tick = (dtMs: number): void => {
  const dt = dtMs / 1000
  const level = game.level
  game.clock += dt

  // ── Cube rotation tween ──
  //
  // Exponential approach, NOT a spring. This used to be an under-damped spring
  // so the cube would overshoot and wobble into place — "juice". In practice the
  // wobble fights the player: the cube is the thing you are reading to decide
  // whether to turn again, and a face that keeps swinging past its mark is a
  // face you cannot trust at a glance. It pulled attention off the falling
  // candy, which is where attention belongs.
  //
  // Now it turns fast and STOPS. Reaches ~95% in ~120ms, never crosses the mark.
  const TURN_RESPONSE = 5e-9 // smaller = snappier; frame-rate independent
  game.rotVisual += (game.rot - game.rotVisual) * (1 - Math.pow(TURN_RESPONSE, dt))
  game.rotVel = 0

  // ── Cube lane slide ──
  //
  // Same treatment, and for a stronger reason: lane position is INFORMATION. An
  // under-damped slide sailed ~0.65 of a lane past its target and rang for the
  // better part of a second, during which the cube was drawn in a lane it was
  // not logically in — so "which lane am I in?" became unanswerable by looking,
  // and that is the one question the whole mechanic rests on.
  //
  // Reaches ~90% of the distance in ~150ms and never crosses the target.
  const SLIDE_RESPONSE = 2e-7
  const prevVisual = game.cubeLaneVisual
  game.cubeLaneVisual += (game.cubeLane - game.cubeLaneVisual) * (1 - Math.pow(SLIDE_RESPONSE, dt))
  // Kept purely so the renderer can BANK the cube slightly into its movement —
  // a hint of momentum, without lying about position.
  game.cubeLaneVel = (game.cubeLaneVisual - prevVisual) / dt

  // ── Impulse decays ──
  const decay = (v: number, rate: number): number => {
    const next = v * Math.pow(rate, dt)
    return Math.abs(next) < 0.001 ? 0 : next
  }
  game.shake = decay(game.shake, 0.0008)
  game.squash = decay(game.squash, 0.0005)
  game.flash = decay(game.flash, 0.0002)
  game.errorGlow = decay(game.errorGlow, 0.02)
  game.shieldFlash = decay(game.shieldFlash, 0.004)
  game.autoPilotFlash = decay(game.autoPilotFlash, 0.004)
  for (let i = 0; i < game.nodePulse.length; i++) {
    game.nodePulse[i] = decay(game.nodePulse[i]!, 0.02)
  }

  // ── Particles ──
  // Every mark carries its OWN drag and gravity now, which is what lets one
  // burst hold heavy tumbling shards, brake-hard sparks and rising smoke at the
  // same time. Gravity is aspect-scaled for the same reason spawn velocities are
  // (see `setViewAspect`) — otherwise debris falls visibly faster in portrait.
  for (const p of game.particles) {
    if (p.life <= 0) continue
    p.life -= dt
    p.x += p.vx * dt
    p.y += p.vy * dt

    const d = Math.pow(p.drag, dt)
    p.vx *= d
    p.vy *= d
    p.vy += p.grav * viewAspect * dt
    p.rot += p.rotVel * dt
  }

  // ── Float texts ──
  for (const f of game.floats) {
    if (f.life <= 0) continue
    f.life -= dt
    f.y -= 0.06 * dt
  }

  if (phase.value !== 'playing') return

  // The GAMEPLAY clock. `timeScale` < 1 (the rubber-band assist) slows candy and
  // spawning only — everything above this line, notably the cube's own tweens,
  // stays on real time so the controls keep their snap. See `setTimeScale`.
  const gameMs = dtMs * timeScale

  // ── Endless ramp ──
  //
  // The pace tightens continuously instead of in level-sized steps: it opens as a
  // warm-up and finishes as a wall, and the moment it beats you is your score.
  // It decays toward the same floors the campaign respects, so it never becomes
  // unreadable — it just stops leaving you any slack.
  if (level.endless) {
    game.endlessSec += gameMs / 1000
  }
  const rampT = level.endless ? Math.pow(0.994, game.endlessSec) : 1
  const fallMs = level.endless
    ? Math.max(MIN_FALL_MS, MIN_FALL_MS + (level.fallMs - MIN_FALL_MS) * rampT)
    : level.fallMs
  const spawnGapMs = level.endless
    ? Math.max(MIN_SPAWN_INTERVAL_MS, MIN_SPAWN_INTERVAL_MS + (level.spawnIntervalMs - MIN_SPAWN_INTERVAL_MS) * rampT)
    : level.spawnIntervalMs

  // ── Tutorial hold ──
  //
  // Freeze the WHOLE BOARD — not just the candy being taught — until the
  // brand-new player has both moved into its lane and turned its colour up.
  //
  // Holding only the one candy was worse than useless: the spawn director kept
  // firing, the rest of the board kept falling, and a player who actually stopped
  // to read the coach card lost the level while doing it. The one thing a
  // tutorial must guarantee is that you cannot fail it.
  //
  // The engine is parameterised by `t`, so "freeze" is literally just not
  // advancing anything — no special-case physics, no parallel tutorial mode to
  // keep in sync with the real game.
  const held = game.tutorialHold
    ? game.items.find((i) => !i.dead && i.t >= TUTORIAL_HOLD_T) ?? null
    : null

  if (held) {
    if (held.targetLane === game.cubeLane && held.color === topColor()) {
      // They did it. Let go, and never hold again this level.
      game.tutorialHold = false
    }
    // Nothing else moves while the world is held: no spawns, no falling, no
    // resolution. The cube's own tweens (above) keep running, so the controls
    // stay alive and the player can see their inputs land.
    return
  }

  // ── Spawning ──
  spawnTimer += gameMs
  const gap = spawnGapMs + (Math.random() - 0.5) * 2 * level.spawnJitterMs
  if (spawnTimer >= gap) {
    spawnTimer = 0
    spawnItem()
  }

  // ── Auto-Pilot booster ──
  // Solves the next few items outright — BOTH axes, because in a three-lane game
  // a booster that only fixed the colour would be half a booster. It acts early
  // (at 45% of the fall) so the player watches it happen rather than being
  // surprised by a catch they didn't make.
  if (game.autoPilotCharges > 0) {
    const next = game.items.find((i) => !i.dead && i.t >= 0.45 && !i.autoPiloted)
    if (next) {
      next.autoPiloted = true
      game.autoPilotCharges -= 1
      if (game.cubeLane !== next.targetLane) moveLaneTo(next.targetLane)
      if (topColor() !== next.color) rotateTo(next.color)
      game.autoPilotFlash = 1
    }
  }

  // ── Items ──
  const perStep = gameMs / fallMs
  for (const item of game.items) {
    if (item.dead) continue
    item.t += perStep
    item.spin += dt * 1.6

    if (item.t >= 1) {
      item.dead = true
      // Resolve against the LOGICAL lane + rotation, not the tweened visuals:
      // input must feel instant. Both tweens are fast enough (~150ms) that a
      // last-moment move or spin still visibly lands before the burst plays.
      const inMyLane = item.targetLane === game.cubeLane

      if (item.kind === 'bomb') {
        // A bomb inverts the read: being in its lane is the MISTAKE.
        if (inMyLane) onBombHit(item)
        else onBombDodged(item)
      } else if (!inMyLane) {
        onMiss(item, true)          // wasn't there at all
      } else if (item.color === topColor()) {
        onCatch(item)               // right lane, right face
      } else {
        onMiss(item, false)         // right lane, wrong face
      }
    }
  }

  // Compact the item list once per tick (cheap: the list is tiny).
  if (game.items.some((i) => i.dead)) {
    game.items = game.items.filter((i) => !i.dead)
  }

  // Mirror the two booster counters the HUD renders. Done once per tick rather
  // than making `game` reactive, which would fire a notification per particle.
  if (shieldChargesRef.value !== game.shieldCharges) shieldChargesRef.value = game.shieldCharges
  if (shieldedMissesRef.value !== game.shieldedMisses) shieldedMissesRef.value = game.shieldedMisses

  // ── Win / lose ──
  // Fail first: a miss that both busts the budget AND fills the last quota
  // should read as a failure, not a clear.
  if (effectiveMisses() > level.maxMisses) {
    phase.value = 'failed'
    clearItems()
    triggerShake('strong')
    playSound('fail', 0.06)
    return
  }

  // Endless has no quota to satisfy — the run ends only when the misses do.
  if (!level.endless && isQuotaComplete.value) {
    phase.value = 'cleared'
    clearItems()
    playSound('level-clear', 0.07)
  }
}

// ─── DEV debug handle ───────────────────────────────────────────────────────
//
// Exposes the live engine on `window.__candy` so the game can be driven and
// asserted against from the browser console / a DevTools MCP session — the only
// way to prove the catch/miss/combo path end-to-end in a REAL browser (a jsdom
// test can't run the RAF loop or the renderer). Mirrors the existing
// `window.__audioDebug` hook in `useAds.ts`.
//
// Gated on `import.meta.env.DEV`, so Rollup eliminates it from every production
// and platform build.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__candy = {
    game,
    state: () => ({
      phase: phase.value,
      score: score.value,
      combo: combo.value,
      misses: misses.value,
      missesLeft: missesLeft.value,
      caught: { ...caught },
      topColor: topColor(),
      cubeLane: game.cubeLane,
      /** The rubber-band assist currently in force (1 = full speed). Surfaced
       *  because a stale scale is invisible otherwise, and it silently
       *  invalidates any timing measurement taken against it. */
      timeScale,
      level: currentLevel.value.id,
      quotas: currentLevel.value.quotas,
      progress: levelProgress.value,
      /** The item closest to the cube — the colour to match AND the lane to be
       *  standing in. Both are what you must solve NEXT. */
      incoming: game.items.length
        ? (() => {
            const it = game.items.reduce((a, b) => (a.t > b.t ? a : b))
            return { color: it.color, lane: it.targetLane, t: +it.t.toFixed(2) }
          })()
        : null
    }),
    rotate,
    moveLane,
    begin,
    resetForLevel,
    setTimeScale
  }
}

const useCandyGame = () => ({
  game,
  phase,
  score,
  combo,
  comboMult,
  misses,
  missesLeft,
  caught,
  peakCombo,
  currentLevel,
  levelProgress,
  isQuotaComplete,
  topColorRef,
  shieldPips,
  isPreviewing,
  resetForLevel,
  resetForLevelDef,
  armBoosters,
  armTutorial,
  tutorialItem,
  begin,
  rotate,
  moveLane,
  revive,
  step
})

export default useCandyGame
