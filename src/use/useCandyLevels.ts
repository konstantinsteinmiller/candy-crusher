// ─── Level catalogue ────────────────────────────────────────────────────────
//
// 24 handcrafted levels, then a procedural generator that keeps escalating so
// the game never dead-ends.
//
// **Three lanes.** Candy falls down one of three fixed columns and the player
// slides the cube between them. That makes every item TWO decisions, not one:
// be in the right lane, AND have the right colour facing up. It also gives the
// GDD's "completely missed" outcome real teeth — candy that lands in a lane the
// cube isn't standing in is missed outright, no wrong-colour collision needed.
//
// Difficulty is expressed in TIME, not pixels: `fallMs` is how long an item
// takes to travel from its spawn node to the cube's catching face. That makes
// every level identically hard on a 320×658 phone and a 4K desktop — a px/s
// speed would make tall screens harder and short screens trivial. The renderer
// maps the item's normalised 0→1 progress onto whatever the current playfield
// rect happens to be.
//
// The GDD's named beats are honoured:
//   • L1–L2  two colours, one lane in play, slow — a fast first win that still
//            has to be PLAYED (see the note on level 1 below).
//   • L11    multi-colour tracking (pink 1, green 2, blue 3, yellow 4) with
//            lane-crossing candy — items curve out of their spawn lane.
//   • L19    the same colour load as L11 but markedly faster patterns.

export type CandyColor = 'pink' | 'blue' | 'yellow' | 'green'
export type CandyTheme = 'fruit' | 'bakery'

export const CANDY_COLORS: readonly CandyColor[] = ['green', 'pink', 'blue', 'yellow'] as const

/** The playfield is always three lanes wide. The cube occupies one of them. */
export const LANE_COUNT = 3
export const LANES = [0, 1, 2] as const
/** Lane the cube starts every level in — the middle one, so both sides are one
 *  step away and the opening item is never an unfair reach. */
export const START_LANE = 1

/** Normalised x (0..1 of the playfield) of a lane's centre. Accepts a FRACTIONAL
 *  lane so the renderer can interpolate the cube's slide between lanes. */
export const laneX = (lane: number): number => {
  const inset = 0.2
  return inset + (lane / (LANE_COUNT - 1)) * (1 - inset * 2)
}

/** Neon palette. `core` is the item body / facet fill, `glow` the bloom halo,
 *  `edge` the high-intensity rim used for the cube's lit edges. */
export const COLOR_HEX: Record<CandyColor, { core: string; glow: string; edge: string }> = {
  green: { core: '#3cff8f', glow: '#00ff9d', edge: '#c9ffe4' },
  pink: { core: '#ff3df0', glow: '#ff00d4', edge: '#ffcaf7' },
  blue: { core: '#3cc9ff', glow: '#00b3ff', edge: '#c9f0ff' },
  yellow: { core: '#ffd23c', glow: '#ffc400', edge: '#fff2c9' }
}

export interface LevelDef {
  id: number
  theme: CandyTheme
  /** Per-colour catch targets. Only colours listed here ever spawn. */
  quotas: Partial<Record<CandyColor, number>>
  /** Milliseconds for an item to travel spawn → cube. Lower = faster. */
  fallMs: number
  /** Gap between spawns. */
  spawnIntervalMs: number
  /** ± jitter applied to the gap so patterns don't feel metronomic. */
  spawnJitterMs: number
  /**
   * Chance (0..1) that an item drifts to a NEIGHBOURING lane during its fall
   * instead of dropping straight — the GDD's "curving downward along a
   * non-linear trajectory".
   *
   * The drift is a smooth, fully-telegraphed arc: the item visibly leaves its
   * spawn lane early, so a good player reads the destination and repositions.
   * It adds difficulty without adding unfairness, which a last-instant jump
   * would.
   */
  crossLaneChance: number
  /** Misses allowed before the level fails. */
  maxMisses: number

  /**
   * Chance (0..1) an item spawns as a BOMB instead of candy.
   *
   * A bomb inverts the whole read: you must NOT be in its lane when it lands.
   * Every other item asks "get here"; a bomb asks "be anywhere else", which is
   * what turns a lane change from a chore into a decision.
   */
  hazardChance?: number

  /** Chance (0..1) an item spawns GOLDEN — worth three quota ticks. */
  goldenChance?: number

