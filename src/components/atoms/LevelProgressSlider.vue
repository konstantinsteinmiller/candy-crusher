<script setup lang="ts">
import { computed } from 'vue'

// GDD 3.2: "a bottom slider indicator representing stage progression length".
// The fill is the fraction of the level's total quota already caught; the head
// carries a bright travelling glow so progress registers peripherally while the
// player's eyes are on the falling items.

const props = defineProps<{ progress: number }>()

const pct = computed(() => `${Math.max(0, Math.min(1, props.progress)) * 100}%`)
</script>

<template lang="pug">
  div.progress-slider.relative.w-full.rounded-full.overflow-hidden(class="h-1.5 sm:h-2")
    div.progress-fill.absolute.inset-y-0.left-0.rounded-full(:style="{ width: pct }")
    div.progress-head.absolute.rounded-full(
      v-show="progress > 0.01 && progress < 0.999"
      :style="{ left: pct }"
    )
</template>

<style scoped lang="sass">
.progress-slider
  background: rgba(10, 18, 40, 0.85)
  border: 1px solid rgba(60, 201, 255, 0.35)
  box-shadow: inset 0 0 0.5rem rgba(0, 0, 0, 0.6)

.progress-fill
  background: linear-gradient(90deg, #3cc9ff, #3cff8f)
  box-shadow: 0 0 0.5rem rgba(60, 255, 143, 0.8)
  transition: width 280ms cubic-bezier(0.22, 1, 0.36, 1)

.progress-head
  top: 50%
  width: 0.55rem
  height: 0.55rem
  margin-left: -0.275rem
  margin-top: -0.275rem
  background: #ffffff
  box-shadow: 0 0 0.4rem #3cff8f, 0 0 1rem rgba(60, 255, 143, 0.9)
  transition: left 280ms cubic-bezier(0.22, 1, 0.36, 1)
</style>
