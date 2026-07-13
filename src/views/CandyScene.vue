<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'

import useCandyGame, {
  phase, score, combo, misses, missesLeft, caught, peakCombo,
  currentLevel, levelProgress, topColorRef, setTranslator, setTimeScale
} from '@/use/useCandyGame'
import { configureGeometry, drawScene, type Insets } from '@/use/useCandyArt'
import { primeArtOverrides } from '@/use/useArtOverrides'
import { starsForMisses, totalQuota } from '@/use/useCandyLevels'
import useCandyProgress from '@/use/useCandyProgress'
import useCandyConfig from '@/use/useCandyConfig'
import useMissions from '@/use/useMissions'
import useAchievements from '@/use/useAchievements'
import useBattlePass from '@/use/useBattlePass'

import { useMusic } from '@/use/useSound'
import { useScreenshake } from '@/use/useScreenshake'
import { isGamePaused, acquireAppPause } from '@/use/useGamePause'
import { isAnyModalOpen } from '@/use/useModalState'
import { isMobileLandscape, isShortViewport } from '@/use/useUser'
import { spawnCoinExplosion } from '@/use/useCoinExplosion'
import { showMidgameAd, showRewardedAd } from '@/use/useAds'
import { playFirstStartInterstitial } from '@/use/useFirstStartInterstitial'
import { startGameplay, stopGameplay, triggerHappytime } from '@/use/useCrazyGames'

import TargetBar from '@/components/organisms/TargetBar.vue'
import LevelBadge from '@/components/atoms/LevelBadge.vue'
import MissMeter from '@/components/atoms/MissMeter.vue'
import LevelProgressSlider from '@/components/atoms/LevelProgressSlider.vue'
import ControlsPanel from '@/components/organisms/ControlsPanel.vue'
import LevelCompleteModal from '@/components/organisms/LevelCompleteModal.vue'
import LevelFailedModal from '@/components/organisms/LevelFailedModal.vue'
import CoinBadge from '@/components/organisms/CoinBadge.vue'
import TreasureChest from '@/components/organisms/TreasureChest.vue'
import DailyRewards from '@/components/organisms/DailyRewards.vue'
import BattlePass from '@/components/organisms/BattlePass.vue'
import AchievementsButton from '@/components/organisms/AchievementsButton.vue'
import LevelSelectButton from '@/components/organisms/LevelSelectButton.vue'
import MissionsModal from '@/components/organisms/MissionsModal.vue'
import AdRewardButton from '@/components/organisms/AdRewardButton.vue'
import OptionsModal from '@/components/organisms/OptionsModal.vue'
import FMuteButton from '@/components/atoms/FMuteButton.vue'

const { t } = useI18n()
const { resetForLevel, begin, rotate, moveLane, revive, step } = useCandyGame()
const progress = useCandyProgress()
const { addCoins } = useCandyConfig()
const { recordLevel: recordMissionLevel } = useMissions()
const { recordLevel: recordAchievementLevel } = useAchievements()
const { awardXp } = useBattlePass()
const { startBattleMusic, stopBattleMusic } = useMusic()
const { shakeStyle } = useScreenshake()

// The engine emits already-translated praise popups ("NICE", "EXCELLENT!") from
// inside the fixed-step tick, where there is no component instance to resolve
// `useI18n` against — so it borrows the scene's `t`.
setTranslator((key: string) => t(key))

// ─── Canvas + render loop ───────────────────────────────────────────────────

const canvasRef = ref<HTMLCanvasElement | null>(null)
const controlsWrapRef = ref<HTMLElement | null>(null)
let ctx: CanvasRenderingContext2D | null = null
let rafId = 0
let lastTs = 0

/** Safe-area insets, read from a probe element rather than assumed. The canvas
 *  is full-bleed (the neon borders must reach the screen edge), so the LAYOUT
 *  has to inset itself — CSS padding on the canvas would just scale the bitmap. */
const insets = ref<Insets>({ top: 0, right: 0, bottom: 0, left: 0 })
let insetProbe: HTMLDivElement | null = null

