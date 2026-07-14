<script setup lang="ts">
import useCandyProgress from '@/use/useCandyProgress'
import useStarChests from '@/use/useStarChests'

// The grid modal itself is owned by the scene, not by this button: the level
// badge in the HUD opens the same grid, and two owners would mean two modals.
defineEmits<{ (e: 'open'): void }>()

const progress = useCandyProgress()
const { claimableChestCount } = useStarChests()

// This used to hide itself until you had beaten level 1, on the theory that a
// grid of padlocks is not worth opening. But it is the ONLY door to the level
// map, the star chests and the star total — hiding it meant a new player's first
// impression of the game had no visible progression at all, and anyone looking
// for the level map simply could not find it. It is always here now; the grid
// shows level 1 unlocked and the rest as the goal.
</script>

<template lang="pug">
  button.level-select-btn(
    class="cursor-pointer pointer-events-auto active:scale-95 transition-transform scale-80 sm:scale-100"
    @click="$emit('open')"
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
      //- White, NOT the dark brown the gold chrome uses elsewhere: `.game-text`
      //- paints a black outline on all four sides, and a near-black glyph inside
      //- a black outline is a black blob at 10px.
      div.absolute.top-0.right-0.rounded-full.border-2.flex.items-center.justify-center.font-black.game-text.text-white(
        class="-translate-y-1 translate-x-1 min-w-4 h-4 px-1 text-[10px] bg-[#ffd23c] border-white"
      ) {{ progress.totalStars.value }}

      //- An openable star chest is the ONLY thing that should make this button
      //- shout. Without it the sink is a door nobody knows to open.
      div.absolute.rounded-full.border-2.bg-red-500.border-white.text-white.font-black.game-text.flex.items-center.justify-center(
        v-if="claimableChestCount > 0"
        class="-bottom-1 -left-1 w-4 h-4 text-[10px]"
      ) !
</template>
