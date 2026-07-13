import { ref, computed, watch, type Ref } from 'vue'
import { getState, setState, candyState } from '@/use/useCandyState'
import { saveDataVersion, flushSaveNow } from '@/use/useSaveStatus'
import { MISSIONS_KEY } from '@/keys'
import useCandyConfig from '@/use/useCandyConfig'
import useBattlePass from '@/use/useBattlePass'
import type { LevelSummary } from '@/use/useAchievements'

// ─── Daily mission triplet ──────────────────────────────────────────────────
//
// Three rotating goals, regenerated each local day, that give a reason to open
// the app daily beyond the login chest. Progress is fed by `recordLevel()` at
// the end of every level; completing a mission lets the player claim coins + a
// chunk of battle-pass XP. State persists in the single `candy_state` blob under
// `MISSIONS_KEY` as `{ day, missions }`, so it round-trips through cloud save.

export type MissionType = 'coins' | 'catches' | 'combo' | 'clears' | 'perfects'

export interface Mission {
  type: MissionType
  /** Goal value; semantics depend on `type` (see MISSION_DEFS). */
  target: number
  /** Current progress toward `target`. */
  progress: number
  /** Coins granted on claim. */
  reward: number
  claimed: boolean
}

interface MissionState { day: string; missions: Mission[] }

/** Per-type config: a few candidate targets (a daily seed picks one) and the
 *  matching coin reward. `combo` is a best-single-level goal; the rest
 *  accumulate across the day's levels. */
const MISSION_DEFS: Record<MissionType, { targets: number[]; reward: number }> = {
  coins: { targets: [120, 180, 240], reward: 60 },
  catches: { targets: [40, 60, 90], reward: 70 },
  combo: { targets: [8, 12, 16], reward: 70 },
  clears: { targets: [2, 3, 5], reward: 80 },
  perfects: { targets: [1, 2, 3], reward: 100 }
}
const ALL_TYPES: MissionType[] = ['coins', 'catches', 'combo', 'clears', 'perfects']

const todayKey = (): string => new Date().toISOString().slice(0, 10)

/** Deterministic 32-bit hash of a string (so a given day yields stable goals). */
const hashStr = (s: string): number => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Build the day's three missions deterministically from the date string, so
 *  the same day always shows the same goals (even across reloads / devices). */
const generateMissions = (day: string): Mission[] => {
  const seed = hashStr(day)
  // Rotate the 5-type catalogue by the seed and take 3 — every day is a
  // different trio, but the same trio on every device.
  const offset = seed % ALL_TYPES.length
  const types = Array.from({ length: 3 }, (_, i) => ALL_TYPES[(offset + i) % ALL_TYPES.length]!)
  return types.map((type, i) => {
    const def = MISSION_DEFS[type]
    const target = def.targets[(seed >> (i * 3)) % def.targets.length]!
    return { type, target, progress: 0, reward: def.reward, claimed: false }
  })
}

const loadState = (): MissionState => {
  const v = getState<Partial<MissionState> | null>(MISSIONS_KEY, null)
  const day = todayKey()
  if (!v || v.day !== day || !Array.isArray(v.missions) || v.missions.length === 0) {
    return { day, missions: generateMissions(day) }
  }
  // Sanitize persisted missions against the current defs.
  const missions = v.missions
    .filter((m): m is Mission => !!m && ALL_TYPES.includes(m.type as MissionType))
    .map((m) => ({
      type: m.type,
      target: Number(m.target) > 0 ? Number(m.target) : (MISSION_DEFS[m.type].targets[0] ?? 1),
      progress: Number.isFinite(Number(m.progress)) ? Math.max(0, Number(m.progress)) : 0,
      reward: Number(m.reward) || MISSION_DEFS[m.type].reward,
      claimed: m.claimed === true
    }))
  return { day, missions: missions.length ? missions : generateMissions(day) }
}

const state: Ref<MissionState> = ref(loadState())

const refresh = (): void => {
  const next = loadState()
  // Only replace when the day rolled over, so we don't clobber in-memory
  // progress mid-session on unrelated state bumps.
  if (next.day !== state.value.day) state.value = next
}
watch(saveDataVersion, refresh)
watch(candyState, refresh, { deep: false })

const persist = (): void => {
  setState(MISSIONS_KEY, state.value)
  void flushSaveNow()
}

/** Count of completed-but-unclaimed missions — drives the HUD button badge. */
export const claimableMissionCount = computed(
  () => state.value.missions.filter((m) => !m.claimed && m.progress >= m.target).length
)

const useMissions = () => {
  const { addCoins } = useCandyConfig()
  const { awardXp } = useBattlePass()

  // Roll the day over if needed (e.g. the app was left open past midnight).
  const ensureToday = (): void => {
    if (state.value.day !== todayKey()) state.value = loadState()
  }

  const missions = computed(() => state.value.missions)

  /** Feed one finished level into the daily missions. `coins`/`catches`
   *  accumulate across the day; `combo` keeps the best single level; `clears`
   *  and `perfects` count qualifying finishes. */
  const recordLevel = (run: LevelSummary): void => {
    ensureToday()
    // Coerce every input to a finite, non-negative number. A stale field
    // (undefined) or a NaN that crept into the persisted blob would otherwise
    // poison `progress` permanently via `+=`, surfacing as "NaN /" in the UI.
    const catches = Math.max(0, Number(run.catches) || 0)
    const coins = Math.max(0, Number(run.coins) || 0)
    const bestCombo = Math.max(0, Number(run.bestCombo) || 0)

    let changed = false
    for (const m of state.value.missions) {
      if (m.claimed) continue
      // Self-heal any already-corrupt progress before accumulating.
      const cur = Number.isFinite(m.progress) ? m.progress : 0
      const before = cur
      if (m.type === 'coins') m.progress = cur + coins
      else if (m.type === 'catches') m.progress = cur + catches
      else if (m.type === 'clears') m.progress = cur + (run.cleared ? 1 : 0)
      else if (m.type === 'perfects') m.progress = cur + (run.cleared && run.perfect ? 1 : 0)
      else if (m.type === 'combo') m.progress = Math.max(cur, bestCombo)
      if (m.progress !== before) changed = true
    }
    if (changed) {
      state.value = { ...state.value } // trigger reactivity
      persist()
    }
  }

  /** Claim a completed mission's reward (coins + battle-pass XP). */
  const claim = (index: number): boolean => {
    ensureToday()
    const m = state.value.missions[index]
    if (!m || m.claimed || m.progress < m.target) return false
    m.claimed = true
    addCoins(m.reward)
    awardXp(20)
    state.value = { ...state.value }
    persist()
    return true
  }

  return { missions, recordLevel, claim, claimableMissionCount }
}

export default useMissions
