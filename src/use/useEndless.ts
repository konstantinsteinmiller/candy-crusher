import { ref, computed, watch, type Ref } from 'vue'
import { getState, setState, candyState } from '@/use/useCandyState'
import { saveDataVersion, flushSaveNow } from '@/use/useSaveStatus'
import { BEST_ENDLESS_KEY } from '@/keys'

// ─── Endless mode ───────────────────────────────────────────────────────────
//
// For the players who have run out of campaign. The pace ramps continuously
// rather than in level-sized steps, so it opens as a warm-up and finishes as a
// wall — and the moment it beats you IS your score.
//
// It deliberately keeps its own best-score record rather than sharing the
// campaign's: a 40,000-point endless run and a 3,000-point level clear are not
// the same achievement, and merging them would make the campaign's personal best
// permanently unbeatable and therefore meaningless.

interface EndlessBest {
  score: number
  /** Seconds survived. */
  time: number
  /** Catches made. */
  catches: number
}

const empty = (): EndlessBest => ({ score: 0, time: 0, catches: 0 })

const num = (v: unknown): number => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : 0
}

const load = (): EndlessBest => {
  const v = getState<Partial<EndlessBest> | null>(BEST_ENDLESS_KEY, null)
  if (!v || typeof v !== 'object') return empty()
  return { score: num(v.score), time: num(v.time), catches: num(v.catches) }
}

const best: Ref<EndlessBest> = ref(load())

const refresh = (): void => { best.value = load() }
watch(saveDataVersion, refresh)
watch(candyState, refresh, { deep: false })

export const endlessBest = computed(() => best.value)
export const hasEndlessRecord = computed(() => best.value.score > 0)

const useEndless = () => {
  /**
   * Record a finished run. Returns true if it beat the record — the caller uses
   * that to shout about it, which is the entire point of keeping one.
   *
   * Only the SCORE decides. Ranking on survival time instead would reward
   * standing still and dodging, which is the opposite of the game.
   */
  const recordRun = (run: { score: number; time: number; catches: number }): boolean => {
    const score = num(run.score)
    if (score <= best.value.score) return false

    best.value = {
      score: Math.floor(score),
      time: Math.floor(num(run.time)),
      catches: Math.floor(num(run.catches))
    }
    setState(BEST_ENDLESS_KEY, best.value)
    void flushSaveNow()
    return true
  }

  return { best: endlessBest, hasEndlessRecord, recordRun }
}

export default useEndless
