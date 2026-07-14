// ─── Drop-in art overrides ──────────────────────────────────────────────────
//
// Every drawable in the game has a stable KEY. The renderer asks this module
// for `artImage(key)`; if the player-supplied file exists it gets an
// `HTMLImageElement` and blits it, otherwise it gets `null` and falls back to
// the procedural neon art it already ships. So the game is complete and shippable
// today, and dropping `public/images/item-fruit-pink.webp` into the folder
// swaps that sprite in on the next load — no code change, no manifest edit.
//
// Probing rules:
//   • `.webp` is tried first, then `.png` (webp is smaller; png is the
//     universal escape hatch).
//   • A file only counts as present if it actually DECODES. A 404 that a dev
//     server answers with an HTML error page still fires `onload` on some
//     browsers, so we additionally require non-zero intrinsic dimensions.
//   • Probing runs OFF the hot path (kicked off after first paint via
//     `primeArtOverrides()`), so a cold start never waits on 20 HEAD-ish
//     requests before the first frame.
//
// See `art-todo.md` for the exact file list, sizes and style specs.

import { ref } from 'vue'
import { prependBaseUrl } from '@/utils/function'

export type ArtKey =
  // Falling items, per theme × colour (GDD 2.2)
  | 'item-fruit-green' | 'item-fruit-pink' | 'item-fruit-blue' | 'item-fruit-yellow'
  | 'item-bakery-green' | 'item-bakery-pink' | 'item-bakery-blue' | 'item-bakery-yellow'
  // The bomb (one sprite — it is theme- and colour-agnostic by design: it must
  // never read as "a candy of some colour", which is the whole point of it).
  | 'item-bomb'
  // Golden candy, per colour. Theme-agnostic — the gold treatment IS its theme.
  | 'item-golden-green' | 'item-golden-pink' | 'item-golden-blue' | 'item-golden-yellow'
  // Cube facets, per colour (GDD 2.1)
  | 'cube-facet-green' | 'cube-facet-pink' | 'cube-facet-blue' | 'cube-facet-yellow'
  // Scenery
  | 'background' | 'guide-node'

const ART_KEYS: readonly ArtKey[] = [
  'item-fruit-green', 'item-fruit-pink', 'item-fruit-blue', 'item-fruit-yellow',
  'item-bakery-green', 'item-bakery-pink', 'item-bakery-blue', 'item-bakery-yellow',
  'item-bomb',
  'item-golden-green', 'item-golden-pink', 'item-golden-blue', 'item-golden-yellow',
  'cube-facet-green', 'cube-facet-pink', 'cube-facet-blue', 'cube-facet-yellow',
  'background', 'guide-node'
] as const

const EXTENSIONS = ['webp', 'png'] as const

/** Decoded overrides, keyed. Absent = use the procedural fallback. */
const overrides = new Map<ArtKey, HTMLImageElement>()

/** Bumped whenever an override resolves, so a Vue-side consumer can re-render.
 *  The canvas renderer doesn't need it (it reads `artImage` every frame) but a
 *  DOM component showing an item icon does. */
export const artVersion = ref(0)

/** The override image for `key`, or null when none was dropped in. Cheap enough
 *  to call every frame — it's a Map hit. */
export const artImage = (key: ArtKey): HTMLImageElement | null =>
  overrides.get(key) ?? null

const probeOne = (key: ArtKey): Promise<void> =>
  new Promise<void>((resolve) => {
    let extIdx = 0
    const tryNext = (): void => {
      if (extIdx >= EXTENSIONS.length) {
        resolve()
        return
      }
      const ext = EXTENSIONS[extIdx++]
      const img = new Image()
      img.onload = () => {
        // A real decode has real dimensions. Dev servers that answer a missing
        // asset with an HTML fallback page can still fire onload — this is what
        // catches that and moves on to the next extension.
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          overrides.set(key, img)
          artVersion.value++
          resolve()
        } else {
          tryNext()
        }
      }
      img.onerror = () => tryNext()
      img.src = prependBaseUrl(`images/${key}.${ext}`)
    }
    tryNext()
  })

let primed = false

/**
 * Kick off the override probe for every key. Fire-and-forget, AFTER first paint
 * — the game is fully playable on its procedural art while this resolves, and
 * any sprite that lands simply appears on the next frame that draws it.
 */
export const primeArtOverrides = (): void => {
  if (primed) return
  primed = true
  for (const key of ART_KEYS) void probeOne(key)
}

/** Test-only: drop everything discovered so far. */
export const __resetArtOverrides = (): void => {
  overrides.clear()
  primed = false
  artVersion.value = 0
}
