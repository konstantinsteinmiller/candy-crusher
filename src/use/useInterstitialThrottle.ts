// ─── Interstitial frequency cap ─────────────────────────────────────────────
//
// The result-screen interstitial fires on EVERY level clear and EVERY level
// fail. Without a cap that is brutal: a player stuck on level 20 fails in ~30
// seconds, retries, fails again — and eats a full-screen ad each time. That is
// the single fastest way to turn a hard level into an uninstall, and portals
// police it (CrazyGames and GameDistribution both expect a couple of minutes of
// gameplay between interstitials).
//
// The cap is deliberately NOT enforced inside `showMidgameAd` itself. The
// first-play interstitial is a GameMonetize / GameDistribution *moderation
// requirement* — swallowing it to satisfy a frequency rule would trade an
// approval for a nicety. Call sites that are free to skip an ad gate on
// `isInterstitialThrottled()`; the ones that are not, don't.

/** Minimum gap between two interstitials. Matches the rewarded-ad convention. */
export const INTERSTITIAL_MIN_GAP_MS = 120_000

let lastShownAt = 0

/** True when an interstitial played too recently to show another one. */
export const isInterstitialThrottled = (now: number = Date.now()): boolean =>
  lastShownAt > 0 && now - lastShownAt < INTERSTITIAL_MIN_GAP_MS

/**
 * Record that an interstitial actually played. Called from `showMidgameAd`, so
 * every placement — including the first-play one that bypasses the gate — starts
 * the clock for the next one.
 */
export const recordInterstitialShown = (now: number = Date.now()): void => {
  lastShownAt = now
}

/** Test-only. */
export const __resetInterstitialThrottle = (): void => {
  lastShownAt = 0
}