const readInsets = (): Insets => {
  if (typeof document === 'undefined') return { top: 0, right: 0, bottom: 0, left: 0 }
  if (!insetProbe) {
    insetProbe = document.createElement('div')
    Object.assign(insetProbe.style, {
      position: 'fixed', left: '0', top: '0', width: '0', height: '0',
      visibility: 'hidden', pointerEvents: 'none',
      paddingTop: 'env(safe-area-inset-top, 0px)',
      paddingRight: 'env(safe-area-inset-right, 0px)',
      paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      paddingLeft: 'env(safe-area-inset-left, 0px)'
    })
    document.body.appendChild(insetProbe)
  }
  const cs = getComputedStyle(insetProbe)
  return {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0
  }
}

const resize = (): void => {
  const canvas = canvasRef.value
  if (!canvas) return

  const rect = canvas.getBoundingClientRect()
  const cssW = Math.max(1, rect.width)
  const cssH = Math.max(1, rect.height)
  // Cap the DPR at 2. A 3× phone would otherwise render 9× the pixels for a
  // difference nobody can see, and the additive-composite passes are fill-rate
  // bound — this is the single biggest perf lever on mobile.
  const dpr = Math.min(2, window.devicePixelRatio || 1)

  canvas.width = Math.round(cssW * dpr)
  canvas.height = Math.round(cssH * dpr)

  ctx = canvas.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)

  insets.value = readInsets()
  // Level 1 parks the controls legend at the bottom of the screen. Measure it
  // and hand the height to the layout so the playfield ends ABOVE it, instead of
  // drawing the cube and the landing zone underneath a UI panel.
  const reserve = controlsWrapRef.value
    ? controlsWrapRef.value.getBoundingClientRect().height + 10
    : 0
  configureGeometry(cssW, cssH, insets.value, reserve)
}

const loop = (ts: number): void => {
  const frameMs = lastTs ? ts - lastTs : 16.7
  lastTs = ts

  step(frameMs)
  if (ctx) drawScene(ctx)

  rafId = requestAnimationFrame(loop)
}

// ─── Input ──────────────────────────────────────────────────────────────────
//
// Two axes, because there are now two things to solve for every item: the LANE
// the cube stands in, and the FACE that is up.
//
//   move left   A · ←                     move right  D · →
//   turn right  Space · ↑ · W · left-click
//   turn left   ↓ · S · right-click
//
// Everything fires on KEYDOWN / POINTERDOWN, never on release: catching is a
// timing act, and an input that only lands when you let go feels broken.
//
// Touch has no keyboard and no right button, so it gets a gesture mapping
// instead: a horizontal swipe changes lane (a quarter of the screen's width per
// lane), and a tap turns the cube right — the same thing left-click does.

const SWIPE_LANE_PX = 46
let pointerDown = false
let lastSwipeX = 0
let swipeMoved = false

/** Cap ids currently held, for the ControlsPanel's live highlight. A Set, so a
 *  chord (A held while tapping Space) lights both caps. */
const pressed = reactive(new Set<string>())

/** Light a cap that has no natural key-up (mouse buttons, taps). */
const flashCap = (id: string): void => {
  pressed.add(id)
  setTimeout(() => pressed.delete(id), 140)
}

const onPointerDown = (e: PointerEvent): void => {
  if (phase.value === 'idle') {
    void startLevel()
    return
  }
  if (phase.value !== 'playing') return

  // Right button turns the cube LEFT. It never starts a swipe — dragging with
  // the right button held is not a gesture anyone means.
  if (e.button === 2) {
    flashCap('rmb')
    rotate(-1)
    return
  }
  if (e.button !== 0) return

  pointerDown = true
  swipeMoved = false
  lastSwipeX = e.clientX
}

const onPointerMove = (e: PointerEvent): void => {
  if (!pointerDown || phase.value !== 'playing') return
  const dx = e.clientX - lastSwipeX
  if (Math.abs(dx) < SWIPE_LANE_PX) return
  // A drag is a LANE change, not a rotation — position is the coarse, physical
  // input, so it gets the coarse, physical gesture.
  moveLane(dx > 0 ? 1 : -1)
  flashCap(dx > 0 ? 'arrowright' : 'arrowleft')
  lastSwipeX = e.clientX
  swipeMoved = true
}