  /**
   * Endless mode: the quota is never satisfiable, the pace ramps continuously,
   * and the run ends only when the miss budget does. Survival is the score.
   */
  endless?: boolean
}

/** Total items the player must catch to clear a level. */
export const totalQuota = (level: LevelDef): number =>
  Object.values(level.quotas).reduce<number>((sum, n) => sum + (n ?? 0), 0)

/** Colours actually in play this level, in catalogue order. */
export const levelColors = (level: LevelDef): CandyColor[] =>
  CANDY_COLORS.filter((c) => (level.quotas[c] ?? 0) > 0)

/** Stars earned for clearing a level with `misses` mistakes.
 *  3 = flawless (GDD "Excellent!"), 2 = minimal errors, 1 = multiple. */
export const starsForMisses = (misses: number): 1 | 2 | 3 => {
  if (misses <= 0) return 3
  if (misses <= 2) return 2
  return 1
}

// ─── Handcrafted campaign ───────────────────────────────────────────────────
//
// Curve intent, level by level:
//   1–2   two colours, no lane-crossing. Teach "move to the lane, then match
//         the colour" with generous time to do both.
//   3–5   two colours, faster; the first real read-and-plan.
//   6–8   three colours; the first lane-crossing candy appears at 6.
//   9–10  three colours at pace — the pre-L11 skill check.
//   11    ALL FOUR colours + heavy lane-crossing (the GDD's set piece).
//   12–16 four colours, steadily faster, alternating themes.
//   17–18 heavy cross-lane pressure.
//   19    the GDD's "faster patterns than L4" showcase — L11's load, faster.
//   20–24 endgame: bigger quotas, tighter reads, minimal miss budget.
//
// **Level 1 deliberately uses TWO colours, not one.** A single-colour quota is
// unplayable-by-accident: if that colour happens to start face-up, the player
// catches the whole level without touching anything — zero inputs, zero
// learning, zero fun. Two colours force a rotation from the very first item,
// and the three lanes force a move. The level is made gentle with TIME (a 3s
// fall and a 2s gap) rather than by removing the interaction.
//
// ── Difficulty pass ──
// The late campaign was brutal: L24 asked for 36 catches at a 1.2s fall and a
// 780ms gap, which is barely above human reaction time once you have to solve a
// LANE and a COLOUR for each item. Two fixes, applied together:
//
//   • **Quotas cut ~30%** across the board (L24: 36 → 25 catches). A level should
//     end while it is still fun, not grind you down.
//   • **The speed ramp is much gentler.** The endgame now lands around a 1.65s
//     fall and a ~1.07s gap instead of 1.2s / 780ms — roughly 35% more time to
//     read and act on every single candy. The early levels barely move; it is
//     the top of the curve that was wrong, so that is where the slack went.
//
// A third safety net (a per-level rubber-band that slows time after repeated
// failures) lives in `useCandyProgress` — see `assistTimeScale`.

