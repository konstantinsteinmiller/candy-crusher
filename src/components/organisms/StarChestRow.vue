<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import useStarChests from '@/use/useStarChests'
import useSounds from '@/use/useSound'
import IconCoin from '@/components/icons/IconCoin.vue'

// The star sink, shown along the top of the level grid — right next to the star
// count it is asking you to grow. Putting it anywhere else would mean the player
// has to already know it exists.

const emit = defineEmits<{
  (e: 'coins-awarded', sourceEl: HTMLElement): void
}>()

const { t } = useI18n()
const { playSound } = useSounds()
const { list, claim } = useStarChests()

const onClaim = (id: string, ev: MouseEvent): void => {
  const paid = claim(id)
  if (paid <= 0) return
  playSound('level-clear', 0.06)
  const el = (ev.currentTarget as HTMLElement) ?? null
  if (el) emit('coins-awarded', el)
}
</script>

<template lang="pug">
  div.star-chests.flex.items-stretch.justify-center.w-full(class="gap-1.5 sm:gap-2 px-1")
    button.chest.relative.flex.flex-col.items-center.justify-center.rounded-xl.flex-1(
      v-for="c in list"
      :key="c.id"
      class="py-1.5 px-1 gap-0.5"
      :class="{ 'is-claimable': c.claimable, 'is-claimed': c.claimed }"
      :disabled="!c.claimable"
      @click="onClaim(c.id, $event)"
    )
      //- Chest glyph. Open + dim once taken, shut + glowing when it's owed to you.
      svg(viewBox="0 0 24 24" class="w-6 h-6 sm:w-7 sm:h-7" fill="none" stroke-width="1.8" stroke-linejoin="round")
        rect(x="3" y="9" width="18" height="11" rx="2" :stroke="c.claimable ? '#ffd23c' : '#8a94a6'" :fill="c.claimable ? 'rgba(255,210,60,0.18)' : 'rgba(255,255,255,0.04)'")
        path(d="M3 12h18" :stroke="c.claimable ? '#ffd23c' : '#8a94a6'")
        rect(x="10" y="11" width="4" height="4" rx="1" :fill="c.claimable ? '#ffd23c' : '#8a94a6'" :stroke="c.claimable ? '#fff2c9' : '#8a94a6'")
        path(d="M5 9V8a7 7 0 0 1 14 0v1" :stroke="c.claimable ? '#ffd23c' : '#8a94a6'")

      //- The star requirement, and how close you are to it.
      div.flex.items-center.justify-center(class="gap-0.5")
        svg(viewBox="0 0 24 24" class="w-2.5 h-2.5" fill="none")
          path(
            d="M12 2.5l2.9 5.9 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5L2.5 9.3l6.6-.9z"
            :fill="c.claimable || c.claimed ? '#ffd23c' : 'rgba(255,255,255,0.35)'"
          )
        span.font-black.game-text.tabular-nums(class="text-[0.6rem] sm:text-xs") {{ c.stars }}

      //- Payout, or a tick once taken.
      div.flex.items-center.justify-center(v-if="!c.claimed" class="gap-0.5")
        IconCoin(class="w-2.5 h-2.5")
        span.font-black.game-text.tabular-nums(class="text-[0.55rem] sm:text-[0.65rem] text-[#ffd23c]") {{ c.coins }}
      span.font-black.game-text(v-else class="text-[0.65rem] text-[#3cff8f]") ✓

      //- Progress rail — an un-openable chest still needs to tell you how far off you are.
      div.rail.w-full.rounded-full.overflow-hidden(v-if="!c.claimed && !c.claimable" class="h-0.5 mt-0.5")
        div.rail-fill.h-full.rounded-full(:style="{ width: `${Math.round(c.progress * 100)}%` }")
</template>

<style scoped lang="sass">
.chest
  color: #eaf6ff
  border: 2px solid rgba(255, 255, 255, 0.10)
  background: rgba(10, 18, 38, 0.75)
  transition: transform 120ms ease-out, box-shadow 140ms ease-out, border-color 140ms ease-out
  cursor: default
  min-width: 0

.chest.is-claimable
  cursor: pointer
  border-color: #ffd23c
  box-shadow: 0 0 0.5rem rgba(255, 210, 60, 0.65), inset 0 0 0.7rem rgba(255, 210, 60, 0.15)
  // A chest you can open should be impossible to walk past.
  animation: chest-beg 1.5s ease-in-out infinite

  &:active
    transform: scale(0.94)

.chest.is-claimed
  opacity: 0.45

.rail
  background: rgba(0, 0, 0, 0.5)

.rail-fill
  background: linear-gradient(90deg, #ffc400, #ffd23c)

@keyframes chest-beg
  0%, 100%
    transform: translateY(0)
  50%
    transform: translateY(-2px)

@media (prefers-reduced-motion: reduce)
  .chest.is-claimable
    animation: none
</style>