const onPointerUp = (): void => {
  // A press that never became a drag is a TAP → turn right, matching left-click.
  // Resolving this on release is the one place it's correct: until the pointer
  // comes up we genuinely cannot know whether it was a tap or the start of a
  // swipe, and guessing wrong would fire a rotation on every lane change.
  if (pointerDown && !swipeMoved && phase.value === 'playing') {
    flashCap('lmb')
    rotate(1)
  }
  pointerDown = false
  swipeMoved = false
}

const endPointer = (): void => {
  pointerDown = false
  swipeMoved = false
}

/** Map a keyboard event to a cap id, or null if it isn't one of ours. */
const capFor = (e: KeyboardEvent): string | null => {
  const k = e.key.toLowerCase()
  if (k === ' ' || e.code === 'Space') return 'space'
  if (k === 'a' || k === 'arrowleft' || k === 'd' || k === 'arrowright') return k
  if (k === 'w' || k === 'arrowup' || k === 's' || k === 'arrowdown') return k
  return null
}

const onKeyDown = (e: KeyboardEvent): void => {
  const cap = capFor(e)
  if (cap) pressed.add(cap)

  if (phase.value === 'idle' && (e.key === ' ' || e.key === 'Enter')) {
    e.preventDefault()
    void startLevel()
    return
  }
  if (phase.value !== 'playing') return
  // Auto-repeat would let a held key machine-gun the cube across the board.
  // Highlighting still happens above, so the cap stays lit while it's held.
  if (e.repeat) return

  const k = e.key.toLowerCase()

  // Lane movement
  if (k === 'a' || k === 'arrowleft') {
    e.preventDefault()
    moveLane(-1)
    return
  }
  if (k === 'd' || k === 'arrowright') {
    e.preventDefault()
    moveLane(1)
    return
  }

  // Turn right (clockwise)
  if (k === ' ' || e.code === 'Space' || k === 'arrowup' || k === 'w') {
    e.preventDefault()
    rotate(1)
    return
  }

  // Turn left (counter-clockwise)
  if (k === 'arrowdown' || k === 's') {
    e.preventDefault()
    rotate(-1)
  }
}

const onKeyUp = (e: KeyboardEvent): void => {
  const cap = capFor(e)
  if (cap) pressed.delete(cap)
}

/** The window can lose focus mid-press (alt-tab, an ad taking over), which eats
 *  the keyup — leaving a cap stuck lit forever. Clear on blur. */
const onWindowBlur = (): void => { pressed.clear() }

// ─── Level flow ─────────────────────────────────────────────────────────────

/** True while an ad is in flight — freezes the result-screen buttons so a
 *  double-tap can't queue two level loads. */
const busy = ref(false)
/** One rewarded continue per failed attempt: the offer can't be farmed. */
const continueUsed = ref(false)

const earnedStars = ref(0)
const earnedCoins = ref(0)

const coinBadgeRef = ref<InstanceType<typeof CoinBadge> | null>(null)
const coinBadgeEl = computed<HTMLElement | null>(() => coinBadgeRef.value?.rootEl ?? null)

/** Fly a coin burst from `sourceEl` to the wallet badge. Shared by every meta
 *  payout (chest, daily, battle pass, achievements, missions, rewarded button). */
const onCoinsAwarded = (sourceEl: HTMLElement): void => {
  const target = coinBadgeEl.value
  if (!target) return
  spawnCoinExplosion({ sourceEl, targetEl: target })
}

const loadLevel = (id: number): void => {
  resetForLevel(id)
  // Rubber-band assist: each consecutive loss on this level slows the gameplay
  // clock a step (to a 60% floor), and clearing it wipes the counter. Applied
  // here so it covers every route into a level — first try, Retry, Next, level
  // select, and a reload mid-losing-streak.
  setTimeScale(progress.assistTimeScale(id))
  // The layout depends on the level, so recompute before the next frame draws
  // the new board.
  nextTick(resize)
}

