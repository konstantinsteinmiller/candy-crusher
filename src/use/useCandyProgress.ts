import { ref, computed, watch, type Ref, type ComputedRef } from 'vue'
import { saveDataVersion, flushSaveNow } from '@/use/useSaveStatus'
import { getState, setState, candyState } from '@/use/useCandyState'
import {
  LEVEL_KEY, MAX_LEVEL_KEY, STARS_KEY, BEST_SCORE_KEY,
  GAMES_PLAYED_KEY, BEST_COMBO_KEY, FAILS_KEY
} from '@/keys'
import { starsForMisses } from '@/use/useCandyLevels'

// ─── Level / star progression ───────────────────────────────────────────────
//
// `level` is the level the player is currently ON. Clearing it advances to the
// next. `stars` keeps the BEST rating ever achieved per level, so replaying a
// level to chase a missing third star can never downgrade an existing result.
//
// All of it lives as fields inside the single `candy_state` blob, so it
// round-trips through cloud save as one object.

type Stars = 1 | 2 | 3
type StarMap = Record<number, Stars>
type FailMap = Record<number, number>

// ─── Rubber-band assist ─────────────────────────────────────────────────────
//
// Every consecutive failure on a level slows the game down a little for the
// next attempt, to a floor. It is the difference between "this level is hard"
// and "this level is a wall", and it is the single cheapest retention fix there
// is: the players who quit are the ones who lose the same level three times in
// a row.
//
// It is SILENT on purpose. Announcing "we made it easier for you" tells the
// player they are bad at the game right when they are already frustrated, and
// it devalues the win they are about to get. They just notice it got winnable.
//
// The counter is per-level and is wiped the moment the level is cleared, so a
// player who comes back later to chase a third star gets the level at full
// speed again.

/** Time slowed per consecutive loss. */
export const ASSIST_STEP = 0.15
/** The slowest the game will ever run — 60% speed. Below this the level stops
 *  being the level you failed at and becomes a different, duller one. */
export const ASSIST_FLOOR = 0.60

/** Game-speed multiplier for a level given how many times it has been failed in
 *  a row. 0 fails → 1.0 (full speed), 1 → 0.85, 2 → 0.70, 3+ → 0.60. */
export const timeScaleForFails = (fails: number): number => {
  const f = Math.max(0, Math.floor(fails))
  return Math.max(ASSIST_FLOOR, 1 - ASSIST_STEP * f)
}

const readNumber = (key: string, fallback: number): number => {
  const v = getState<unknown>(key)
  if (v === undefined || v === null) return fallback
  const n = typeof v === 'number' ? v : parseInt(String(v), 10)
  return Number.isFinite(n) ? n : fallback
}

const loadFails = (): FailMap => {
  const v = getState<unknown>(FAILS_KEY, null)
  const out: FailMap = {}
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
      const id = parseInt(k, 10)
      const n = Number(raw)
      if (Number.isFinite(id) && id >= 1 && Number.isFinite(n) && n > 0) {
        out[id] = Math.min(99, Math.floor(n))
      }
    }
  }
  return out
}

const loadStars = (): StarMap => {
  const v = getState<unknown>(STARS_KEY, null)
  const out: StarMap = {}
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
      const id = parseInt(k, 10)
      const s = Number(raw)
      if (Number.isFinite(id) && id >= 1 && (s === 1 || s === 2 || s === 3)) {
        out[id] = s as Stars
      }
    }
  }
  return out
}

const level: Ref<number> = ref(Math.max(1, readNumber(LEVEL_KEY, 1)))
const maxLevel: Ref<number> = ref(Math.max(1, readNumber(MAX_LEVEL_KEY, level.value)))
const stars: Ref<StarMap> = ref(loadStars())
const bestScore: Ref<number> = ref(readNumber(BEST_SCORE_KEY, 0))
const bestCombo: Ref<number> = ref(readNumber(BEST_COMBO_KEY, 0))
const gamesPlayed: Ref<number> = ref(readNumber(GAMES_PLAYED_KEY, 0))
const fails: Ref<FailMap> = ref(loadFails())

const refresh = (): void => {
  level.value = Math.max(1, readNumber(LEVEL_KEY, level.value))
  maxLevel.value = Math.max(1, readNumber(MAX_LEVEL_KEY, maxLevel.value))
  stars.value = loadStars()
  bestScore.value = readNumber(BEST_SCORE_KEY, bestScore.value)
  bestCombo.value = readNumber(BEST_COMBO_KEY, bestCombo.value)
  gamesPlayed.value = readNumber(GAMES_PLAYED_KEY, gamesPlayed.value)
  fails.value = loadFails()
}
watch(saveDataVersion, refresh)
watch(candyState, refresh, { deep: false })

