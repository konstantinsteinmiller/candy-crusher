// Background SFX preload — fires AFTER first paint so it never competes
// with the critical path.
//
// Without this, every SFX pays its first-play decode cost the moment the
// game fires it (grass-cut #1 stutters on the first mow, the chain-loop
// silences for a beat on round start). The decode is cheap individually
// (1-5 ms per .ogg) but happens in a flurry of small bursts during the
// opening seconds of gameplay — exactly when the player is forming a
// first impression. Decoding everything once, on an idle callback,
// pushes that work off the rendering thread before it gets noticed.
//
// `loadAudioBuffer` is idempotent — repeat calls hit the cache or join
// the pending decode promise, so it's safe to call this preload more
// than once (e.g. on every MawScene mount). The visibility-hidden /
// ad-show suspend system in `useAssets.ts` doesn't affect decode — it
// only gates playback — so this works correctly even if the tab is
// backgrounded during preload.

import { prependBaseUrl } from '@/utils/function'
import { loadAudioBuffer } from '@/use/useAssets'
import { SFX_FALLBACKS, markSfxPresent } from '@/use/useSound'

// The PLACEHOLDER sounds actually shipping today — every one of these is
// guaranteed present, and each is the stand-in for one of Candy Crusher's final
// sounds (see SFX_FALLBACKS in useSound.ts). Decoding them up front is what
// makes the first catch-burst smooth.
//
// DERIVED from the fallback map rather than hand-listed. The hand-written list
// had already drifted: `dodge` (the stand-in for `move`) and `gravity` (for
// `shield`) were missing, so the two most frequent sounds in the game — every
// lane change and every shield save — decoded late, on first use. Deriving it
// means adding a fallback can never again forget to preload its placeholder.
const PLACEHOLDER_SFX: ReadonlyArray<string> = [
  ...new Set([
    ...Object.values(SFX_FALLBACKS),
    // Played directly by name, so they have no fallback entry to derive from.
    'modal-open',
    'reward-continue'
  ])
]

/** The FINAL sound names the game asks for. None of these files ship yet — the
 *  probe below tries each one, and any that decodes takes over from its
 *  placeholder from that moment on. */
const FINAL_SFX: ReadonlyArray<string> = Object.keys(SFX_FALLBACKS)

let preloadStarted = false
let preloadDone: Promise<void> | null = null

/**
 * Decode every placeholder SFX, and probe for the final ones.
 *
 * The probe is what makes `public/audio/sfx/catch.ogg` a true drop-in: a
 * successful decode marks the name present in `useSound`, which immediately
 * starts routing `playSound('catch')` to the real file instead of the
 * `coin-pickup` placeholder. A failed decode is a silent non-event — the
 * placeholder just keeps serving.
 *
 * Idempotent: calling twice returns the SAME promise. Off the critical path —
 * the asset preloader runs it only after first paint.
 */
export const preloadGameplaySounds = (): Promise<void> => {
  if (preloadDone) return preloadDone
  preloadStarted = true

  const placeholders = PLACEHOLDER_SFX.map((name) =>
    loadAudioBuffer(prependBaseUrl(`audio/sfx/${name}.ogg`))
  )

  const probes = FINAL_SFX.map((name) =>
    // `quiet` — a probe miss is the EXPECTED case until the real file is dropped
    // in, so it must not warn. Without this every boot logs one scary-looking
    // decode failure per un-shipped sound.
    loadAudioBuffer(prependBaseUrl(`audio/sfx/${name}.ogg`), true)
      .then((buffer) => {
        // `loadAudioBuffer` resolves null on a 404 / decode failure, which is
        // the expected outcome until the real file is dropped in.
        if (buffer) markSfxPresent(name)
      })
      .catch(() => { /* not dropped in yet — placeholder keeps serving */ })
  )

  preloadDone = Promise.allSettled([...placeholders, ...probes]).then(() => undefined)
  return preloadDone
}

/** Schedule `preloadGameplaySounds()` on the first available idle slot.
 *  Falls back to `setTimeout(0)` on browsers that don't expose
 *  `requestIdleCallback` (mostly Safari). Either path runs after the
 *  current animation frame so the first paint isn't delayed. */
export const schedulePreloadOnIdle = (): void => {
  if (preloadStarted) return
  if (typeof window === 'undefined') return
  const ric = (window as any).requestIdleCallback as
    | ((cb: () => void, opts?: { timeout: number }) => number)
    | undefined
  if (typeof ric === 'function') {
    ric(() => preloadGameplaySounds(), { timeout: 2000 })
  } else {
    setTimeout(() => preloadGameplaySounds(), 0)
  }
}
