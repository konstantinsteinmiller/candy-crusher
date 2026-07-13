import { onMounted, onUnmounted, ref, nextTick } from 'vue'
import useCandyConfig from '@/use/useCandyConfig'
import { resetForLevel, begin, setTimeScale } from '@/use/useCandyGame'
import { assistTimeScale } from '@/use/useCandyProgress'
import { setState } from '@/use/useCandyState'
import { toggleDebug } from '@/use/useMatch'
import { LEVEL_KEY, MAX_LEVEL_KEY } from '@/keys'

// `cheat` stays a top-level localStorage flag — it's an explicit dev toggle
// that gates the whole keyboard-shortcut module, so we don't want it living
// inside the gameplay save blob (where a cloud restore could re-enable
// cheats on a clean device).
const storedCheat = localStorage.getItem('cheat') || 'false'
const isCheat = ref<boolean>(JSON.parse(storedCheat))

// ─── Always-on key-sequence cheat: type "cmarc" to flip debug mode. ──────
//
// Sits OUTSIDE the `useCheats` factory so it works even when the regular
// cheat module is gated off — flipping `isDebug` is itself the entry point
// to dev tooling (editor button, perf meter, etc.).
//
// Exported + idempotent so a boot-time caller (App.vue setup) can guarantee
// it installs at app start. The old module-level `installDebugUnlock()` call
// only ran when this file's side-effects were retained — but App.vue's bare
// `import useCheats` is tree-shaken in production (the default export is never
// called there), and the only other importer is the LAZY game scene, so on a
// built bundle the sequence listener wasn't attached until the player was
// already in-game (and never at all if they typed it on the menu). Calling
// the exported initialiser from executed setup code can't be tree-shaken.
let debugUnlockInstalled = false
export const installDebugUnlock = (): void => {
  if (typeof window === 'undefined' || debugUnlockInstalled) return
  debugUnlockInstalled = true
  const target = 'cmarc'
  let buf = ''
  const isTypingTarget = (el: EventTarget | null): boolean => {
    if (!(el instanceof HTMLElement)) return false
    const tag = el.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
    return el.isContentEditable
  }
  window.addEventListener('keydown', (e) => {
    if (isTypingTarget(e.target)) { buf = ''; return }
    const k = e.key.toLowerCase()
    // Non-character keys (Shift, Tab, arrow keys) don't reset the buffer
    // outright — they just don't extend it — so the cheat survives a stray
    // modifier press. Anything else of length 1 gets appended.
    if (k.length !== 1) return
    buf = (buf + k).slice(-target.length)
    if (buf === target) {
      buf = ''
      toggleDebug()
    }
  })
}
// Best-effort module-level install for dev (vite serve keeps side-effects);
// App.vue also calls installDebugUnlock() in setup so production builds — where
// this bare side-effect can be tree-shaken — still attach the listener at boot.
installDebugUnlock()

const useCheats = () => {
  if (!isCheat.value) return {}

  const { addCoins } = useCandyConfig()

  // Jump straight to a level. The id is written into the save blob AND unlocked
  // (`MAX_LEVEL_KEY`) — otherwise `useCandyProgress.setLevel` would clamp the
  // jump back down to whatever the player had legitimately reached.
  //
  // `useCandyProgress` refreshes its refs from a blob watcher, which flushes on
  // the next tick — hence the `nextTick` before `resetForLevel`, which reads the
  // level definition. Without it the cheat would only take effect on the level
  // AFTER the one you asked for.
  const setLevel = (levelId: number) => {
    if (levelId < 1) {
      console.warn(`[CHEAT] Invalid level ${levelId}. Must be >= 1.`)
      return
    }
    setState(LEVEL_KEY, levelId)
    setState(MAX_LEVEL_KEY, levelId)
    void nextTick(() => {
      resetForLevel(levelId)
      // Re-derive the rubber-band assist for the level we jumped INTO. Without
      // this, a cheat jump keeps whatever time scale the previous level was
      // running at — so hopping out of a level you had failed three times would
      // silently drag its 60% slow-motion along with you.
      setTimeScale(assistTimeScale(levelId))
      begin()
      console.warn(`[CHEAT] Level set to ${levelId} (applied now).`)
    })
  }

  const cheatsMap: Record<string, () => void> = {
    'ctrl+shift+1': () => setLevel(1),
    'ctrl+shift+2': () => setLevel(2),
    'ctrl+shift+3': () => setLevel(3),
    'ctrl+shift+4': () => setLevel(4),
    'ctrl+shift+5': () => setLevel(5),
    'ctrl+shift+6': () => setLevel(6),
    'ctrl+shift+7': () => setLevel(7),
    'ctrl+shift+8': () => setLevel(8),
    'ctrl+shift+9': () => setLevel(9),
    'ctrl+shift+alt+0': () => setLevel(10),
    // L11 is the GDD's set piece (four colours, heavy lane-crossing candy) —
    // the single most useful level to be able to drop straight into.
    'ctrl+shift+alt+1': () => setLevel(11),
    'ctrl+shift+alt+2': () => setLevel(12),
    'ctrl+shift+alt+3': () => setLevel(17),
    'ctrl+shift+alt+4': () => setLevel(19),
    // First PROCEDURAL level — verifies the generator takes over cleanly past
    // the handcrafted campaign.
    'ctrl+shift+alt+5': () => setLevel(25),
    'ctrl+shift+alt+k': () => addCoins(3000)
  }

  const heldKeys = new Set<string>()
  const MODIFIER_KEYS = new Set(['control', 'shift', 'alt', 'meta'])

  const normalizeKey = (e: KeyboardEvent): string | null => {
    const codeMatch = e.code.match(/^Digit(\d)$/)
    if (codeMatch) return codeMatch[1]!
    const k = e.key.toLowerCase()
    return MODIFIER_KEYS.has(k) ? null : k
  }

  const buildShortcut = (e: KeyboardEvent): string => {
    const parts: string[] = []
    if (e.ctrlKey || e.metaKey) parts.push('ctrl')
    if (e.shiftKey) parts.push('shift')
    if (e.altKey) parts.push('alt')
    const sorted = [...heldKeys].sort()
    parts.push(...sorted)
    return parts.join('+')
  }

  const handleKeyDown = (e: KeyboardEvent) => {
    const key = normalizeKey(e)
    if (key) heldKeys.add(key)
    const shortcut = buildShortcut(e)
    if (cheatsMap[shortcut]) {
      e.preventDefault()
      cheatsMap[shortcut]!()
    }
  }

  const handleKeyUp = (e: KeyboardEvent) => {
    const key = normalizeKey(e)
    if (key) heldKeys.delete(key)
  }

  const handleBlur = () => {
    heldKeys.clear()
  }

  onMounted(() => {
    window.addEventListener('keydown', handleKeyDown, { passive: false })
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
  })

  onUnmounted(() => {
    window.removeEventListener('keydown', handleKeyDown)
    window.removeEventListener('keyup', handleKeyUp)
    window.removeEventListener('blur', handleBlur)
  })

  return { isCheat }
}

export default useCheats