const LEVELS: readonly LevelDef[] = [
  // ── Onboarding: a win inside ~15 seconds, but you have to actually play it ──
  { id: 1, theme: 'fruit', quotas: { pink: 2, blue: 2 }, fallMs: 3000, spawnIntervalMs: 2000, spawnJitterMs: 0, crossLaneChance: 0, maxMisses: 5 },
  { id: 2, theme: 'fruit', quotas: { pink: 3, blue: 3 }, fallMs: 2900, spawnIntervalMs: 1900, spawnJitterMs: 100, crossLaneChance: 0, maxMisses: 5 },

  // ── Two colours: read the lane AND the colour, plan one move ahead ──
  { id: 3, theme: 'fruit', quotas: { pink: 3, blue: 3 }, fallMs: 2800, spawnIntervalMs: 1820, spawnJitterMs: 150, crossLaneChance: 0, maxMisses: 5 },
  { id: 4, theme: 'bakery', quotas: { pink: 4, yellow: 3 }, fallMs: 2700, spawnIntervalMs: 1750, spawnJitterMs: 150, crossLaneChance: 0, maxMisses: 4 },
  { id: 5, theme: 'bakery', quotas: { blue: 4, yellow: 3 }, fallMs: 2620, spawnIntervalMs: 1700, spawnJitterMs: 180, crossLaneChance: 0, maxMisses: 4 },

  // ── Three colours; lane-crossing candy is introduced here ──
  { id: 6, theme: 'fruit', quotas: { green: 3, pink: 3, blue: 2 }, fallMs: 2540, spawnIntervalMs: 1650, spawnJitterMs: 180, crossLaneChance: 0.2, maxMisses: 4 },
  { id: 7, theme: 'fruit', quotas: { green: 3, pink: 3, yellow: 3 }, fallMs: 2460, spawnIntervalMs: 1600, spawnJitterMs: 200, crossLaneChance: 0.25, maxMisses: 4 },
  { id: 8, theme: 'bakery', quotas: { pink: 4, blue: 3, yellow: 3 }, fallMs: 2380, spawnIntervalMs: 1550, spawnJitterMs: 200, crossLaneChance: 0.3, maxMisses: 4 },

  // ── Pre-11 skill check ──
  { id: 9, theme: 'bakery', quotas: { green: 4, blue: 3, yellow: 3 }, fallMs: 2300, spawnIntervalMs: 1500, spawnJitterMs: 200, crossLaneChance: 0.3, maxMisses: 4 },
  { id: 10, theme: 'fruit', quotas: { green: 4, pink: 3, blue: 3 }, fallMs: 2240, spawnIntervalMs: 1460, spawnJitterMs: 220, crossLaneChance: 0.35, maxMisses: 4 },

  // ── L11 — the GDD set piece. Its quota is the one the GDD names explicitly
  //    (pink ✓, green 0/2, blue 0/3, yellow 0/4), so it is left EXACTLY as
  //    written; at 10 catches it was never one of the punishing levels anyway.
  { id: 11, theme: 'fruit', quotas: { pink: 1, green: 2, blue: 3, yellow: 4 }, fallMs: 2350, spawnIntervalMs: 1550, spawnJitterMs: 200, crossLaneChance: 0.55, maxMisses: 4 },

  // ── Four colours, escalating ──
  // Bombs arrive at L12 — the moment the player has four colours under control
  // and needs a NEW question to answer.
  { id: 12, theme: 'bakery', quotas: { green: 3, pink: 3, blue: 3, yellow: 2 }, fallMs: 2180, spawnIntervalMs: 1420, spawnJitterMs: 200, crossLaneChance: 0.3, maxMisses: 4, hazardChance: 0.10 },
  { id: 13, theme: 'bakery', quotas: { green: 4, pink: 3, blue: 3, yellow: 3 }, fallMs: 2120, spawnIntervalMs: 1380, spawnJitterMs: 200, crossLaneChance: 0.35, maxMisses: 3, hazardChance: 0.12 },
  { id: 14, theme: 'fruit', quotas: { green: 4, pink: 4, blue: 3, yellow: 3 }, fallMs: 2060, spawnIntervalMs: 1340, spawnJitterMs: 220, crossLaneChance: 0.35, maxMisses: 3, hazardChance: 0.12 },
  { id: 15, theme: 'fruit', quotas: { green: 4, pink: 4, blue: 4, yellow: 3 }, fallMs: 2000, spawnIntervalMs: 1300, spawnJitterMs: 220, crossLaneChance: 0.4, maxMisses: 3, hazardChance: 0.14 },
  { id: 16, theme: 'bakery', quotas: { green: 4, pink: 4, blue: 4, yellow: 3 }, fallMs: 1950, spawnIntervalMs: 1270, spawnJitterMs: 220, crossLaneChance: 0.4, maxMisses: 3, hazardChance: 0.14 },

  // ── Heavy cross-lane pressure (these get extra air to stay fair) ──
  { id: 17, theme: 'bakery', quotas: { green: 4, pink: 4, blue: 4, yellow: 3 }, fallMs: 2020, spawnIntervalMs: 1320, spawnJitterMs: 200, crossLaneChance: 0.6, maxMisses: 3, hazardChance: 0.12 },
  { id: 18, theme: 'fruit', quotas: { green: 5, pink: 4, blue: 4, yellow: 4 }, fallMs: 1900, spawnIntervalMs: 1240, spawnJitterMs: 220, crossLaneChance: 0.45, maxMisses: 3, hazardChance: 0.16 },

  // ── L19 — "faster patterns than L4" (GDD): L11's colour load, faster ──
  { id: 19, theme: 'fruit', quotas: { pink: 3, green: 4, blue: 4, yellow: 5 }, fallMs: 1820, spawnIntervalMs: 1190, spawnJitterMs: 200, crossLaneChance: 0.45, maxMisses: 3, hazardChance: 0.16 },

  // ── Endgame ──
  { id: 20, theme: 'bakery', quotas: { green: 5, pink: 5, blue: 4, yellow: 4 }, fallMs: 1780, spawnIntervalMs: 1160, spawnJitterMs: 200, crossLaneChance: 0.45, maxMisses: 3, hazardChance: 0.18 },
  { id: 21, theme: 'bakery', quotas: { green: 5, pink: 5, blue: 5, yellow: 5 }, fallMs: 1740, spawnIntervalMs: 1130, spawnJitterMs: 180, crossLaneChance: 0.5, maxMisses: 3, hazardChance: 0.18 },
  { id: 22, theme: 'fruit', quotas: { green: 5, pink: 6, blue: 5, yellow: 5 }, fallMs: 1800, spawnIntervalMs: 1170, spawnJitterMs: 180, crossLaneChance: 0.65, maxMisses: 3, hazardChance: 0.16 },
  { id: 23, theme: 'fruit', quotas: { green: 6, pink: 6, blue: 5, yellow: 5 }, fallMs: 1700, spawnIntervalMs: 1100, spawnJitterMs: 160, crossLaneChance: 0.5, maxMisses: 3, hazardChance: 0.20 },
  { id: 24, theme: 'bakery', quotas: { green: 7, pink: 6, blue: 6, yellow: 6 }, fallMs: 1650, spawnIntervalMs: 1070, spawnJitterMs: 160, crossLaneChance: 0.55, maxMisses: 3, hazardChance: 0.20 }
] as const