/** Kick the currently-loaded level into play. Every route into gameplay ends
 *  here (first tap, Retry, Next, level select), so the bookkeeping — counting
 *  the attempt, arming the rewarded continue, starting music, opening the
 *  CrazyGames gameplay bracket — can only ever be done one way. */
const launch = (): void => {
  progress.recordGamePlayed()
  continueUsed.value = false
  startBattleMusic()
  begin()
  startGameplay()
}

const startLevel = async (): Promise<void> => {
  if (phase.value !== 'idle' || busy.value) return
  busy.value = true
  try {
    // GameMonetize / GameDistribution moderation requires an ad on the first
    // Play click of the session. `showMidgameAd` holds the audio + pause gate
    // for the ad's whole lifetime, so awaiting it here guarantees the level's
    // music starts AFTER the ad, never underneath it.
    await playFirstStartInterstitial()
  } finally {
    busy.value = false
  }
  launch()
}

const handleNext = async (): Promise<void> => {
  if (busy.value) return
  busy.value = true
  try {
    // GDD 4.2: the interstitial plays at the natural friction break AFTER the
    // Level Complete screen and BEFORE the next level loads — i.e. on this tap,
    // never unprompted behind the result screen.
    await showMidgameAd()
  } finally {
    busy.value = false
  }

  loadLevel(currentLevel.value.id + 1)
  launch()
}

const handleRetry = (): void => {
  if (busy.value) return
  loadLevel(currentLevel.value.id)
  launch()
}

/**
 * Replay a level chosen from the grid.
 *
 * It goes through the SAME first-play interstitial gate as a normal start —
 * picking a level from a menu is still the session's first Play click as far as
 * GameMonetize / GameDistribution moderation is concerned, and routing around it
 * would let a player skip the required impression just by opening the grid.
 *
 * It deliberately does NOT touch the campaign frontier: `recordClear` only
 * advances `level` when you clear the level you are actually ON, so going back
 * to 3-star an early level can never drag your progress backwards.
 */
const handleSelectLevel = async (id: number): Promise<void> => {
  if (busy.value) return
  loadLevel(id)
  await nextTick()
  busy.value = true
  try {
    await playFirstStartInterstitial()
  } finally {
    busy.value = false
  }
  launch()
}

/** Back to the level's start screen — which IS the hub: the GDD has no main
 *  menu, so the idle overlay is where the meta lives (chest, daily, battle
 *  pass, achievements, missions). */
const handleHome = (): void => {
  if (busy.value) return
  stopBattleMusic()
  loadLevel(progress.level.value)
}

const handleContinue = async (): Promise<void> => {
  if (busy.value || continueUsed.value) return
  busy.value = true
  let granted = false
  try {
    granted = await showRewardedAd()
  } finally {
    busy.value = false
  }
  if (!granted) return

  continueUsed.value = true
  revive()
  startBattleMusic()
  startGameplay()
}

// ─── Result handling ────────────────────────────────────────────────────────

const isPerfect = computed(() => misses.value === 0)

