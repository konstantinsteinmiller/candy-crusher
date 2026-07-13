<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import useEndless from '@/use/useEndless'
import useCandyProgress from '@/use/useCandyProgress'
import { HANDCRAFTED_COUNT } from '@/use/useCandyLevels'

// Endless. For the players who have run out of campaign — and, just as usefully,
// for the ones who want to keep playing without spending a level attempt.
//
// It stays LOCKED until the player is a fair way in. Offering an infinite,
// score-chasing mode to someone who has not yet learned to read a lane is
// offering them a way to bounce off the game.

const emit = defineEmits<{ (e: 'play'): void }>()

const { t } = useI18n()
const { best, hasEndlessRecord } = useEndless()
const progress = useCandyProgress()

/** Unlocks a third of the way through the campaign — by then the two-axis read
 *  is muscle memory and an endless ramp is a challenge rather than a wall. */
const UNLOCK_LEVEL = Math.round(HANDCRAFTED_COUNT / 3)
const unlocked = computed(() => progress.maxLevel.value > UNLOCK_LEVEL)
</script>

<template lang="pug">
  button.endless-btn(
    v-if="unlocked"
    class="cursor-pointer pointer-events-auto active:scale-95 transition-transform scale-80 sm:scale-100"
    :aria-label="t('endless.title')"
    @click="emit('play')"
  )
    div.relative
      div.absolute.inset-0.translate-y-1.rounded-lg(class="bg-[#0d5c4a]")
      div.relative.rounded-lg.border-2.flex.items-center.justify-center.p-2(
        class="bg-gradient-to-b from-[#5affc8] to-[#12a583] border-[#0f1a30]"
      )
        //- An infinity loop — the one glyph that needs no label.
        svg(viewBox="0 0 24 24" class="w-7 h-7" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round")
          path(d="M7.5 8.5a3.5 3.5 0 1 0 0 7c2.5 0 4-3.5 4-3.5s1.5-3.5 4-3.5a3.5 3.5 0 1 1 0 7c-2.5 0-4-3.5-4-3.5S10 8.5 7.5 8.5Z")

      //- Personal best. An endless mode with no visible record is just a level
      //- that never ends.
      div.absolute.rounded-full.border.border-white.font-black.game-text.flex.items-center.justify-center.whitespace-nowrap(
        v-if="hasEndlessRecord"
        class="-bottom-2 left-1/2 -translate-x-1/2 px-1 h-3.5 text-[9px] bg-[#0f1a30] text-[#5affc8]"
      ) {{ best.score.toLocaleString() }}
</template>
