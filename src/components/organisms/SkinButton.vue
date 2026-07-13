<script setup lang="ts">
import { ref, computed } from 'vue'
import SkinModal from '@/components/organisms/SkinModal.vue'
import useCandySkins, { SKINS } from '@/use/useCandySkins'
import useCandyConfig from '@/use/useCandyConfig'
import { totalStars } from '@/use/useCandyProgress'

const { coins } = useCandyConfig()
const { ownedSkinIds } = useCandySkins()
const isModalOpen = ref(false)

// Badge when there is a skin the player can afford AND unlock right now. Without
// it the shop is a door nobody opens — a coin sink only works if the player
// finds out it exists at the moment they can actually use it.
const hasBuyableSkin = computed(() =>
  SKINS.some((s) =>
    !ownedSkinIds.value.includes(s.id) &&
    totalStars.value >= s.unlockStars &&
    coins.value >= s.cost
  )
)
</script>

<template lang="pug">
  button.skin-btn(
    class="cursor-pointer pointer-events-auto active:scale-95 transition-transform scale-80 sm:scale-100"
    :class="{ 'pulse-buy': hasBuyableSkin }"
    @click="isModalOpen = true"
  )
    div.relative
      div.absolute.inset-0.translate-y-1.rounded-lg(class="bg-[#4a1f6b]")
      div.relative.rounded-lg.border-2.flex.items-center.justify-center.p-2(
        class="bg-gradient-to-b from-[#c46bff] to-[#7a1ed6] border-[#0f1a30]"
      )
        //- A four-facet cube — it IS the thing you're customising.
        svg(viewBox="0 0 24 24" class="w-7 h-7")
          polygon(points="12,12 4,4 20,4" fill="#ff3df0" stroke="white" stroke-width="1")
          polygon(points="12,12 20,4 20,20" fill="#3cc9ff" stroke="white" stroke-width="1")
          polygon(points="12,12 20,20 4,20" fill="#3cff8f" stroke="white" stroke-width="1")
          polygon(points="12,12 4,20 4,4" fill="#ffd23c" stroke="white" stroke-width="1")

      div.absolute.top-0.right-0.rounded-full.border-2.bg-red-500.border-white.text-white.font-black.game-text.flex.items-center.justify-center(
        v-if="hasBuyableSkin"
        class="-translate-y-1 translate-x-1 w-4 h-4 text-[10px]"
      ) !

  SkinModal(v-model="isModalOpen")
</template>

<style scoped lang="sass">
.pulse-buy
  animation: skin-pulse 1.6s ease-in-out infinite

@keyframes skin-pulse
  0%, 100%
    filter: drop-shadow(0 0 0 rgba(196, 107, 255, 0))
  50%
    filter: drop-shadow(0 0 9px rgba(196, 107, 255, 0.8))

@media (prefers-reduced-motion: reduce)
  .pulse-buy
    animation: none
</style>
