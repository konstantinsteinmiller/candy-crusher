<script setup lang="ts">
import { computed } from 'vue'
import { itemSpriteUrl } from '@/use/useCandyArt'
import { artVersion } from '@/use/useArtOverrides'
import { COLOR_HEX, CANDY_COLORS, type CandyColor, type LevelDef } from '@/use/useCandyLevels'

// The GDD's "target queue" (3.2) — one chip per colour the level requires,
// showing `caught / quota` and flipping to a ✓ when satisfied.
//
// Each chip shows the ACTUAL CANDY, not an abstract coloured dot. The player is
// hunting for a specific object falling down the screen, so the goal should be
// stated in the same visual language as the thing they're hunting — a striped
// pink melon in the HUD and a striped pink melon in the lane. It also means the
// chip picks up any drop-in art override automatically, because it is literally
// the same sprite the canvas draws (`itemSpriteUrl`).
//
// The chip whose colour is currently facing UP on the cube is highlighted, so
// the player can confirm at a glance what they're about to catch — the single
// most important read in the game, and what makes multi-colour levels parseable
// at speed.

const props = defineProps<{
  level: LevelDef
  caught: Record<CandyColor, number>
  topColor: CandyColor
}>()

interface Chip {
  color: CandyColor
  have: number
  need: number
  done: boolean
  active: boolean
  hex: { core: string; glow: string; edge: string }
  src: string
}

const chips = computed<Chip[]>(() => {
  // Touch `artVersion` so a late-resolving art override re-renders the chips
  // with the player's own candy art instead of the procedural fallback.
  void artVersion.value

  return CANDY_COLORS
    .filter((c) => (props.level.quotas[c] ?? 0) > 0)
    .map((c) => {
      const need = props.level.quotas[c] ?? 0
      const have = Math.min(props.caught[c] ?? 0, need)
      return {
        color: c,
        have,
        need,
        done: have >= need,
        active: props.topColor === c,
        hex: COLOR_HEX[c],
        src: itemSpriteUrl(props.level.theme, c)
      }
    })
})
</script>

<template lang="pug">
  div.target-bar.flex.items-start.justify-center.flex-wrap(class="gap-2 sm:gap-3")
    div.target-chip.relative.flex.flex-col.items-center(
      v-for="chip in chips"
      :key="chip.color"
      class="gap-0.5"
      :class="{ 'is-done': chip.done, 'is-active': chip.active }"
    )
      //- The candy itself, sitting in its own aura.
      div.candy-slot.relative.flex.items-center.justify-center(
        class="w-8 h-8 sm:w-11 sm:h-11"
        :style="{\
          background: `radial-gradient(circle, ${chip.hex.glow}55 0%, ${chip.hex.glow}00 68%)`\
        }"
      )
        img.candy-img.w-full.h-full(
          :src="chip.src"
          alt=""
          draggable="false"
          :style="{ filter: `drop-shadow(0 0 0.3rem ${chip.hex.glow}) drop-shadow(0 0 0.7rem ${chip.hex.glow}88)` }"
        )
        //- A satisfied quota gets a tick straight over the candy.
        span.done-tick.absolute.font-black.game-text(
          v-if="chip.done"
          class="text-sm sm:text-xl"
        ) ✓

      span.count.font-black.game-text.tabular-nums.leading-none(
        v-if="!chip.done"
        class="text-[0.65rem] sm:text-sm"
        :style="{ color: chip.hex.edge, textShadow: `0 0 0.35rem ${chip.hex.glow}, 0 0.1rem 0 rgba(0,0,0,0.6)` }"
      ) {{ chip.have }}/{{ chip.need }}
</template>

<style scoped lang="sass">
.target-chip
  transition: transform 140ms ease-out, filter 140ms ease-out, opacity 140ms ease-out

  // The active chip lifts — motion the eye catches WITHOUT having to read the
  // colour, which is what keeps fast four-colour levels playable.
  &.is-active
    transform: scale(1.16)

  &.is-done
    // A satisfied quota recedes so the eye lands on what is still outstanding.
    opacity: 0.5
    filter: saturate(0.55)

.candy-img
  object-fit: contain
  user-select: none
  -webkit-user-drag: none

.done-tick
  color: #3cff8f
  text-shadow: 0 0 0.4rem #00ff9d, 0 0 0.9rem rgba(0, 255, 157, 0.9), 0 0.1rem 0 rgba(0, 0, 0, 0.7)
</style>
