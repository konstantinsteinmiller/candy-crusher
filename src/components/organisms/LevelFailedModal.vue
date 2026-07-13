<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import IconMovie from '@/components/icons/IconMovie.vue'
import { isShortViewport } from '@/use/useUser'
import { isRewardedReady } from '@/use/useAds'

// Level Failed. The GDD defines no lose state; one exists so a level has stakes
// (see `MissMeter`), and it is the natural home for the rewarded-continue
// placement — the player is maximally motivated to watch exactly here.
//
// The Continue button is gated on `isRewardedReady`, which ORs the provider's
// own readiness flag with the 10-minute rewarded throttle. When no ad can be
// filled the button is not rendered at all, so a player can never tap a reward
// that silently does nothing ("requested too soon" is the #1 rewarded rejection).

const props = defineProps<{
  level: number
  isDaily?: boolean
  isEndless?: boolean
  /** Endless run score / survival clock / whether it beat the record. */
  endlessScore?: number
  endlessTime?: string
  endlessIsRecord?: boolean
  /** Fraction of the level's quota that was already caught — shown to make the
   *  continue offer concrete ("you were 80% there"). */
  progress: number
  /** True while an ad is in flight. */
  busy: boolean
  /** False once the player has already used their continue this attempt, so the
   *  offer can't be farmed indefinitely on one level. */
  canContinue: boolean
}>()

const emit = defineEmits<{
  (e: 'continue'): void
  (e: 'retry'): void
  (e: 'home'): void
}>()

const { t } = useI18n()
</script>

<template lang="pug">
  div.level-failed.absolute.inset-0.z-30.flex.items-center.justify-center(
    class="px-4"
    :style="{\
      paddingTop: 'env(safe-area-inset-top, 0px)',\
      paddingBottom: 'env(safe-area-inset-bottom, 0px)'\
    }"
  )
    div.absolute.inset-0.backdrop-blur-sm(class="bg-[#12030a]/80")

    div.panel.relative.flex.flex-col.items-center.w-full.rounded-2xl(
      :class="isShortViewport ? 'gap-2 py-4 px-5 max-w-md' : 'gap-3 sm:gap-5 py-6 px-6 sm:py-8 sm:px-10 max-w-lg'"
    )
      h1.banner.font-black.uppercase.game-text.text-center.leading-none(
        :class="isShortViewport ? 'text-2xl' : 'text-3xl sm:text-5xl'"
      )
        template(v-if="isEndless") {{ t('endless.runOver') }}
        template(v-else) {{ t('result.failed') }}

      div.text-center.font-black.uppercase.game-text.tracking-widest.opacity-70(
        class="text-white"
        :class="isShortViewport ? 'text-xs' : 'text-sm sm:text-base'"
      ) {{ t('result.outOfMisses') }}

      //- Endless has no quota, so the "how close were you" rail below would be a
      //- meaningless zero. It gets the two numbers it IS scored on instead.
      div.flex.items-center.justify-center.w-full(
        v-if="isEndless"
        :class="isShortViewport ? 'gap-4' : 'gap-6 sm:gap-10'"
      )
        div.flex.flex-col.items-center
          span.opacity-60.uppercase.game-text(class="text-[0.6rem] sm:text-xs tracking-widest") {{ t('result.score') }}
          span.font-black.game-text.tabular-nums.text-white(
            :class="isShortViewport ? 'text-lg' : 'text-xl sm:text-3xl'"
          ) {{ (endlessScore ?? 0).toLocaleString() }}
        div.flex.flex-col.items-center
          span.opacity-60.uppercase.game-text(class="text-[0.6rem] sm:text-xs tracking-widest") {{ t('endless.survived') }}
          span.font-black.game-text.tabular-nums(
            class="text-[#5affc8]"
            :class="isShortViewport ? 'text-lg' : 'text-xl sm:text-3xl'"
          ) {{ endlessTime }}

      div.record-tag.font-black.uppercase.game-text.tracking-widest(
        v-if="isEndless && endlessIsRecord"
        class="text-[#ffd23c] text-xs sm:text-sm"
      ) {{ t('endless.newRecord') }}

      //- The Daily is one attempt a day. Saying so here is what stops the player
      //- hunting for a Retry button that deliberately isn't there.
      div.text-center.font-black.uppercase.game-text.tracking-widest(
        v-if="isDaily"
        class="text-[#ff6be0]"
        :class="isShortViewport ? 'text-[0.6rem]' : 'text-xs sm:text-sm'"
      ) {{ t('daily.oneShot') }}

      //- How close they were. This is the whole pitch for the rewarded watch.
      div.w-full(v-if="!isEndless" :class="isShortViewport ? 'px-2' : 'px-4 sm:px-8'")
        div.flex.justify-between.items-baseline.mb-1
          span.uppercase.game-text.opacity-60.text-white(class="text-[0.6rem] sm:text-xs tracking-widest")
            template(v-if="isDaily") {{ t('daily.title') }}
            template(v-else) {{ t('hud.level') }} {{ level }}
          span.font-black.game-text.tabular-nums(class="text-[#ffd23c] text-sm sm:text-lg") {{ Math.round(progress * 100) }}%
        div.rail.relative.w-full.rounded-full.overflow-hidden(class="h-2")
          div.rail-fill.absolute.inset-y-0.left-0.rounded-full(:style="{ width: `${Math.round(progress * 100)}%` }")

      //- Rewarded continue — keeps every catch already banked.
      button.continue-btn.cursor-pointer.flex.items-center.justify-center.rounded-xl.font-black.uppercase.game-text.w-full(
        v-if="canContinue && isRewardedReady"
        :class="isShortViewport ? 'gap-2 py-2 px-4 text-sm max-w-xs' : 'gap-2 sm:gap-3 py-3 px-6 text-base sm:text-xl max-w-sm'"
        :disabled="busy"
        @click="emit('continue')"
      )
        IconMovie(class="w-5 h-5 sm:w-7 sm:h-7 shrink-0")
        span {{ t('result.continueAd') }}

      div.flex.items-center.justify-center(
        :class="isShortViewport ? 'gap-6 mt-1' : 'gap-8 sm:gap-12 mt-1'"
      )
        button.circle-btn.is-home.cursor-pointer(
          :class="isShortViewport ? 'w-12 h-12' : 'w-14 h-14 sm:w-16 sm:h-16'"
          :aria-label="t('result.home')"
          @click="emit('home')"
        )
          svg(viewBox="0 0 24 24" fill="none" class="w-1/2 h-1/2")
            path(
              d="M3 11.2L12 4l9 7.2V20a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"
              fill="#ffffff"
            )

        //- No Retry on the Daily: one attempt a day is what gives it stakes.
        //- Endless keeps it — "again" is the entire loop of a score-chasing mode.
        button.circle-btn.is-retry.cursor-pointer(
          v-if="!isDaily"
          :class="isShortViewport ? 'w-14 h-14' : 'w-16 h-16 sm:w-20 sm:h-20'"
          :disabled="busy"
          :aria-label="t('result.retry')"
          @click="emit('retry')"
        )
          svg(viewBox="0 0 24 24" fill="none" class="w-1/2 h-1/2")
            path(
              d="M12 5V2L7 6l5 4V7a5 5 0 11-5 5H5a7 7 0 107-7z"
              fill="#ffffff"
            )
