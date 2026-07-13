<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import useCandySkins, { type SkinView } from '@/use/useCandySkins'
import { totalStars } from '@/use/useCandyProgress'
import useSounds from '@/use/useSound'
import IconCoin from '@/components/icons/IconCoin.vue'
import { COLOR_HEX } from '@/use/useCandyLevels'

// The coin sink. Coins only ever flowed IN; with nothing to buy, every meta
// reward was an abstract number going up.
//
// Each card renders a LIVE preview of the cube in that skin — a swatch would be
// lying, because a skin is a material (rim, body, sheen), not a colour. You have
// to see the thing you are buying.

defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ (e: 'update:modelValue', v: boolean): void }>()

const { t } = useI18n()
const { playSound } = useSounds()
const { list, coins, buy, equip } = useCandySkins()

const onCardClick = (s: SkinView): void => {
  if (s.equipped) return
  if (s.owned) {
    equip(s.id)
    playSound('rotate', 0.05)
    return
  }
  if (s.starLocked || !s.affordable) {
    playSound('miss', 0.03)
    return
  }
  if (buy(s.id)) playSound('level-clear', 0.06)
}

/** The four gameplay colours, in facet order, for the preview tiles. A skin
 *  never changes these — it only changes the material around them. */
const facets = [COLOR_HEX.pink, COLOR_HEX.green, COLOR_HEX.blue, COLOR_HEX.yellow]

const shade = (hex: string, f: number): string => {
  const n = parseInt(hex.slice(1), 16)
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  return `rgb(${c(((n >> 16) & 255) * f)}, ${c(((n >> 8) & 255) * f)}, ${c((n & 255) * f)})`
}
</script>

<template lang="pug">
  FModal(
    :model-value="modelValue"
    :title="t('skins.title')"
    @update:model-value="emit('update:modelValue', $event)"
  )
    div.flex.flex-col.items-center(class="gap-3")
      div.flex.items-center.justify-center.gap-2
        IconCoin(class="w-5 h-5")
        span.font-black.game-text(class="text-[#ffd23c] text-lg") {{ coins.toLocaleString() }}

      div.game-text.opacity-70(class="text-xs sm:text-sm px-2") {{ t('skins.subtitle') }}

      div.grid.w-full(class="grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3 px-1 pb-2")
        button.skin-card.relative.flex.flex-col.items-center.rounded-xl(
          v-for="s in list"
          :key="s.id"
          class="p-2 gap-1.5"
          :class="{ 'is-equipped': s.equipped, 'is-locked': s.starLocked && !s.owned }"
          @click="onCardClick(s)"
        )
          //- Live cube preview in this skin's material.
          div.preview.relative.rounded-lg.flex.items-center.justify-center(
            class="w-full aspect-square"
            :style="{ background: s.style.body }"
          )
            div.cube-preview.relative(
              class="w-3/5 aspect-square"
              :class="{ 'is-shimmer': s.style.shimmer }"
            )
              //- Four triangular facets, split by the square's diagonals — the
              //- same construction the canvas uses.
              div.facet(
                v-for="(f, i) in facets"
                :key="i"
                :style="{\
                  background: `linear-gradient(160deg, ${shade(f.core, s.style.fillLight)}, ${shade(f.core, s.style.fillDark)})`,\
                  borderColor: s.style.rim === 'auto' ? f.edge : s.style.rim,\
                  borderWidth: `${Math.max(1, s.style.rimWidth)}px`,\
                  clipPath: [\
                    'polygon(50% 50%, 0% 0%, 100% 0%)',\
                    'polygon(50% 50%, 100% 0%, 100% 100%)',\
                    'polygon(50% 50%, 100% 100%, 0% 100%)',\
                    'polygon(50% 50%, 0% 100%, 0% 0%)'\
                  ][i]\
                }"
              )
              div.gloss(v-if="s.style.gloss")

          span.font-black.game-text.uppercase.leading-none(class="text-[0.7rem] sm:text-sm") {{ t(`skins.names.${s.id}`) }}

          //- Status line: equipped / owned / price / star gate.
          span.font-black.game-text(v-if="s.equipped" class="text-[0.65rem] text-[#3cff8f]") {{ t('skins.equipped') }}
          span.font-black.game-text(v-else-if="s.owned" class="text-[0.65rem] text-[#3cc9ff]") {{ t('skins.equip') }}
          div.flex.items-center.justify-center.gap-1(v-else-if="s.starLocked")
            svg(viewBox="0 0 24 24" class="w-3 h-3" fill="none")
              path(d="M12 2.5l2.9 5.9 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5L2.5 9.3l6.6-.9z" fill="rgba(255,255,255,0.4)")
            span.font-black.game-text(class="text-[0.65rem] opacity-70") {{ totalStars }}/{{ s.unlockStars }}
          div.flex.items-center.justify-center.gap-1(v-else)
            IconCoin(class="w-3 h-3")
            span.font-black.game-text.tabular-nums(
              class="text-[0.65rem]"
              :class="s.affordable ? 'text-[#ffd23c]' : 'text-[#ff6b81]'"
            ) {{ s.cost.toLocaleString() }}
</template>

<style scoped lang="sass">
.skin-card
  color: #eaf6ff
  border: 2px solid rgba(60, 201, 255, 0.28)
  background: linear-gradient(180deg, rgba(22, 40, 78, 0.95), rgba(12, 22, 46, 0.95))
  transition: transform 120ms ease-out, border-color 140ms ease-out, box-shadow 140ms ease-out
  cursor: pointer

  &:hover
    transform: translateY(-2px)
    border-color: rgba(60, 201, 255, 0.7)

  &:active
    transform: translateY(1px) scale(0.97)

.skin-card.is-equipped
  border-color: #3cff8f
  box-shadow: 0 0 0.5rem rgba(60, 255, 143, 0.6)

.skin-card.is-locked
  opacity: 0.6
  cursor: not-allowed

.preview
  overflow: hidden
  box-shadow: inset 0 0 1rem rgba(0, 0, 0, 0.55)

.cube-preview
  transform: rotate(0deg)

.facet
  position: absolute
  inset: 0
  border-style: solid

.gloss
  position: absolute
  inset: 0
  background: linear-gradient(150deg, rgba(255,255,255,0) 35%, rgba(255,255,255,0.35) 46%, rgba(255,255,255,0.04) 54%, rgba(255,255,255,0) 70%)
  pointer-events: none

// Holographic: the RIM cycles, never the facets — the four gameplay colours are
// how the player reads what to catch and a skin must never touch them.
.cube-preview.is-shimmer .facet
  animation: holo 3.5s linear infinite

@keyframes holo
  0%
    border-color: #ff8ce0
  25%
    border-color: #8cf0ff
  50%
    border-color: #b6ff8c
  75%
    border-color: #ffe08c
  100%
    border-color: #ff8ce0

@media (prefers-reduced-motion: reduce)
  .cube-preview.is-shimmer .facet
    animation: none
</style>
