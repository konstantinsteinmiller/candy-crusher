<script setup lang="ts">
import { ref, computed } from 'vue'
import LevelSelectModal from '@/components/organisms/LevelSelectModal.vue'
import useCandyProgress from '@/use/useCandyProgress'
import useStarChests from '@/use/useStarChests'

const emit = defineEmits<{
  (e: 'select', levelId: number): void
  (e: 'coins-awarded', sourceEl: HTMLElement): void
}>()

const progress = useCandyProgress()
const { claimableChestCount } = useStarChests()
const isModalOpen = ref(false)

// Only worth opening once there is something to go BACK to. On level 1 there is
// no history, so the button would just be a door to a grid of padlocks.
const hasHistory = computed(() => progress.maxLevel.value > 1)
</script>

<template lang="pug">
  button.level-select-btn(
    v-if="hasHistory"
    class="cursor-pointer pointer-events-auto active:scale-95 transition-transform scale-80 sm:scale-100"
    @click="isModalOpen = true"
  )
    div.relative
      div.absolute.inset-0.translate-y-1.rounded-lg(class="bg-[#1c4a6e]")
      div.relative.rounded-lg.border-2.flex.items-center.justify-center.p-2(
        class="bg-gradient-to-b from-[#5ad2ff] to-[#1e8fd6] border-[#0f1a30]"
      )
        //- A 2×2 grid glyph — reads as "all the levels", distinct from the
        //- trophy (achievements) and the chevrons (battle pass).
        svg(viewBox="0 0 24 24" class="w-7 h-7" fill="none" stroke="white" stroke-width="2" stroke-linejoin="round")
          rect(x="3.5" y="3.5" width="7" height="7" rx="1.5")
          rect(x="13.5" y="3.5" width="7" height="7" rx="1.5")
          rect(x="3.5" y="13.5" width="7" height="7" rx="1.5")
          rect(x="13.5" y="13.5" width="7" height="7" rx="1.5")

      //- Total stars — the number this button exists to make you want to grow.
      div.absolute.top-0.right-0.rounded-full.border-2.flex.items-center.justify-center.font-black.game-text(
        class="-translate-y-1 translate-x-1 min-w-4 h-4 px-1 text-[10px] bg-[#ffd23c] border-white text-[#3a2a00]"
      ) {{ progress.totalStars.value }}

      //- An openable star chest is the ONLY thing that should make this button
      //- shout. Without it the sink is a door nobody knows to open.
      div.absolute.rounded-full.border-2.bg-red-500.border-white.text-white.font-black.game-text.flex.items-center.justify-center(
        v-if="claimableChestCount > 0"
        class="-bottom-1 -left-1 w-4 h-4 text-[10px]"
      ) !

  LevelSelectModal(
    v-model="isModalOpen"
    @select="(id) => emit('select', id)"
    @coins-awarded="(el) => emit('coins-awarded', el)"
  )
</template>