</template>

<style scoped lang="sass">
.panel
  background: linear-gradient(180deg, rgba(42, 10, 26, 0.96), rgba(14, 4, 12, 0.96))
  border: 2px solid rgba(255, 45, 85, 0.6)
  box-shadow: 0 0 1.2rem rgba(255, 45, 85, 0.45), inset 0 0 2rem rgba(255, 45, 85, 0.12)

.banner
  color: #ffffff
  text-shadow: 0 0 0.6rem #ff2d55, 0 0 1.6rem rgba(255, 45, 85, 0.9), 0 0.25rem 0 rgba(0, 0, 0, 0.5)

.record-tag
  text-shadow: 0 0 0.6rem rgba(255, 196, 0, 0.9)

.rail
  background: rgba(0, 0, 0, 0.5)
  border: 1px solid rgba(255, 255, 255, 0.15)

.rail-fill
  background: linear-gradient(90deg, #ff9a3c, #ffd23c)
  box-shadow: 0 0 0.5rem rgba(255, 196, 0, 0.8)

.continue-btn
  color: #04120a
  background: linear-gradient(180deg, #6bff9f, #14b855)
  border: 2px solid rgba(255, 255, 255, 0.8)
  box-shadow: 0 0 0.7rem rgba(60, 255, 143, 0.9), 0 0 1.8rem rgba(60, 255, 143, 0.5)
  transition: transform 130ms ease-out
  animation: continue-pulse 1.7s ease-in-out infinite

  &:active
    transform: scale(0.96)

  &:disabled
    filter: saturate(0.35) brightness(0.7)
    cursor: not-allowed
    animation: none

.circle-btn
  display: flex
  align-items: center
  justify-content: center
  border-radius: 9999px
  border: 3px solid rgba(255, 255, 255, 0.85)
  transition: transform 130ms ease-out

  &:active
    transform: scale(0.92)

  &:disabled
    filter: saturate(0.35) brightness(0.7)
    cursor: not-allowed

  &.is-home
    background: radial-gradient(circle at 35% 30%, #ff6b81, #d61f3d)
    box-shadow: 0 0 0.7rem rgba(255, 45, 85, 0.9), 0 0 1.8rem rgba(255, 45, 85, 0.55)

  &.is-retry
    background: radial-gradient(circle at 35% 30%, #6bd5ff, #1478c8)
    box-shadow: 0 0 0.7rem rgba(60, 201, 255, 0.9), 0 0 1.8rem rgba(60, 201, 255, 0.6)

  &.is-retry:not(:disabled):hover
    transform: scale(1.07)

@keyframes continue-pulse
  0%, 100%
    box-shadow: 0 0 0.7rem rgba(60, 255, 143, 0.9), 0 0 1.8rem rgba(60, 255, 143, 0.5)
  50%
    box-shadow: 0 0 1rem rgba(60, 255, 143, 1), 0 0 2.8rem rgba(60, 255, 143, 0.85)

@media (prefers-reduced-motion: reduce)
  .continue-btn
    animation: none
</style>
