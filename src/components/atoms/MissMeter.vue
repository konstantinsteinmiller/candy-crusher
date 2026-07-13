<script setup lang="ts">
import { computed } from 'vue'

// The miss budget. The GDD has no lose state; one was added so a level has
// stakes (the playbook's "impossible to lose = 0 fun" rule) and so there is a
// natural home for the rewarded-continue placement.
//
// Pips drain right-to-left and the last one pulses, so the player feels the
// pressure building before they actually fail.

const props = defineProps<{
  max: number
  left: number
}>()

const pips = computed(() =>
  Array.from({ length: props.max }, (_, i) => ({
    // Pips are consumed from the right, so index < left means "still have it".
    alive: i < props.left,
    critical: i === 0 && props.left === 1
  }))
)
</script>

<template lang="pug">
  div.miss-meter.flex.items-center(class="gap-1 sm:gap-1.5")
    span.miss-pip.rounded-full(
      v-for="(pip, i) in pips"
      :key="i"
      class="w-2 h-2 sm:w-3 sm:h-3"
      :class="{ 'is-dead': !pip.alive, 'is-critical': pip.critical }"
    )
</template>

<style scoped lang="sass">
.miss-pip
  background: #3cff8f
  box-shadow: 0 0 0.35rem #00ff9d, 0 0 0.75rem rgba(0, 255, 157, 0.6)
  transition: background 200ms ease-out, box-shadow 200ms ease-out, opacity 200ms ease-out

  &.is-dead
    background: #2a3350
    box-shadow: none
    opacity: 0.5

  &.is-critical
    background: #ff2d55
    box-shadow: 0 0 0.4rem #ff2d55, 0 0 1rem rgba(255, 45, 85, 0.8)
    animation: miss-critical 620ms ease-in-out infinite

@keyframes miss-critical
  0%, 100%
    transform: scale(1)
    opacity: 1
  50%
    transform: scale(1.35)
    opacity: 0.65

// Respect a reduced-motion preference — the colour change alone still conveys
// the critical state.
@media (prefers-reduced-motion: reduce)
  .miss-pip.is-critical
    animation: none
</style>
