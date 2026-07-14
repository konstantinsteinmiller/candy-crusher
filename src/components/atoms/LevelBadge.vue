<script setup lang="ts">
import { useI18n } from 'vue-i18n'

// GDD 3.1: the level title sits in the top-right in a blocky digital sci-fi face.
//
// It is also the door to the level grid — the number telling you WHERE you are is
// the most natural thing to press when you want to be somewhere else, and players
// reach for it long before they find the grid button buried in the idle overlay.
//
// The vConsole tap-chord used to live here. It now lives on the wallet badge: a
// tap opens a modal that covers this element, so the chord could never reach its
// 20-tap threshold from here again.

withDefaults(
  defineProps<{ level: number; isDaily?: boolean; isEndless?: boolean }>(),
  { isDaily: false, isEndless: false }
)

defineEmits<{ (e: 'select'): void }>()

const { t } = useI18n()
</script>

<template lang="pug">
  button.level-badge.pointer-events-auto.select-none.cursor-pointer.rounded-lg.font-black.uppercase.game-text(
    class="px-2 py-1 sm:px-3 sm:py-1.5 text-sm sm:text-xl tracking-widest active:scale-95 transition-transform"
    :aria-label="t('hud.changeLevel')"
    :title="t('hud.changeLevel')"
    @click="$emit('select')"
  )
    template(v-if="isEndless")
      span(class="text-[#5affc8]") {{ t('endless.badge') }}
    template(v-else-if="isDaily")
      span(class="text-[#ff6be0]") {{ t('daily.badge') }}
    template(v-else)
      span.opacity-70 {{ t('hud.level') }}
      span.ml-1(class="text-[#3cc9ff]") {{ level }}
</template>

<style scoped lang="sass">
.level-badge
  color: #eaf6ff
  border: 2px solid rgba(60, 201, 255, 0.65)
  background: linear-gradient(180deg, rgba(10, 20, 48, 0.9), rgba(6, 12, 30, 0.9))
  box-shadow: 0 0 0.4rem rgba(60, 201, 255, 0.55), inset 0 0 0.6rem rgba(60, 201, 255, 0.2)
  text-shadow: 0 0 0.5rem rgba(60, 201, 255, 0.8)
  transition: border-color 140ms ease-out, box-shadow 140ms ease-out

  &:hover
    border-color: rgba(60, 201, 255, 1)
    box-shadow: 0 0 0.7rem rgba(60, 201, 255, 0.85), inset 0 0 0.6rem rgba(60, 201, 255, 0.3)
</style>
