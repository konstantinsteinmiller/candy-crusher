import { ref, computed, watch, type Ref } from 'vue'
import { getState, setState, candyState } from '@/use/useCandyState'
import { saveDataVersion, flushSaveNow } from '@/use/useSaveStatus'
import { SKINS_KEY } from '@/keys'
import useCandyConfig from '@/use/useCandyConfig'
import { totalStars } from '@/use/useCandyProgress'

// ─── Cube skins ─────────────────────────────────────────────────────────────
//
// The coin sink. Coins currently only flow IN; with nothing to buy, every meta
// reward is an abstract number. The cube is on screen 100% of the time, which
// makes it the single best cosmetic surface in the game.
//
// **A skin must never touch the four gameplay colours.** Green / pink / blue /
// yellow are how the player reads what to catch — recolouring a facet would make
// a cosmetic into a difficulty modifier, and a paid one at that. So a skin only
// changes the *material*: the rim, the body, the sheen, the shading. The four
// hues stay exactly where they are.

export interface SkinStyle {
  /** Rim colour. `'auto'` = the facet's own edge colour (the default neon look);
   *  otherwise a fixed hex applied to every rim. */
  rim: 'auto' | string
  /** Rim thickness multiplier. */
  rimWidth: number
  /** Brightness of the facet fill at its lit outer edge / dark inner corner.
   *  These SHADE the colour; they never replace it. */
  fillLight: number
  fillDark: number
  /** The extruded body under the top plate. */
  body: string
  /** A glossy specular sweep across the top plate. */
  gloss: boolean
  /** Rim hue cycles over time (holographic). */
  shimmer: boolean
}

export interface SkinDef {
  id: string
  /** Coin price. 0 = free. */
  cost: number
  /** Total stars required before it can even be bought. 0 = no gate. */
  unlockStars: number
  style: SkinStyle
}

export const SKINS: ReadonlyArray<SkinDef> = [
  {
    id: 'neon',
    cost: 0,
    unlockStars: 0,
    style: { rim: 'auto', rimWidth: 1, fillLight: 1, fillDark: 0.42, body: 'rgba(6, 10, 26, 0.95)', gloss: false, shimmer: false }
  },
  {
    id: 'chrome',
    cost: 800,
    unlockStars: 0,
    style: { rim: '#eaf6ff', rimWidth: 1.6, fillLight: 1.12, fillDark: 0.30, body: 'rgba(52, 62, 82, 0.95)', gloss: true, shimmer: false }
  },
  {
    id: 'candy',
    cost: 1600,
    unlockStars: 0,
    style: { rim: '#ffffff', rimWidth: 2.1, fillLight: 1.25, fillDark: 0.62, body: 'rgba(120, 70, 110, 0.9)', gloss: true, shimmer: false }
  },
  {
    id: 'shadow',
    cost: 3000,
    unlockStars: 12,
    style: { rim: 'auto', rimWidth: 2.4, fillLight: 0.55, fillDark: 0.12, body: 'rgba(2, 3, 8, 0.98)', gloss: false, shimmer: false }
  },
  {
    id: 'gold',
    cost: 6000,
    unlockStars: 30,
    style: { rim: '#ffd23c', rimWidth: 2.2, fillLight: 1.05, fillDark: 0.38, body: 'rgba(92, 68, 12, 0.95)', gloss: true, shimmer: false }
  },
  {
    id: 'holo',
    cost: 12000,
    unlockStars: 60,
    style: { rim: 'auto', rimWidth: 2.0, fillLight: 1.15, fillDark: 0.34, body: 'rgba(24, 12, 48, 0.95)', gloss: true, shimmer: true }
  }
] as const

export const DEFAULT_SKIN = 'neon'

interface SkinState { owned: string[]; selected: string }

const validIds = new Set(SKINS.map((s) => s.id))

const loadState = (): SkinState => {
  const v = getState<Partial<SkinState> | null>(SKINS_KEY, null)
  const owned = Array.isArray(v?.owned)
    ? v!.owned.filter((id): id is string => typeof id === 'string' && validIds.has(id))
    : []
  if (!owned.includes(DEFAULT_SKIN)) owned.push(DEFAULT_SKIN)
  const selected = typeof v?.selected === 'string' && owned.includes(v.selected)
    ? v.selected
    : DEFAULT_SKIN
  return { owned, selected }
}

const state: Ref<SkinState> = ref(loadState())

const refresh = (): void => { state.value = loadState() }
watch(saveDataVersion, refresh)
watch(candyState, refresh, { deep: false })

const persist = (): void => {
  setState(SKINS_KEY, state.value)
  void flushSaveNow()
}

export const skinById = (id: string): SkinDef =>
  SKINS.find((s) => s.id === id) ?? SKINS[0]!

/** The style the RENDERER draws with. A plain getter, not a ref — the canvas
 *  reads it every frame and must not pay a reactivity lookup per draw. */
export const activeSkinStyle = (): SkinStyle => skinById(state.value.selected).style

export const selectedSkinId = computed(() => state.value.selected)
export const ownedSkinIds = computed(() => state.value.owned)

export interface SkinView extends SkinDef {
  owned: boolean
  equipped: boolean
  /** Star gate not yet met — can't be bought at any price. */
  starLocked: boolean
  affordable: boolean
}

const useCandySkins = () => {
  const { coins, spendCoins } = useCandyConfig()

  const list = computed<SkinView[]>(() =>
    SKINS.map((s) => {
      const owned = state.value.owned.includes(s.id)
      const starLocked = totalStars.value < s.unlockStars
      return {
        ...s,
        owned,
        equipped: state.value.selected === s.id,
        starLocked,
        affordable: coins.value >= s.cost
      }
    })
  )

  /** Buy a skin. Returns false (and spends nothing) if it's star-locked, already
   *  owned, or unaffordable. */
  const buy = (id: string): boolean => {
    const def = SKINS.find((s) => s.id === id)
    if (!def) return false
    if (state.value.owned.includes(id)) return false
    if (totalStars.value < def.unlockStars) return false
    if (!spendCoins(def.cost)) return false

    state.value = {
      owned: [...state.value.owned, id],
      selected: id            // buying equips it — nobody buys a skin to not wear it
    }
    persist()
    return true
  }

  const equip = (id: string): boolean => {
    if (!state.value.owned.includes(id)) return false
    state.value = { ...state.value, selected: id }
    persist()
    return true
  }

  return { list, coins, buy, equip, selectedSkinId, ownedSkinIds }
}

export default useCandySkins
