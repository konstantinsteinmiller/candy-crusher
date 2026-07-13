<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import StarRating from '@/components/atoms/StarRating.vue'
import ResultMetaPanel from '@/components/organisms/ResultMetaPanel.vue'
import IconCoin from '@/components/icons/IconCoin.vue'
import IconMovie from '@/components/icons/IconMovie.vue'
import { isShortViewport } from '@/use/useUser'
import { isRewardedReady } from '@/use/useAds'

// The GDD's Level Complete screen (3.2): a big COMPLETED! banner, the 3-star
// panel, a red Home button and a green Next button.
//
// The interstitial does NOT fire behind this screen — it fires on the NEXT tap,
// which is the "natural friction break immediately following the Level Complete
// screen and prior to loading the subsequent level" the GDD asks for. That
// ordering also satisfies the platform QA rule that a result screen must never
// be shown for a beat and then immediately buried under an ad the player did
// not ask for.

const props = defineProps<{
  level: number
  isDaily?: boolean
  stars: number
  score: number
  coins: number
  isPerfect: boolean
  /** Disables Next while the interstitial is in flight, so a double-tap can't
   *  queue two level loads. */
  busy: boolean
  /** The 2× reward has already been taken for this clear. */
  doubled: boolean
}>()

const emit = defineEmits<{
  (e: 'next'): void
  (e: 'home'): void
  (e: 'double'): void
}>()

const { t } = useI18n()

const headline = computed(() =>
  props.stars >= 3 ? t('result.excellent') : props.stars >= 2 ? t('result.nice') : t('result.cleared')
)
</script>