/** Golden candy appears from level 3. A new mechanic's first act should be to
 *  REWARD you — bombs (which punish) are held back until level 12. */
export const GOLDEN_FROM_LEVEL = 3
export const GOLDEN_CHANCE = 0.06

/** Last handcrafted level. Beyond this the generator takes over. */
export const HANDCRAFTED_COUNT = LEVELS.length

/** Deterministic 32-bit hash — keeps a generated level identical across
 *  reloads and devices, so a player's level 37 is everyone's level 37. */
const hashInt = (n: number): number => {
  let h = Math.imul(n ^ 0x9e3779b9, 2654435761) >>> 0
  h ^= h >>> 15
  h = Math.imul(h, 2246822507) >>> 0
  h ^= h >>> 13
  return h >>> 0
}

// ─── Difficulty floors ──────────────────────────────────────────────────────
//
// The absolute fastest the game is ever allowed to get, no matter how far a
// player pushes into the procedural levels.
//
// These used to be 900ms / 620ms, which is where the endless ramp genuinely
// broke: at a 900ms fall you have under a second to read a colour, read a lane,
// press a direction AND press a turn. That is not difficulty, it is a coin flip.
// The floors now sit only a little under the last handcrafted level, so the
// endless levels stay a test of consistency rather than of reflexes.
export const MIN_FALL_MS = 1250
export const MIN_SPAWN_INTERVAL_MS = 900

/**
 * Procedural continuation past the handcrafted campaign. Keeps escalating on
 * every axis but asymptotes rather than running away: `fallMs` and the spawn gap
 * decay toward the floors above, and quotas grow logarithmically. Cross-lane
 * pressure rises toward a 0.7 ceiling — pushing it to 1.0 would mean NO item
 * ever falls straight, which reads as noise rather than as difficulty.
 *
 * The decay is deliberately SLOW (0.985/level, not 0.97): the old rate reached
 * the floor within ~30 levels, so the endless mode was effectively a wall you
 * hit and then bounced off forever.
 */
const generateLevel = (id: number): LevelDef => {
  const past = id - HANDCRAFTED_COUNT // 1, 2, 3, …
  const h = hashInt(id)

  const last = LEVELS[HANDCRAFTED_COUNT - 1]!
  const decay = Math.pow(0.985, past)

  // Asymptotic decay from where the campaign left off, toward the floors.
  const fallMs = Math.round(MIN_FALL_MS + (last.fallMs - MIN_FALL_MS) * decay)
  const spawnIntervalMs = Math.round(
    MIN_SPAWN_INTERVAL_MS + (last.spawnIntervalMs - MIN_SPAWN_INTERVAL_MS) * decay
  )

  // Quotas grow slowly and unevenly (the hash decorrelates the four colours so
  // the top bar doesn't read as four identical numbers). The base picks up
  // roughly where L24 leaves off (~6 per colour) rather than jumping past it.
  const base = 5 + Math.floor(Math.log2(past + 1) * 1.2)
  const quotas: Partial<Record<CandyColor, number>> = {}
  CANDY_COLORS.forEach((c, i) => {
    quotas[c] = base + ((h >> (i * 3)) & 0x1)
  })

  return {
    id,
    theme: (h & 0x1) === 0 ? 'fruit' : 'bakery',
    quotas,
    fallMs,
    spawnIntervalMs,
    spawnJitterMs: 160,
    crossLaneChance: Math.min(0.7, 0.4 + past * 0.01),
    maxMisses: 3,
    // Bombs keep climbing but stop at a quarter of the board: past that they
    // stop being a hazard you read and start being noise you survive.
    hazardChance: Math.min(0.25, 0.18 + past * 0.004)
  }
}

