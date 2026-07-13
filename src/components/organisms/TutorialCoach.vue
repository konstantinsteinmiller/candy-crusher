<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { mobileCheck } from '@/utils/function'
import { COLOR_HEX, type CandyColor } from '@/use/useCandyLevels'
import { itemSpriteUrl } from '@/use/useCandyArt'
import { isShortViewport } from '@/use/useUser'
import type { CandyTheme } from '@/use/useCandyLevels'

// The first-play tutorial.
//
// A brand-new player has to grasp TWO things in the first ten seconds — get into
// the candy's lane, and turn its colour up — or they churn. A line of static text
// does not teach that; being unable to proceed until you've done it does.
//
// The engine literally freezes the candy in mid-air (`game.tutorialHold`) while
// this is up, so there is no time pressure and no way to fail. Each step ticks
// green the moment the player satisfies it, which is what turns "instructions"
// into "feedback".

const props = defineProps<{
  color: CandyColor
  theme: CandyTheme
  /** The player is standing in the candy's lane. */
  laneOk: boolean
  /** The candy's colour is facing up. */
  colorOk: boolean
  /** Which way they need to move: -1 left, 1 right, 0 already there. */
  laneDir: number
}>()

const { t } = useI18n()
const isTouch = mobileCheck()

const hex = computed(() => COLOR_HEX[props.color])
const candySrc = computed(() => itemSpriteUrl(props.theme, props.color))

const moveKeys = computed(() =>
  isTouch
    ? [t('controls.swipe')]
    : props.laneDir < 0 ? ['A', '←'] : ['D', '→']
)
const turnKeys = computed(() =>
  isTouch ? [t('controls.tap')] : [t('controls.space'), 'W']
)
</script>

<template lang="pug">
  div.coach.rounded-2xl.pointer-events-none(
    :class="isShortViewport ? 'px-3 py-2' : 'px-4 py-3'"
  )
    div.flex.items-center.justify-center(class="gap-2 mb-1.5")
      img.candy(
        :src="candySrc"
        alt=""
        draggable="false"
        class="w-6 h-6 sm:w-8 sm:h-8"
        :style="{ filter: `drop-shadow(0 0 0.35rem ${hex.glow})` }"
      )
      span.font-black.game-text.uppercase.tracking-wide(
        :class="isShortViewport ? 'text-xs' : 'text-sm sm:text-base'"
        :style="{ color: hex.edge, textShadow: `0 0 0.5rem ${hex.glow}` }"
      ) {{ t('tutorial.catchThis') }}

    div.flex.flex-col(class="gap-1.5")
      //- Step 1 — get into its lane.
      div.step.flex.items-center.justify-between(:class="{ 'is-done': laneOk }" class="gap-3")
        div.flex.items-center(class="gap-1.5")
          span.tick.font-black.game-text(class="text-xs w-4") {{ laneOk ? '✓' : '1' }}
          span.game-text(:class="isShortViewport ? 'text-[0.65rem]' : 'text-xs sm:text-sm'") {{ t('tutorial.stepLane') }}
        div.flex.items-center(class="gap-1")
          span.keycap.game-text.rounded(
            v-for="k in moveKeys"
            :key="k"
            class="text-[0.6rem] px-1.5 py-0.5"
          ) {{ k }}

      //- Step 2 — turn its colour up.
      div.step.flex.items-center.justify-between(:class="{ 'is-done': colorOk }" class="gap-3")
        div.flex.items-center(class="gap-1.5")
          span.tick.font-black.game-text(class="text-xs w-4") {{ colorOk ? '✓' : '2' }}
          span.game-text(:class="isShortViewport ? 'text-[0.65rem]' : 'text-xs sm:text-sm'") {{ t('tutorial.stepColor') }}
        div.flex.items-center(class="gap-1")
          span.keycap.game-text.rounded(
            v-for="k in turnKeys"
            :key="k"
            class="text-[0.6rem] px-1.5 py-0.5"
          ) {{ k }}
</template>

<style scoped lang="sass">
.coach
  background: linear-gradient(180deg, rgba(12, 22, 48, 0.95), rgba(6, 12, 28, 0.95))
  border: 2px solid rgba(60, 201, 255, 0.5)
  box-shadow: 0 0 1rem rgba(60, 201, 255, 0.35)
  backdrop-filter: blur(3px)
  color: #eaf6ff

.candy
  object-fit: contain
  user-select: none
  -webkit-user-drag: none

.step
  transition: opacity 200ms ease-out

  .tick
    color: #8a94a6

.step.is-done
  opacity: 0.5

  .tick
    color: #3cff8f
    text-shadow: 0 0 0.4rem #00ff9d

  .keycap
    opacity: 0.5

.keycap
  min-width: 1.4rem
  text-align: center
  font-weight: 900
  color: #cfe6ff
  border: 1px solid rgba(140, 190, 230, 0.45)
  background: linear-gradient(180deg, rgba(40, 60, 100, 0.7), rgba(18, 28, 52, 0.7))
</style>
