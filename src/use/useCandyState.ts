import { ref, type Ref } from 'vue'

/**
 * Single-blob localStorage layer for Candy Crusher.
 *
 * EVERY persisted gameplay value the game touches lives inside ONE in-memory
 * record and only ONE localStorage key is ever written: `candy_state`. The
 * cloud-sync subsystem (SaveManager / strategies) only has to mirror this
 * single key (plus the `__save_meta__` blob) for a complete save. This keeps
 * localStorage pollution minimal and makes cloud hydration a single-object
 * round-trip.
 *
 * Field names inside the record use the `candy_` prefix for game progress
 * (`candy_level`, `candy_coins`, …). A handful of cross-cutting subsystems
 * reused wholesale from the platform layer keep their original `spinner_`
 * field names (user settings, battle pass, daily rewards, the ad-button
 * cooldown) — these are now just keys INSIDE the one blob, not their own
 * localStorage entries, so there is no extra pollution.
 *
 * Writes are debounced (trailing edge, hard-capped) and hard-flushed on
 * `pagehide` / tab-hide so a close mid-burst never drops data.
 */

export const STATE_KEY = 'candy_state'

/** Persisted values may be bare strings ("en"), stringified numbers ("120"),
 *  or stringified JSON. JSON.parse round-trips numbers/objects; bare strings
 *  throw, so we fall back to the raw value. Used by the one-shot fold of any
 *  legacy individual key into the blob. */
const tryParse = (raw: string): unknown => {
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

const persistRaw = (blob: Record<string, unknown>): void => {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(blob)) } catch { /* quota / private mode */ }
}

// ─── Debounced write batching ─────────────────────────────────────────
// The in-memory ref update is synchronous (consumers expect the new value to
// be readable immediately), but the actual localStorage persist is coalesced
// into a single trailing-edge write after PERSIST_DEBOUNCE_MS of quiet, with a
// hard cap so a continuous stream (score ticking every frame) still flushes
// roughly every PERSIST_MAX_WAIT_MS.
const PERSIST_DEBOUNCE_MS = 200
const PERSIST_MAX_WAIT_MS = 2500
let persistTimer: ReturnType<typeof setTimeout> | null = null
let firstDirtyAt = 0

/** Force the debounced blob write to happen NOW — cancels the pending timer
 *  and writes `candy_state` to localStorage synchronously. Called from the
 *  page-hide handlers below and (via `useSaveStatus.flushSaveNow`) at hard
 *  checkpoints (level clear, purchase, claim) so the cloud push starts
 *  immediately instead of waiting out the debounce. */
export const flushPersist = (): void => {
  if (persistTimer != null) {
    clearTimeout(persistTimer)
    persistTimer = null
  }
  firstDirtyAt = 0
  persistRaw(candyState.value)
}

const schedulePersist = (): void => {
  const now = Date.now()
  if (firstDirtyAt === 0) firstDirtyAt = now
  if (persistTimer != null) clearTimeout(persistTimer)
  const remaining = PERSIST_MAX_WAIT_MS - (now - firstDirtyAt)
  const delay = Math.max(0, Math.min(PERSIST_DEBOUNCE_MS, remaining))
  persistTimer = setTimeout(() => {
    persistTimer = null
    firstDirtyAt = 0
    persistRaw(candyState.value)
  }, delay)
}

if (typeof window !== 'undefined') {
  const onHide = () => flushPersist()
  window.addEventListener('pagehide', onHide)
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPersist()
  })
}

const buildInitial = (): Record<string, unknown> => {
  let blob: Record<string, unknown> = {}

  // Load the consolidated blob if a previous run already wrote it.
  try {
    const raw = localStorage.getItem(STATE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        blob = parsed as Record<string, unknown>
      }
    }
  } catch { /* corrupt → start fresh */ }

  // Generic fold: if a returning player somehow has individual `spinner_*`
  // settings entries in raw localStorage (e.g. carried over from an earlier
  // shared-platform build), fold them into the blob once and remove them. The
  // blob takes precedence if both exist.
  let migrated = false
  try {
    const stragglers: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('spinner_user_')) stragglers.push(k)
    }
    for (const k of stragglers) {
      const raw = localStorage.getItem(k)
      if (raw === null) continue
      if (!(k in blob)) blob[k] = tryParse(raw)
      try { localStorage.removeItem(k) } catch { /* harmless */ }
      migrated = true
    }
  } catch { /* harmless */ }

  if (migrated) persistRaw(blob)
  return blob
}

/** The single in-memory aggregate of all persisted game state. */
export const candyState: Ref<Record<string, unknown>> = ref(buildInitial())

/** Read a value out of the blob. `fallback` is returned when the key is
 *  absent. Type parameter is advisory — the layer does not validate shape. */
export const getState = <T = unknown>(key: string, fallback?: T): T => {
  const v = candyState.value[key]
  return (v === undefined ? fallback : v) as T
}

export const hasState = (key: string): boolean => candyState.value[key] !== undefined

export const setState = (key: string, value: unknown): void => {
  candyState.value = { ...candyState.value, [key]: value }
  schedulePersist()
}

export const removeState = (key: string): void => {
  if (candyState.value[key] === undefined) return
  const next = { ...candyState.value }
  delete next[key]
  candyState.value = next
  schedulePersist()
}

/** Re-read from localStorage. Used by the SaveManager hydrate watcher
 *  (`saveDataVersion`) so cloud-sourced updates show up in-memory. */
export const reloadCandyState = (): void => {
  candyState.value = buildInitial()
}

/** Test-only: wipe both the in-memory blob and the persisted entry. */
export const __resetCandyState = (): void => {
  candyState.value = {}
  try { localStorage.removeItem(STATE_KEY) } catch { /* harmless */ }
}

// ─── DEV save-state seeding ─────────────────────────────────────────────────
//
// Writing `candy_state` straight into localStorage from a console does NOT
// work: the in-memory blob is the source of truth, and the `pagehide` flush
// rewrites the key from it on the very next reload — silently clobbering
// whatever you just set. Seeding therefore has to go through THIS layer.
//
// Exposed for QA (jump a save to level 14 with a specific star record, reproduce
// a reported blob, etc.). Gated on `import.meta.env.DEV`, so Rollup eliminates it
// from every production and platform build — same pattern as `window.__candy`
// and `window.__audioDebug`.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__candyState = {
    get: () => ({ ...candyState.value }),
    /** Merge fields into the blob and persist immediately. */
    seed: (patch: Record<string, unknown>) => {
      candyState.value = { ...candyState.value, ...patch }
      flushPersist()
      return { ...candyState.value }
    },
    wipe: () => {
      __resetCandyState()
      flushPersist()
    }
  }
}