<template lang="pug">
  div.level-complete.absolute.inset-0.z-30.flex.items-center.justify-center(
    class="px-4"
    :style="{\
      paddingTop: 'env(safe-area-inset-top, 0px)',\
      paddingBottom: 'env(safe-area-inset-bottom, 0px)'\
    }"
  )
    div.absolute.inset-0.backdrop-blur-sm(class="bg-[#04060f]/75")

    div.panel.relative.flex.flex-col.items-center.w-full.rounded-2xl(
      :class="isShortViewport ? 'gap-2 py-4 px-5 max-w-md' : 'gap-3 sm:gap-5 py-6 px-6 sm:py-8 sm:px-10 max-w-lg'"
    )
      //- COMPLETED! banner
      h1.banner.font-black.uppercase.game-text.text-center.leading-none(
        :class="isShortViewport ? 'text-2xl' : 'text-3xl sm:text-5xl'"
      ) {{ t('result.completed') }}

      div.text-center.font-black.uppercase.game-text.tracking-widest(
        :class="[isShortViewport ? 'text-xs' : 'text-sm sm:text-lg', isDaily ? 'text-[#ff6be0]' : 'text-[#3cc9ff]']"
      )
        template(v-if="isDaily") {{ t('daily.title') }}
        template(v-else) {{ t('hud.level') }} {{ level }}

      StarRating(:stars="stars")

      div.headline.font-black.uppercase.game-text.text-center.leading-none(
        :class="isShortViewport ? 'text-lg' : 'text-xl sm:text-3xl'"
      ) {{ headline }}

      //- Score + coin payout. On a very short viewport (a ~764×385 portal
      //- embed) the rows collapse onto one line so nothing overflows.
      div.flex.items-center.justify-center.w-full(
        :class="isShortViewport ? 'gap-4' : 'gap-6 sm:gap-10'"
      )
        div.flex.flex-col.items-center
          span.opacity-60.uppercase.game-text(class="text-[0.6rem] sm:text-xs tracking-widest") {{ t('result.score') }}
          span.font-black.game-text.tabular-nums.text-white(
            :class="isShortViewport ? 'text-lg' : 'text-xl sm:text-3xl'"
          ) {{ score.toLocaleString() }}
        div.flex.flex-col.items-center
          span.opacity-60.uppercase.game-text(class="text-[0.6rem] sm:text-xs tracking-widest") {{ t('result.earned') }}
          div.flex.items-center.gap-1
            IconCoin(class="w-4 h-4 sm:w-6 sm:h-6")
            span.font-black.game-text.tabular-nums(
              class="text-[#ffd23c]"
              :class="isShortViewport ? 'text-lg' : 'text-xl sm:text-3xl'"
            ) +{{ coins }}

      div.perfect-tag.font-black.uppercase.game-text.tracking-widest(
        v-if="isPerfect"
        class="text-[#3cff8f] text-xs sm:text-sm"
      ) {{ t('result.flawless') }}

      //- 2× COINS. The highest-intent moment in the entire session: the player is
      //- looking at a number they just earned and is being offered double it.
      //- Gated on `isRewardedReady` exactly like the continue button, so a player
      //- can never tap a reward that silently does nothing.
      button.double-btn.cursor-pointer.flex.items-center.justify-center.rounded-xl.font-black.uppercase.game-text.w-full(
        v-if="!doubled && isRewardedReady"
        :class="isShortViewport ? 'gap-2 py-2 px-4 text-sm max-w-xs' : 'gap-2 sm:gap-3 py-2.5 px-6 text-base sm:text-lg max-w-sm'"
        :disabled="busy"
        @click="emit('double')"
      )
        IconMovie(class="w-5 h-5 sm:w-6 sm:h-6 shrink-0")
        span {{ t('result.doubleCoins') }}

      //- Already taken — say so, rather than silently removing the button and
      //- leaving the player wondering whether it worked.
      div.doubled-tag.font-black.uppercase.game-text.tracking-widest(
        v-else-if="doubled"
        class="text-[#ffd23c] text-xs sm:text-sm"
      ) {{ t('result.doubled') }}

      //- The meta, surfaced at the moment it actually moved.
      div.w-full(:class="isShortViewport ? 'px-2' : 'px-2 sm:px-6'")
        ResultMetaPanel

      //- Home (red) + Next (green), per GDD 3.2.
      div.flex.items-center.justify-center(
        :class="isShortViewport ? 'gap-6 mt-1' : 'gap-8 sm:gap-12 mt-2'"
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

        button.circle-btn.is-next.cursor-pointer(
          :class="isShortViewport ? 'w-14 h-14' : 'w-16 h-16 sm:w-20 sm:h-20'"
          :disabled="busy"
          :aria-label="isDaily ? t('result.home') : t('result.next')"
          @click="emit('next')"
        )
          //- After the Daily there is no "next" — it is one level, once a day —
          //- so the green button sends you back to your campaign instead.
          svg(v-if="isDaily" viewBox="0 0 24 24" fill="none" class="w-1/2 h-1/2")
            path(d="M3 11.2L12 4l9 7.2V20a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z" fill="#ffffff")
          svg(v-else viewBox="0 0 24 24" fill="none" class="w-1/2 h-1/2")
            path(
              d="M8 4l10 8-10 8z"
              fill="#ffffff"
            )
</template>

<style scoped lang="sass">
.panel
  background: linear-gradient(180deg, rgba(12, 20, 48, 0.96), rgba(6, 10, 26, 0.96))
  border: 2px solid rgba(60, 201, 255, 0.55)
  box-shadow: 0 0 1.2rem rgba(60, 201, 255, 0.45), inset 0 0 2rem rgba(60, 201, 255, 0.12)

.banner
  color: #ffffff
  text-shadow: 0 0 0.6rem #ff3df0, 0 0 1.6rem rgba(255, 61, 240, 0.9), 0 0.25rem 0 rgba(0, 0, 0, 0.5)

.headline
  color: #ffd23c
  text-shadow: 0 0 0.6rem rgba(255, 196, 0, 0.9), 0 0.2rem 0 rgba(0, 0, 0, 0.5)

.perfect-tag
  text-shadow: 0 0 0.6rem rgba(0, 255, 157, 0.9)

.doubled-tag
  text-shadow: 0 0 0.6rem rgba(255, 196, 0, 0.9)

.double-btn
  color: #3a2a00
  background: linear-gradient(180deg, #ffd95e, #f7a000)
  border: 2px solid rgba(255, 255, 255, 0.8)
  box-shadow: 0 0 0.7rem rgba(255, 196, 0, 0.9), 0 0 1.8rem rgba(255, 196, 0, 0.5)
  transition: transform 130ms ease-out
  animation: double-pulse 1.7s ease-in-out infinite

  &:active
    transform: scale(0.96)

  &:disabled
    filter: saturate(0.35) brightness(0.7)
    cursor: not-allowed
    animation: none

@keyframes double-pulse
  0%, 100%
    box-shadow: 0 0 0.7rem rgba(255, 196, 0, 0.9), 0 0 1.8rem rgba(255, 196, 0, 0.5)
  50%
    box-shadow: 0 0 1rem rgba(255, 196, 0, 1), 0 0 2.8rem rgba(255, 196, 0, 0.85)

@media (prefers-reduced-motion: reduce)
  .double-btn
    animation: none

.circle-btn
  display: flex
  align-items: center
  justify-content: center
  border-radius: 9999px
  border: 3px solid rgba(255, 255, 255, 0.85)
  transition: transform 130ms ease-out, box-shadow 130ms ease-out, filter 130ms ease-out

  &:active
    transform: scale(0.92)

  &:disabled
    filter: saturate(0.35) brightness(0.7)
    cursor: not-allowed

  &.is-home
    background: radial-gradient(circle at 35% 30%, #ff6b81, #d61f3d)
    box-shadow: 0 0 0.7rem rgba(255, 45, 85, 0.9), 0 0 1.8rem rgba(255, 45, 85, 0.55)

  &.is-next
    background: radial-gradient(circle at 35% 30%, #6bff9f, #14b855)
    box-shadow: 0 0 0.7rem rgba(60, 255, 143, 0.9), 0 0 1.8rem rgba(60, 255, 143, 0.6)
    animation: next-pulse 1.7s ease-in-out infinite

  &.is-next:not(:disabled):hover
    transform: scale(1.07)

@keyframes next-pulse
  0%, 100%
    box-shadow: 0 0 0.7rem rgba(60, 255, 143, 0.9), 0 0 1.8rem rgba(60, 255, 143, 0.6)
  50%
    box-shadow: 0 0 1rem rgba(60, 255, 143, 1), 0 0 2.8rem rgba(60, 255, 143, 0.85)

@media (prefers-reduced-motion: reduce)
  .circle-btn.is-next
    animation: none
</style>