// ─── Public reactive surface (also consumed by gamepixPlugin) ───────────────

/** Lifetime levels started. Drives the GamePix happy-moment cadence and the
 *  leaderboard score posting. */
export const gamesPlayedTotal: ComputedRef<number> = computed(() => gamesPlayed.value)
/** Highest level ever reached — the GamePix "level" metric. */
export const maxStageReached: ComputedRef<number> = computed(() => maxLevel.value)
/** Sum of every level's best star rating — the headline meta number, shown in
 *  the HUD and used to gate future star-priced content. */
export const totalStars: ComputedRef<number> = computed(() =>
  Object.values(stars.value).reduce<number>((sum, s) => sum + s, 0)
)
/** Best stars for one level, or 0 if never cleared. */
export const starsFor = (id: number): number => stars.value[id] ?? 0

/** Consecutive failed attempts on a level (0 once it has been cleared). */
export const failsFor = (id: number): number => fails.value[id] ?? 0

/** The rubber-band game-speed multiplier to run level `id` at right now. */
export const assistTimeScale = (id: number): number => timeScaleForFails(failsFor(id))

const useCandyProgress = () => {
  /** Record a cleared level: bank the best-ever star rating and unlock the next
   *  one. Returns the stars earned this attempt. Persists immediately — a
   *  level clear is a hard checkpoint. */
  const recordClear = (id: number, misses: number): Stars => {
    const earned = starsForMisses(misses)
    const prev = stars.value[id] ?? 0
    if (earned > prev) {
      stars.value = { ...stars.value, [id]: earned }
      setState(STARS_KEY, stars.value)
    }
    // Only advance when clearing the FRONTIER level. Replaying level 3 for a
    // third star must not bump a player who is already on level 12 back down.
    if (id >= level.value) {
      level.value = id + 1
      setState(LEVEL_KEY, level.value)
    }
    if (id + 1 > maxLevel.value) {
      maxLevel.value = id + 1
      setState(MAX_LEVEL_KEY, maxLevel.value)
    }
    // Clearing the level retires its rubber band. A player who returns later to
    // chase a missing third star should face the level at FULL speed — the
    // assist exists to get you past a wall, not to permanently discount a level
    // you have already beaten.
    if (fails.value[id] !== undefined) {
      const next = { ...fails.value }
      delete next[id]
      fails.value = next
      setState(FAILS_KEY, fails.value)
    }
    void flushSaveNow()
    return earned
  }

  /** Record a failed attempt. Each consecutive loss on a level slows the next
   *  attempt (see `timeScaleForFails`). Persists immediately: the whole point is
   *  that it survives the player rage-quitting and coming back. */
  const recordFail = (id: number): void => {
    fails.value = { ...fails.value, [id]: failsFor(id) + 1 }
    setState(FAILS_KEY, fails.value)
    void flushSaveNow()
  }

  /** Jump to a specific unlocked level (level select / retry). */
  const setLevel = (id: number): void => {
    const target = Math.max(1, Math.min(Math.floor(id), maxLevel.value))
    if (target === level.value) return
    level.value = target
    setState(LEVEL_KEY, level.value)
  }

  /** Count a started level (battle-pass + happy-moment cadence). */
  const recordGamePlayed = (): void => {
    gamesPlayed.value += 1
    setState(GAMES_PLAYED_KEY, gamesPlayed.value)
  }

  /** Record a finished level's score; updates the personal best. */
  const recordScore = (score: number): boolean => {
    if (!Number.isFinite(score) || score <= bestScore.value) return false
    bestScore.value = Math.floor(score)
    setState(BEST_SCORE_KEY, bestScore.value)
    void flushSaveNow()
    return true
  }

  /** Record the run's peak combo; updates the personal best. */
  const recordCombo = (combo: number): boolean => {
    if (!Number.isFinite(combo) || combo <= bestCombo.value) return false
    bestCombo.value = Math.floor(combo)
    setState(BEST_COMBO_KEY, bestCombo.value)
    return true
  }

  return {
    level,
    maxLevel,
    stars,
    totalStars,
    bestScore,
    bestCombo,
    gamesPlayed,
    starsFor,
    failsFor,
    assistTimeScale,
    recordClear,
    recordFail,
    setLevel,
    recordGamePlayed,
    recordScore,
    recordCombo
  }
}

export default useCandyProgress
