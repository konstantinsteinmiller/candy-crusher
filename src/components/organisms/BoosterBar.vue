<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import useBoosters, { type BoosterId } from '@/use/useBoosters'
import useSounds from '@/use/useSound'
import { isRewardedReady, showRewardedAd } from '@/use/useAds'
import IconCoin from '@/components/icons/IconCoin.vue'
import IconMovie from '@/components/icons/IconMovie.vue'

// Pre-level boosters, on the idle screen — the moment the player is looking at a
// level they just lost and deciding whether to bother trying again. That is the
// highest-intent moment in the game for both a coin spend and a rewarded ad.
//
// Armed boosters persist, so a paid one survives a reload. Buying a booster and
// then losing it to a refresh is the fastest way to make someone never buy
// another one.

const { t } = useI18n()
const { playSound } = useSounds()
const { list, buy, grant } = useBoosters()

/** One ad in flight at a time. */
const busy = ref<BoosterId | null>(null)

const onBuy = (id: BoosterId, armed: boolean, affordable: boolean): void => {
  if (armed) return
  if (!affordable) {
    playSound('miss', 0.03)
    return
  }
  if (buy(id)) playSound('level-clear', 0.05)
}

const onWatch = async (id: BoosterId, armed: boolean): Promise<void> => {
  if (armed || busy.value) return
  busy.value = id
  let granted = false
  try {
    granted = await showRewardedAd()
  } finally {
    busy.value = null
  }
  if (granted && grant(id)) playSound('level-clear', 0.05)
}
</script>

<template lang="pug">
  div.booster-bar.flex.items-stretch.justify-center.pointer-events-auto(class="gap-1.5 sm:gap-2")
    div.booster.relative.flex.flex-col.items-center.rounded-xl(
      v-for="b in list"
      :key="b.id"
      class="px-1.5 py-1 gap-0.5 sm:px-2 sm:py-1.5"
      :class="{ 'is-armed': b.armed }"
    )
      //- Glyph
      svg(viewBox="0 0 24 24" class="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round")
        //- Slow-Mo: a clock
        template(v-if="b.id === 'slowmo'")
          circle(cx="12" cy="12" r="8.5" stroke="#3cc9ff")
          path(d="M12 7.5V12l3 2" stroke="#3cc9ff")
        //- Shield
        template(v-else-if="b.id === 'shield'")
          path(d="M12 3l7 3v5c0 4.2-2.9 8.1-7 10-4.1-1.9-7-5.8-7-10V6z" stroke="#3cff8f" fill="rgba(60,255,143,0.14)")
        //- Auto-Pilot: a guiding crosshair
        template(v-else)
          circle(cx="12" cy="12" r="7.5" stroke="#ff3df0")
          path(d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" stroke="#ff3df0")
          circle(cx="12" cy="12" r="2.5" fill="#ff3df0" stroke="none")

      span.font-black.game-text.uppercase.leading-none.whitespace-nowrap(class="text-[0.5rem] sm:text-[0.6rem]") {{ t(`boosters.names.${b.id}`) }}

      //- Armed → a tick. Otherwise the two ways to get it.
      span.font-black.game-text(v-if="b.armed" class="text-[0.7rem] text-[#3cff8f]") ✓
      div.flex.items-center(v-else class="gap-1")
        button.buy.rounded.flex.items-center.justify-center.cursor-pointer(
          class="px-1 py-0.5 gap-0.5"
          :class="{ 'is-poor': !b.affordable }"
          @click="onBuy(b.id, b.armed, b.affordable)"
        )
          IconCoin(class="w-2.5 h-2.5")
          span.font-black.game-text.tabular-nums(class="text-[0.5rem] sm:text-[0.55rem]") {{ b.coins }}

        //- Rewarded alternative. Hidden entirely when no ad can be filled, so a
        //- player can never tap a reward that silently does nothing.
        button.watch.rounded.flex.items-center.justify-center.cursor-pointer(
          v-if="b.adEligible && isRewardedReady"
          class="px-1 py-0.5"
          :disabled="busy !== null"
          @click="onWatch(b.id, b.armed)"
        )
          IconMovie(class="w-3 h-3")
</template>

<style scoped lang="sass">
.booster
  border: 2px solid rgba(60, 201, 255, 0.30)
  background: linear-gradient(180deg, rgba(16, 30, 60, 0.92), rgba(9, 16, 34, 0.92))
  color: #eaf6ff
  transition: border-color 140ms ease-out, box-shadow 140ms ease-out

.booster.is-armed
  border-color: #3cff8f
  box-shadow: 0 0 0.5rem rgba(60, 255, 143, 0.55)

.buy
  background: linear-gradient(180deg, #ffcd00, #f7a000)
  border: 1px solid #0f1a30
  // White, not the dark brown the other gold chrome uses. `.game-text` paints a
  // black outline on all four sides, and a dark glyph inside a black outline on
  // a saturated gold fill collapses into an unreadable smudge at this size.
  color: #ffffff

  &.is-poor
    filter: saturate(0.4) brightness(0.75)

.watch
  background: linear-gradient(180deg, #6bff9f, #14b855)
  border: 1px solid #0f1a30
  color: #04120a

  &:disabled
    filter: saturate(0.35) brightness(0.7)
    cursor: not-allowed
</style>
