import { ref, computed, watch, type Ref } from 'vue'
import { getState, setState, candyState } from '@/use/useCandyState'
import { saveDataVersion, flushSaveNow } from '@/use/useSaveStatus'
import { ACHIEVEMENTS_KEY } from '@/keys'
import useCandyConfig from '@/use/useCandyConfig'
import useCandyProgress from '@/use/useCandyProgress'

// ─── Achievements / milestone quests ────────────────────────────────────────
//
// Lifetime milestones that turn incidental play into goals. Each grants a
// one-time coin payout, scaled to how hard it is to reach — small for the early
// ones, fat for the grindy capstones. State lives in the single `candy_state`
// blob under `ACHIEVEMENTS_KEY`:
//   { claimed: string[], stats: { catches, coins, perfects, clears, bestCombo } }
// Lifetime stats accumulate on every finished level via `recordLevel`; the
// "highest level reached" metric reads `progress.maxLevel` directly.

/** Which counter an achievement measures. `level` reads progress.maxLevel; the
 *  rest read the persisted lifetime stats. */
export type AchievementMetric = 'catches' | 'coins' | 'perfects' | 'clears' | 'bestCombo' | 'level'

export interface AchievementDef {
  id: string
  metric: AchievementMetric
  /** Goal value for `metric`. */
  target: number
  /** Coins granted on claim — scaled to difficulty. */
  reward: number
}

interface AchievementStats {
  /** Lifetime items caught on the correct facet. */
  catches: number
  /** Lifetime coins earned from level payouts. */
  coins: number
  /** Lifetime FLAWLESS clears (zero misses → 3 stars). */
  perfects: number
  /** Lifetime level clears. */
  clears: number
  /** Best catch combo ever reached. */
  bestCombo: number
}

interface AchievementState {
  claimed: string[]
  stats: AchievementStats
}

// Ordered roughly easy → hard. Rewards intentionally modest and back-loaded so
// achievements feel earned, not like a coin faucet.
export const ACHIEVEMENTS: ReadonlyArray<AchievementDef> = [
  // Lifetime catches — the headline ladder.
  { id: 'catches100', metric: 'catches', target: 100, reward: 100 },
  { id: 'catches500', metric: 'catches', target: 500, reward: 300 },
  { id: 'catches2k', metric: 'catches', target: 2000, reward: 600 },
  { id: 'catches10k', metric: 'catches', target: 10000, reward: 3000 },
  // Highest level ever reached.
  { id: 'level5', metric: 'level', target: 5, reward: 200 },
  { id: 'level11', metric: 'level', target: 11, reward: 500 },
  { id: 'level24', metric: 'level', target: 24, reward: 1500 },
  // Lifetime level clears.
  { id: 'clears25', metric: 'clears', target: 25, reward: 250 },
  { id: 'clears100', metric: 'clears', target: 100, reward: 1000 },
  // Flawless (3-star) clears — the skill ladder.
  { id: 'perfect1', metric: 'perfects', target: 1, reward: 100 },
  { id: 'perfect10', metric: 'perfects', target: 10, reward: 400 },
  { id: 'perfect30', metric: 'perfects', target: 30, reward: 1200 },
  // Best combo.
  { id: 'combo15', metric: 'bestCombo', target: 15, reward: 150 },
  { id: 'combo30', metric: 'bestCombo', target: 30, reward: 500 },
  // Lifetime coins earned.
  { id: 'coins5k', metric: 'coins', target: 5000, reward: 400 }
] as const

/** One finished level, as reported by the scene. Shared with `useMissions`. */
export interface LevelSummary {
  catches: number
  coins: number
  perfect: boolean
  cleared: boolean
  bestCombo: number
  level: number
}

const emptyStats = (): AchievementStats => ({
  catches: 0, coins: 0, perfects: 0, clears: 0, bestCombo: 0
})

const num = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : 0
}

const loadState = (): AchievementState => {
  const v = getState<Partial<AchievementState> | null>(ACHIEVEMENTS_KEY, null)
  const stats = emptyStats()
  if (v && v.stats && typeof v.stats === 'object') {
    const s = v.stats as Partial<AchievementStats>
    stats.catches = num(s.catches)
    stats.coins = num(s.coins)
    stats.perfects = num(s.perfects)
    stats.clears = num(s.clears)
    stats.bestCombo = num(s.bestCombo)
  }
  const validIds = new Set(ACHIEVEMENTS.map((a) => a.id))
  const claimed = Array.isArray(v?.claimed)
    ? v!.claimed.filter((id): id is string => typeof id === 'string' && validIds.has(id))
    : []
  return { claimed, stats }
}

const state: Ref<AchievementState> = ref(loadState())

const refresh = (): void => { state.value = loadState() }
watch(saveDataVersion, refresh)
watch(candyState, refresh, { deep: false })

const persist = (): void => {
  setState(ACHIEVEMENTS_KEY, state.value)
  void flushSaveNow()
}

/** Lifetime value backing a given metric (`level` reads live max-level). */
const metricValue = (metric: AchievementMetric, maxLevel: number): number => {
  if (metric === 'level') return maxLevel
  return state.value.stats[metric]
}

/** Count of completed-but-unclaimed achievements — drives the HUD badge. We
 *  can't read maxLevel at module scope, so this only counts the stat-backed
 *  metrics here; the composable's `pendingCount` includes `level` too. */
export const claimableAchievementCount = (maxLevel: number): number =>
  ACHIEVEMENTS.filter(
    (a) => !state.value.claimed.includes(a.id) && metricValue(a.metric, maxLevel) >= a.target
  ).length

export interface AchievementView extends AchievementDef {
  current: number
  claimed: boolean
  complete: boolean
  claimable: boolean
}

const useAchievements = () => {
  const { addCoins } = useCandyConfig()
  const progress = useCandyProgress()

  const list = computed<AchievementView[]>(() =>
    ACHIEVEMENTS.map((a) => {
      const current = metricValue(a.metric, progress.maxLevel.value)
      const complete = current >= a.target
      const claimed = state.value.claimed.includes(a.id)
      return { ...a, current, complete, claimed, claimable: complete && !claimed }
    })
  )

  const pendingCount = computed(() => list.value.filter((a) => a.claimable).length)
  const hasUnclaimed = computed(() => pendingCount.value > 0)

  /** Accumulate one finished level's stats into the lifetime counters. Fires on
   *  BOTH a clear and a failure — the catches happened either way. */
  const recordLevel = (run: LevelSummary): void => {
    const s = state.value.stats
    state.value = {
      claimed: state.value.claimed,
      stats: {
        catches: s.catches + num(run.catches),
        coins: s.coins + num(run.coins),
        perfects: s.perfects + (run.cleared && run.perfect ? 1 : 0),
        clears: s.clears + (run.cleared ? 1 : 0),
        bestCombo: Math.max(s.bestCombo, num(run.bestCombo))
      }
    }
    persist()
  }

  /** Claim a completed achievement's coins. Returns the amount, or 0 if it
   *  wasn't claimable. */
  const claim = (id: string): number => {
    const a = ACHIEVEMENTS.find((x) => x.id === id)
    if (!a) return 0
    if (state.value.claimed.includes(id)) return 0
    if (metricValue(a.metric, progress.maxLevel.value) < a.target) return 0
    state.value = { ...state.value, claimed: [...state.value.claimed, id] }
    addCoins(a.reward)
    persist()
    return a.reward
  }

  return { list, pendingCount, hasUnclaimed, recordLevel, claim }
}

export default useAchievements