watch(phase, (p, prev) => {
  if (p === prev) return

  if (p === 'cleared') {
    stopGameplay()
    stopBattleMusic()

    const level = currentLevel.value
    const stars = progress.recordClear(level.id, misses.value)
    earnedStars.value = stars

    // Payout: the catches themselves, plus a star bonus, plus a flawless bonus.
    // Star-weighted so replaying an old level for a missing star is still worth
    // coins, but clearing NEW ground pays better (the quota is bigger).
    const base = Math.floor(score.value / 20)
    const starBonus = stars * 15
    const perfectBonus = misses.value === 0 ? 40 : 0
    const coins = base + starBonus + perfectBonus
    earnedCoins.value = coins
    addCoins(coins)

    progress.recordScore(score.value)
    progress.recordCombo(peakCombo.value)

    const summary = {
      catches: totalQuota(level),
      coins,
      perfect: misses.value === 0,
      cleared: true,
      bestCombo: peakCombo.value,
      level: level.id
    }
    recordMissionLevel(summary)
    recordAchievementLevel(summary)
    // XP scales with the star result so a flawless clear is meaningfully better.
    awardXp(20 + stars * 10)

    // CrazyGames: a level clear is a genuine happy moment.
    triggerHappytime()
    return
  }

  if (p === 'failed') {
    stopGameplay()
    stopBattleMusic()

    const level = currentLevel.value
    // A failed attempt still feeds the lifetime counters — the catches happened.
    let catches = 0
    for (const c of Object.keys(level.quotas) as Array<keyof typeof caught>) {
      catches += caught[c] ?? 0
    }
    const summary = {
      catches,
      coins: 0,
      perfect: false,
      cleared: false,
      bestCombo: peakCombo.value,
      level: level.id
    }
    recordMissionLevel(summary)
    recordAchievementLevel(summary)
    progress.recordCombo(peakCombo.value)
    // Bank the loss so the NEXT attempt at this level runs slower. Persisted, so
    // it survives the player closing the tab in frustration and coming back —
    // which is exactly the player this is for.
    progress.recordFail(level.id)
    return
  }

  if (p === 'playing') {
    startGameplay()
  }
})

// ─── Pause / modals ─────────────────────────────────────────────────────────

const isOptionsOpen = ref(false)

// Any open modal (Options, Achievements, Missions, Battle Pass, Daily) freezes
// the simulation and closes the CrazyGames gameplay bracket. `isAnyModalOpen`
// is refcounted, so stacked modals compose and the game only resumes when the
// last one closes.
let modalPauseRelease: (() => void) | null = null
watch(isAnyModalOpen, (open) => {
  if (open) {
    if (!modalPauseRelease) modalPauseRelease = acquireAppPause()
    stopGameplay()
  } else {
    modalPauseRelease?.()
    modalPauseRelease = null
    if (phase.value === 'playing') startGameplay()
  }
})

const openOptions = (): void => { isOptionsOpen.value = true }

// ─── Lifecycle ──────────────────────────────────────────────────────────────

// The viewport metrics lag an orientation flip by a frame or two on mobile
// Safari, so re-derive the layout after the rotation settles rather than on the
// event itself (which would measure the OLD dimensions).
const onOrientationChange = (): void => { setTimeout(resize, 250) }

onMounted(() => {
  loadLevel(progress.level.value)
  resize()

  window.addEventListener('resize', resize)
  window.addEventListener('orientationchange', onOrientationChange)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onWindowBlur)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', endPointer)

  rafId = requestAnimationFrame(loop)

  // Art overrides are probed AFTER the first frame is scheduled: the game is
  // fully playable on its procedural art, and any sprite the player dropped
  // into `public/images` simply appears once it decodes.
  primeArtOverrides()
})

onUnmounted(() => {
  cancelAnimationFrame(rafId)
  window.removeEventListener('resize', resize)
  window.removeEventListener('orientationchange', onOrientationChange)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('blur', onWindowBlur)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', endPointer)
  modalPauseRelease?.()
  modalPauseRelease = null
  stopBattleMusic()
  stopGameplay()
  insetProbe?.remove()
  insetProbe = null
})

/** The control legend is a LEVEL 1 affordance only — once the player has cleared
 *  it, a permanent legend is just clutter over the playfield. */
const showControls = computed(() =>
  currentLevel.value.id === 1 && phase.value !== 'cleared' && phase.value !== 'failed'
)

// The legend's presence changes how much vertical room the playfield gets, so
// the layout has to be re-derived whenever it appears or disappears (and on any
// level change).
watch([() => currentLevel.value.id, showControls], () => nextTick(resize))
</script>

