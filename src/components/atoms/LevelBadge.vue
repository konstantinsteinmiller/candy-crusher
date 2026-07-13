<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { registerChordTap } from '@/use/useVConsole'

// GDD 3.1: the level title sits in the top-right in a blocky digital sci-fi
// face. It also carries the vConsole tap-chord (N taps in 60s) that the rest of
// the platform tooling expects to live on the HUD's stage badge.

withDefaults(
  defineProps<{ level: number; isDaily?: boolean; isEndless?: boolean }>(),
  { isDaily: false, isEndless: false }
)

const { t } = useI18n()
</script>

<template lang="pug">
  div.level-badge.pointer-events-auto.select-none.rounded-lg.font-black.uppercase.game-text(
    class="px-2 py-1 sm:px-3 sm:py-1.5 text-sm sm:text-xl tracking-widest"
    @pointerdown="registerChordTap"
    @touchstart="registerChordTap"
    @click="registerChordTap"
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
</style>
