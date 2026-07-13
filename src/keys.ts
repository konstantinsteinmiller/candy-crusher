// ─── Game-progress field catalogue ──────────────────────────────────────────
//
// Field names INSIDE the single `candy_state` blob (see `useCandyState.ts`).
// These are not separate localStorage keys — they're properties of the one
// persisted object — but they're still a contract with the player base:
// renaming any of them strands existing players' progress on the old field.
// Treat them as load-bearing constants.

/** Highest level the player has UNLOCKED (i.e. the next one to play). */
export const LEVEL_KEY = 'candy_level'
/** Highest level ever reached — never decreases, drives unlock gates. */
export const MAX_LEVEL_KEY = 'candy_max_level'
/** Per-level star rating: Record<levelId, 1 | 2 | 3>. Best result is kept. */
export const STARS_KEY = 'candy_stars'
/** Consecutive failed attempts per level: Record<levelId, number>. Drives the
 *  rubber-band assist (each loss slows time a little); cleared on a win. */
export const FAILS_KEY = 'candy_fails'
/** Coin wallet (plain number). */
export const COINS_KEY = 'candy_coins'
/** Best score across all levels. */
export const BEST_SCORE_KEY = 'candy_best_score'
/** Lifetime levels started — GamePix happy-moment cadence + battle pass. */
export const GAMES_PLAYED_KEY = 'candy_games_played'
/** Longest catch combo ever reached. */
export const BEST_COMBO_KEY = 'candy_best_combo'
/** Daily missions: { day: 'YYYY-MM-DD', missions: Mission[] } (regen per day). */
export const MISSIONS_KEY = 'candy_missions'
/** Achievements: { claimed: string[], stats: { catches, coins, perfects,
 *  clears, bestCombo } }. Lifetime counters + which milestones were banked. */
export const ACHIEVEMENTS_KEY = 'candy_achievements'
/** First-run-of-day 2× bonus bookkeeping: the local day it was last consumed. */
export const DAILY_BONUS_DAY_KEY = 'candy_daily_bonus_day'
/** First-run onboarding assist consumed flag (true once level 1 finishes). */
export const ONBOARDED_KEY = 'candy_onboarded'
/** Star-gated reward chests already claimed: string[] of chest ids. */
export const STAR_CHESTS_KEY = 'candy_star_chests'
/** Cube skins: { owned: string[], selected: string }. */
export const SKINS_KEY = 'candy_skins'
/** Boosters armed for the NEXT level: string[] of booster ids. Consumed on
 *  level start, so a paid booster can never be silently lost to a reload. */
export const BOOSTERS_KEY = 'candy_boosters'
/** Daily Challenge bookkeeping: { day: 'YYYY-MM-DD', done: boolean, stars: number }. */
export const DAILY_CHALLENGE_KEY = 'candy_daily_challenge'
/** Endless-mode personal best: { score, time, catches }. Kept separate from the
 *  campaign's best score — a 40k endless run and a 3k level clear are not the
 *  same achievement, and merging them makes the campaign best unbeatable. */
export const BEST_ENDLESS_KEY = 'candy_best_endless'
/** Mobile-only hard audio mute (boolean). On phones the OS volume rocker owns
 *  the device level and the Web Audio gain has no effect, so the on-screen mute
 *  is a silence toggle instead: suspend all audio + block new music/SFX.
 *  Persisted so it sticks across sessions; only honoured on mobile. */
export const MOBILE_MUTE_KEY = 'candy_mobile_mute'
