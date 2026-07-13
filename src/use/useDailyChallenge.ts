import { ref, computed, watch, type Ref } from 'vue'
import { getState, setState, candyState } from '@/use/useCandyState'
import { saveDataVersion, flushSaveNow } from '@/use/useSaveStatus'
import { DAILY_CHALLENGE_KEY } from '@/keys'
import useCandyConfig from '@/use/useCandyConfig'
import { getDailyLevel, todayKey } from '@/use/useCandyLevels'

// ─── Daily Challenge ────────────────────────────────────────────────────────
//
// One level a day, identical for every player on Earth, generated from the date.
// The "we all played the same one today" is what makes a daily worth opening;
// a privately-rolled random level is just another level.
//
// One attempt per day. That is what gives it stakes — but it is also why the
// level itself is tuned as a showcase rather than a wall (see `getDailyLevel`):
// a daily most players fail is a daily most players stop opening.

interface DailyState {
  /** Local calendar day this record is about. */
  day: string
  /** The one attempt has been spent (win OR lose). */
  done: boolean
  /** Stars earned, 0 if failed. */
  stars: number
  /** Coins paid out. */
  coins: number
}

const empty = (): DailyState => ({ day: todayKey(), done: false, stars: 0, coins: 0 })

const loadState = (): DailyState => {
  const v = getState<Partial<DailyState> | null>(DAILY_CHALLENGE_KEY, null)
  // A record from a previous day is stale by definition — today is a fresh
  // attempt, which is the entire point of a daily.
  if (!v || v.day !== todayKey()) return empty()
  return {
    day: todayKey(),
    done: v.done === true,
    stars: Number.isFinite(Number(v.stars)) ? Math.max(0, Math.min(3, Number(v.stars))) : 0,
    coins: Number.isFinite(Number(v.coins)) ? Math.max(0, Number(v.coins)) : 0
  }
}

const state: Ref<DailyState> = ref(loadState())

const refresh = (): void => {
  const next = loadState()
  // Only replace on a day rollover or a genuine change, so an unrelated blob
  // bump can't wipe an in-progress attempt.
  if (next.day !== state.value.day || next.done !== state.value.done) state.value = next
}
watch(saveDataVersion, refresh)
watch(candyState, refresh, { deep: false })

const persist = (): void => {
  setState(DAILY_CHALLENGE_KEY, state.value)
  void flushSaveNow()
}

/** Base payout for clearing it, plus a bonus per star. Deliberately fat — this
 *  is the reason to come back tomorrow. */
export const DAILY_BASE_COINS = 300
export const DAILY_STAR_COINS = 200

/** Has today's attempt been spent? */
export const isDailyDone = computed(() => {
  // Recompute against the live clock, so leaving the tab open past midnight
  // doesn't strand the player on yesterday's "done".
  if (state.value.day !== todayKey()) return false
  return state.value.done
})

export const dailyStars = computed(() => (state.value.day === todayKey() ? state.value.stars : 0))

/** Milliseconds until the next daily unlocks — drives the "come back in 4h" timer. */
export const msUntilTomorrow = (): number => {
  const now = new Date()
  const midnight = new Date(now)
  midnight.setHours(24, 0, 0, 0)
  return midnight.getTime() - now.getTime()
}

const useDailyChallenge = () => {
  const { addCoins } = useCandyConfig()

  /** Today's level. Same for everyone, every device. */
  const level = computed(() => getDailyLevel())

  /** Spend the day's attempt and pay out. Called for BOTH a clear and a failure —
   *  the attempt is spent either way, which is what makes it a challenge. */
  const recordAttempt = (cleared: boolean, stars: number): number => {
    // Guard against a double-record (the phase watcher can fire more than once
    // across a remount) — the payout must land exactly once.
    if (state.value.day === todayKey() && state.value.done) return 0

    const coins = cleared ? DAILY_BASE_COINS + DAILY_STAR_COINS * stars : 0
    state.value = {
      day: todayKey(),
      done: true,
      stars: cleared ? stars : 0,
      coins
    }
    if (coins > 0) addCoins(coins)
    persist()
    return coins
  }

  return { level, recordAttempt, isDailyDone, dailyStars, msUntilTomorrow }
}

export default useDailyChallenge