<template lang="pug">
  div.candy-scene.relative.w-screen.overflow-hidden(class="h-screen h-dvh bg-[#04060f]")
    canvas(
      ref="canvasRef"
      class="block touch-none absolute inset-0 w-full h-full"
      :style="shakeStyle"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @contextmenu.prevent
    )

    //- ── HUD overlay ──
    //- Pointer-events are off by default so every tap falls through to the
    //- canvas (the whole screen is the rotate control); each interactive island
    //- re-enables them locally.
    div.absolute.inset-0.pointer-events-none.z-10
      //- Top row: wallet (left) · level + pause (right)
      div.flex.justify-between.items-start.w-full(
        :style="{\
          paddingTop: 'calc(0.5rem + env(safe-area-inset-top, 0px))',\
          paddingLeft: 'calc(0.5rem + env(safe-area-inset-left, 0px))',\
          paddingRight: 'calc(0.5rem + env(safe-area-inset-right, 0px))'\
        }"
      )
        //- The chest flies its own coin VFX straight at the wallet element, so
        //- it takes the target rather than emitting back up to the scene.
        //-
        //- It is hidden DURING a level: the GDD's gameplay HUD is the target
        //- queue, the pause button, the guide lights and the slider — nothing
        //- else. It also sits exactly where the leftmost spawn node lands, so
        //- leaving it up would park a UI panel under the falling candy.
        div.flex.flex-col.items-start.gap-3.pointer-events-auto
          CoinBadge(ref="coinBadgeRef")
          TreasureChest(v-show="phase !== 'playing'" :target-el="coinBadgeEl")

        div.flex.items-center(class="gap-1.5 sm:gap-2")
          LevelBadge(:level="currentLevel.id")
          FMuteButton
          button.pause-btn.pointer-events-auto.cursor-pointer.rounded-lg.flex.items-center.justify-center(
            class="w-8 h-8 sm:w-10 sm:h-10"
            :aria-label="t('hud.pause')"
            @click="openOptions"
          )
            svg(viewBox="0 0 24 24" class="w-1/2 h-1/2")
              rect(x="5" y="4" width="4.5" height="16" rx="1.2" fill="#eaf6ff")
              rect(x="14.5" y="4" width="4.5" height="16" rx="1.2" fill="#eaf6ff")

      //- Target queue — the level's colour quotas (GDD 3.2).
      div.absolute.left-0.right-0.flex.flex-col.items-center.gap-2(
        class="px-2"
        :style="{ top: `calc(${isMobileLandscape ? '2.9rem' : '3.6rem'} + env(safe-area-inset-top, 0px))` }"
      )
        TargetBar(
          :level="currentLevel"
          :caught="caught"
          :top-color="topColorRef"
        )
        MissMeter(
          v-show="phase === 'playing'"
          :max="currentLevel.maxMisses"
          :left="missesLeft"
        )

      //- Live score + combo, centred under the target bar.
      div.absolute.left-0.right-0.flex.flex-col.items-center.pointer-events-none(
        v-show="phase === 'playing'"
        :style="{ top: `calc(${isMobileLandscape ? '5.6rem' : '6.6rem'} + env(safe-area-inset-top, 0px))` }"
      )
        div.font-black.game-text.tabular-nums.text-white(
          class="text-lg sm:text-2xl"
          style="text-shadow: 0 0 0.5rem rgba(60,201,255,0.9), 0 0.15rem 0 rgba(0,0,0,0.6)"
        ) {{ score.toLocaleString() }}
        div.font-black.game-text.italic(
          v-show="combo > 2"
          class="text-sm sm:text-xl"
          :style="{\
            color: combo >= 10 ? '#ffd23c' : (combo >= 6 ? '#ff9a3c' : '#ffffff'),\
            textShadow: '0 0 0.6rem currentColor, 0 0.15rem 0 rgba(0,0,0,0.6)'\
          }"
        ) ×{{ combo }}

      //- Control legend — LEVEL 1 ONLY. Each cap lights green while its key is
      //- actually held, so the panel doubles as live input feedback.
      div.absolute.left-0.right-0.flex.justify-center.px-3(
        v-if="showControls"
        ref="controlsWrapRef"
        :style="{ bottom: 'calc(1.6rem + env(safe-area-inset-bottom, 0px))' }"
      )
        ControlsPanel(:pressed="pressed")

      //- Bottom slider — stage progression length (GDD 3.2).
      div.absolute.left-0.right-0.bottom-0(
        :style="{\
          paddingBottom: 'calc(0.6rem + env(safe-area-inset-bottom, 0px))',\
          paddingLeft: 'calc(1rem + env(safe-area-inset-left, 0px))',\
          paddingRight: 'calc(1rem + env(safe-area-inset-right, 0px))'\
        }"
      )
        LevelProgressSlider(:progress="levelProgress")

    //- ── Idle overlay: tap to start + the meta hub ──
    div.absolute.inset-0.z-20.flex.flex-col.items-center.justify-center(
      v-if="phase === 'idle'"
      class="px-4 pointer-events-none"
    )
      div.absolute.inset-0(class="bg-[#04060f]/55")

      div.relative.flex.flex-col.items-center(:class="isShortViewport ? 'gap-2' : 'gap-3 sm:gap-5'")
        div.font-black.uppercase.game-text.tracking-widest(
          class="text-[#3cc9ff]"
          :class="isShortViewport ? 'text-xs' : 'text-sm sm:text-lg'"
          style="text-shadow: 0 0 0.6rem rgba(60,201,255,0.9)"
        ) {{ t('hud.level') }} {{ currentLevel.id }}

        h1.start-title.font-black.uppercase.game-text.text-center.leading-none(
          :class="isShortViewport ? 'text-2xl' : 'text-4xl sm:text-6xl'"
        ) {{ t('hud.tapToStart') }}

        //- The control primer only helps a brand-new player — retire it once
        //- they've cleared a couple of levels.
        div.text-center.game-text.text-white.opacity-70(
          v-if="progress.maxLevel.value <= 3"
          :class="isShortViewport ? 'text-[0.65rem]' : 'text-xs sm:text-base'"
        ) {{ t('hud.hint') }}

        //- Meta hub. Lives on the idle screen only, so gameplay stays clean —
        //- during a level the HUD is just the target queue, misses and slider.
        div.flex.items-center.justify-center.flex-wrap.pointer-events-auto(
          :class="isShortViewport ? 'gap-2 mt-1' : 'gap-2 sm:gap-3 mt-2'"
        )
          LevelSelectButton(@select="handleSelectLevel")
          DailyRewards(@coins-awarded="onCoinsAwarded")
          BattlePass(@coins-awarded="onCoinsAwarded")
          AchievementsButton(@coins-awarded="onCoinsAwarded")
          MissionsModal(@coins-awarded="onCoinsAwarded")
          AdRewardButton(@coins-awarded="onCoinsAwarded")

    //- ── Result screens ──
    LevelCompleteModal(
      v-if="phase === 'cleared'"
      :level="currentLevel.id"
      :stars="earnedStars"
      :score="score"
      :coins="earnedCoins"
      :is-perfect="isPerfect"
      :busy="busy"
      @next="handleNext"
      @home="handleHome"
    )

    LevelFailedModal(
      v-if="phase === 'failed'"
      :level="currentLevel.id"
      :progress="levelProgress"
      :busy="busy"
      :can-continue="!continueUsed"
      @continue="handleContinue"
      @retry="handleRetry"
      @home="handleHome"
    )

    OptionsModal(:is-open="isOptionsOpen" @close="isOptionsOpen = false")
</template>

<style scoped lang="sass">
.pause-btn
  border: 2px solid rgba(60, 201, 255, 0.6)
  background: linear-gradient(180deg, rgba(10, 20, 48, 0.9), rgba(6, 12, 30, 0.9))
  box-shadow: 0 0 0.4rem rgba(60, 201, 255, 0.5)
  transition: transform 120ms ease-out

  &:active
    transform: scale(0.92)

.start-title
  color: #ffffff
  text-shadow: 0 0 0.7rem #ff3df0, 0 0 1.8rem rgba(255, 61, 240, 0.9), 0 0.25rem 0 rgba(0, 0, 0, 0.55)
  animation: start-breathe 1.9s ease-in-out infinite

@keyframes start-breathe
  0%, 100%
    transform: scale(1)
    opacity: 0.92
  50%
    transform: scale(1.045)
    opacity: 1

@media (prefers-reduced-motion: reduce)
  .start-title
    animation: none
</style>