/** The definition for any level id ≥ 1. Handcrafted where authored, generated
 *  beyond. Ids below 1 clamp to level 1. */
export const getLevel = (id: number): LevelDef => {
  const n = Math.max(1, Math.floor(id))
  const level = LEVELS[n - 1] ?? generateLevel(n)
  // Golden candy is pure upside, so it turns up long before bombs do — but never
  // on levels 1–2, which are still teaching the core read.
  if (level.goldenChance === undefined && n >= GOLDEN_FROM_LEVEL) {
    return { ...level, goldenChance: GOLDEN_CHANCE }
  }
  return level
}

// ─── Endless mode ───────────────────────────────────────────────────────────

export const ENDLESS_LEVEL_ID = -2

/**
 * Endless. The quota is set beyond any reachable number, so the level can never
 * be "cleared" — the run ends when the miss budget does, and survival IS the
 * score. The pace ramps continuously from a gentle opening (see the engine's
 * `endlessRamp`), so it starts as a warm-up and finishes as a wall.
 *
 * A single miss budget of 3 keeps it tense; a generous one would just make the
 * early minutes a formality nobody wants to sit through twice.
 */
export const getEndlessLevel = (): LevelDef => ({
  id: ENDLESS_LEVEL_ID,
  theme: Math.random() < 0.5 ? 'fruit' : 'bakery',
  quotas: { green: 9999, pink: 9999, blue: 9999, yellow: 9999 },
  fallMs: 2600,
  spawnIntervalMs: 1700,
  spawnJitterMs: 180,
  crossLaneChance: 0.25,
  maxMisses: 3,
  hazardChance: 0.10,
  goldenChance: 0.06,
  endless: true
})

// ─── Daily Challenge ────────────────────────────────────────────────────────
//
// One level a day, the SAME level for every player on the planet, generated from
// the date. That "we all played the same thing today" is what makes a daily
// worth talking about; a randomly-rolled private level is just another level.
//
// It carries its own id so nothing in the campaign can collide with it — the
// progress layer keys stars/fails by level id, and a daily must never write into
// level 7's record.

export const DAILY_LEVEL_ID = -1

/** Local calendar day, `YYYY-MM-DD`. Local, not UTC: a "daily" that rolls over at
 *  3am local time feels broken to the player living in that timezone. */
export const todayKey = (): string => {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/** FNV-1a over the date string — same day, same level, on every device. */
const hashStr = (s: string): number => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * The Daily Challenge level for a given day.
 *
 * Tuned as a SHOWCASE, not a wall: all four colours and heavy cross-lane
 * pressure so it feels like an event, but a pace around the level-18 mark and a
 * quota you can finish in about a minute. You get one attempt a day — a daily
 * that most players fail is a daily most players stop opening.
 */
export const getDailyLevel = (day: string = todayKey()): LevelDef => {
  const h = hashStr(day)

  return {
    id: DAILY_LEVEL_ID,
    theme: (h & 0x1) === 0 ? 'fruit' : 'bakery',
    quotas: {
      green: 4 + ((h >> 2) & 0x3),
      pink: 4 + ((h >> 5) & 0x3),
      blue: 4 + ((h >> 8) & 0x3),
      yellow: 4 + ((h >> 11) & 0x3)
    },
    fallMs: 1850 - ((h >> 14) & 0x7) * 25,          // ~1675–1850ms
    spawnIntervalMs: 1220 - ((h >> 17) & 0x7) * 20, // ~1080–1220ms
    spawnJitterMs: 200,
    crossLaneChance: 0.45 + ((h >> 20) & 0x3) * 0.05,
    maxMisses: 4
  }
}
