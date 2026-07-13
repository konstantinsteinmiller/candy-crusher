import { ref, computed, watch, type Ref } from 'vue'
import { getState, setState, candyState } from '@/use/useCandyState'
import { saveDataVersion, flushSaveNow } from '@/use/useSaveStatus'
import { STAR_CHESTS_KEY } from '@/keys'
import useCandyConfig from '@/use/useCandyConfig'
import { totalStars } from '@/use/useCandyProgress'

// ─── Star-gated reward chests ───────────────────────────────────────────────
//
// What stars are FOR. Without a sink, a 1-star clear has no consequence beyond a
// smaller number on a card, and there is no reason to ever replay a level you
// already beat. A star gate turns every level you scraped into owed money.
//
// Replaying solved levels is the cheapest content a game of this shape can ship:
// the levels already exist, and the player already knows how to lose them.

export interface StarChestDef {
  id: string
  /** Total stars needed to open it. */
  stars: number
  coins: number
}

// Spaced so the first one lands early enough to teach the mechanic (15 stars ≈
// five 3-star clears), and the last is a genuine long-haul goal.
export const STAR_CHESTS: ReadonlyArray<StarChestDef> = [
  { id: 'sc15', stars: 15, coins: 400 },
  { id: 'sc30', stars: 30, coins: 900 },
  { id: 'sc50', stars: 50, coins: 2000 },
  { id: 'sc75', stars: 75, coins: 4500 }
] as const

const validIds = new Set(STAR_CHESTS.map((c) => c.id))

const loadClaimed = (): string[] => {
  const v = getState<unknown>(STAR_CHESTS_KEY, null)
  return Array.isArray(v)
    ? v.filter((id): id is string => typeof id === 'string' && validIds.has(id))
    : []
}

const claimed: Ref<string[]> = ref(loadClaimed())

const refresh = (): void => { claimed.value = loadClaimed() }
watch(saveDataVersion, refresh)
watch(candyState, refresh, { deep: false })

export interface StarChestView extends StarChestDef {
  claimed: boolean
  /** Star requirement met and not yet taken — this is the one that glows. */
  claimable: boolean
  /** 0..1 toward the requirement, for the progress rail. */
  progress: number
}

/** Chests the player can open right now. Drives the badge on the Levels button,
 *  which is the only reason anyone would think to go look. */
export const claimableChestCount = computed(
  () => STAR_CHESTS.filter((c) => !claimed.value.includes(c.id) && totalStars.value >= c.stars).length
)

const useStarChests = () => {
  const { addCoins } = useCandyConfig()

  const list = computed<StarChestView[]>(() =>
    STAR_CHESTS.map((c) => ({
      ...c,
      claimed: claimed.value.includes(c.id),
      claimable: !claimed.value.includes(c.id) && totalStars.value >= c.stars,
      progress: Math.min(1, totalStars.value / c.stars)
    }))
  )

  /** Open a chest. Returns the coins paid out, or 0 if it wasn't claimable. */
  const claim = (id: string): number => {
    const def = STAR_CHESTS.find((c) => c.id === id)
    if (!def) return 0
    if (claimed.value.includes(id)) return 0
    if (totalStars.value < def.stars) return 0

    claimed.value = [...claimed.value, id]
    setState(STAR_CHESTS_KEY, claimed.value)
    addCoins(def.coins)
    void flushSaveNow()
    return def.coins
  }

  return { list, claim, claimableChestCount }
}

export default useStarChests
