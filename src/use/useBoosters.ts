import { ref, computed, watch, type Ref } from 'vue'
import { getState, setState, candyState } from '@/use/useCandyState'
import { saveDataVersion, flushSaveNow } from '@/use/useSaveStatus'
import { BOOSTERS_KEY } from '@/keys'
import useCandyConfig from '@/use/useCandyConfig'

// ─── Pre-level boosters ─────────────────────────────────────────────────────
//
// The second coin sink, and the rewarded-ad placement with the highest intent in
// the game: the player is staring at a level they just lost, deciding whether to
// try again. That is the moment they will happily watch thirty seconds of video.
//
// Boosters are ARMED before a level and consumed by starting it. They persist
// while armed, so a paid booster survives a reload — buying one and then losing
// it to a refresh would be the fastest way to make a player never buy another.

export type BoosterId = 'slowmo' | 'shield' | 'autopilot'

export interface BoosterDef {
  id: BoosterId
  coins: number
  /** Also obtainable with a rewarded ad. */
  adEligible: boolean
}

export const BOOSTERS: ReadonlyArray<BoosterDef> = [
  // Slow-Mo is the cheap, obvious one — it makes the level easier in the way a
  // struggling player already understands ("it's too fast").
  { id: 'slowmo', coins: 250, adEligible: true },
  // Shield buys survival, not stars (see `useCandyGame.onMiss`).
  { id: 'shield', coins: 400, adEligible: true },
  // Auto-Pilot is the premium one: it plays the opening for you.
  { id: 'autopilot', coins: 700, adEligible: true }
] as const

/** Game-speed multiplier applied by Slow-Mo. Roughly the `fallMs × 1.3` the
 *  roadmap asked for, expressed on the clock the engine already has. */
export const SLOWMO_SCALE = 0.75
/** Extra misses the Shield absorbs. */
export const SHIELD_CHARGES = 1
/** How many items Auto-Pilot solves outright. */
export const AUTOPILOT_CHARGES = 3

const validIds = new Set(BOOSTERS.map((b) => b.id))

const loadArmed = (): BoosterId[] => {
  const v = getState<unknown>(BOOSTERS_KEY, null)
  return Array.isArray(v)
    ? (v.filter((id): id is BoosterId => typeof id === 'string' && validIds.has(id as BoosterId)))
    : []
}

const armed: Ref<BoosterId[]> = ref(loadArmed())

const refresh = (): void => { armed.value = loadArmed() }
watch(saveDataVersion, refresh)
watch(candyState, refresh, { deep: false })

const persist = (): void => {
  setState(BOOSTERS_KEY, armed.value)
  void flushSaveNow()
}

/** Boosters currently armed for the next level. */
export const armedBoosters = computed(() => armed.value)
export const isArmed = (id: BoosterId): boolean => armed.value.includes(id)

/** The engine settings the armed boosters imply. Read by the scene when it
 *  launches a level. */
export const boosterEffects = () => ({
  timeScale: isArmed('slowmo') ? SLOWMO_SCALE : 1,
  shield: isArmed('shield') ? SHIELD_CHARGES : 0,
  autoPilot: isArmed('autopilot') ? AUTOPILOT_CHARGES : 0
})

const useBoosters = () => {
  const { coins, spendCoins } = useCandyConfig()

  const list = computed(() =>
    BOOSTERS.map((b) => ({
      ...b,
      armed: armed.value.includes(b.id),
      affordable: coins.value >= b.coins
    }))
  )

  /** Buy a booster with coins. */
  const buy = (id: BoosterId): boolean => {
    const def = BOOSTERS.find((b) => b.id === id)
    if (!def) return false
    if (armed.value.includes(id)) return false   // already armed — don't double-charge
    if (!spendCoins(def.coins)) return false
    armed.value = [...armed.value, id]
    persist()
    return true
  }

  /** Arm a booster the player earned by watching a rewarded ad. Charges nothing;
   *  the caller is responsible for having actually shown (and been granted) the
   *  ad first. */
  const grant = (id: BoosterId): boolean => {
    if (!validIds.has(id)) return false
    if (armed.value.includes(id)) return false
    armed.value = [...armed.value, id]
    persist()
    return true
  }

  /** Spend everything armed. Called at level start — a booster you paid for must
   *  be consumed by the level it was bought for, and exactly once. */
  const consume = (): void => {
    if (armed.value.length === 0) return
    armed.value = []
    persist()
  }

  return { list, coins, buy, grant, consume, armedBoosters, isArmed }
}

export default useBoosters
