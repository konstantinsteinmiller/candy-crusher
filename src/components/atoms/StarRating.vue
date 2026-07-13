<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import useSounds from '@/use/useSound'

// The 3-star panel from the Level Complete screen (GDD 3.2).
//
// Stars land one at a time with a punchy scale-overshoot and a rising chime —
// the single highest-value moment of juice in the whole result flow, because it
// is where the player learns how well they did. Awarding them all at once
// throws that away.

const props = withDefaults(defineProps<{
  stars: number
  /** Play the staggered reveal + chime. Off for static displays. */
  animate?: boolean
}>(), { animate: true })

const { playSound } = useSounds()
const shown = ref(props.animate ? 0 : props.stars)

const reveal = (): void => {
  if (!props.animate) {
    shown.value = props.stars
    return
  }
  shown.value = 0
  for (let i = 1; i <= props.stars; i++) {
    setTimeout(() => {
      shown.value = i
      // Pitch climbs per star, so three stars is audibly a better result than
      // one — not just visually.
      playSound('star', 0.06, 0.9 + i * 0.18)
    }, 260 + (i - 1) * 340)
  }
}

onMounted(reveal)
watch(() => props.stars, reveal)
</script>

<template lang="pug">
  div.star-rating.flex.items-center.justify-center(class="gap-2 sm:gap-4")
    div.star-slot.relative(
      v-for="i in 3"
      :key="i"
      class="w-12 h-12 sm:w-20 sm:h-20"
    )
      //- Empty socket — always present, so the player can SEE the star they missed.
      svg.absolute.inset-0.w-full.h-full(viewBox="0 0 24 24" fill="none")
        path(
          d="M12 2.5l2.9 5.9 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5L2.5 9.3l6.6-.9z"
          fill="rgba(255,255,255,0.06)"
          stroke="rgba(255,255,255,0.22)"
          stroke-width="1.1"
          stroke-linejoin="round"
        )
      //- Earned star.
      Transition(name="star-pop")
        svg.absolute.inset-0.w-full.h-full.star-earned(
          v-if="i <= shown"
          viewBox="0 0 24 24"
          fill="none"
        )
          path(
            d="M12 2.5l2.9 5.9 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5L2.5 9.3l6.6-.9z"
            fill="#ffd23c"
            stroke="#fff2c9"
            stroke-width="1.1"
            stroke-linejoin="round"
          )
</template>

<style scoped lang="sass">
.star-earned
  filter: drop-shadow(0 0 0.5rem #ffc400) drop-shadow(0 0 1.2rem rgba(255, 196, 0, 0.7))

// Overshoot then settle: the star arrives from above at 1.6× and snaps back.
// The cubic-bezier is what makes it feel like it *lands* rather than fades in.
.star-pop-enter-active
  transition: transform 420ms cubic-bezier(0.18, 1.6, 0.4, 1), opacity 160ms ease-out

.star-pop-enter-from
  transform: scale(1.9) translateY(-22%) rotate(-18deg)
  opacity: 0

@media (prefers-reduced-motion: reduce)
  .star-pop-enter-active
    transition: opacity 200ms ease-out
  .star-pop-enter-from
    transform: none
</style>
