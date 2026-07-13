<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import useDailyChallenge from '@/use/useDailyChallenge'

// One level a day, the same one for everybody on Earth. The badge is the whole
// point of the button: an unplayed daily has to nag, and a played one has to
// tell you when the next one lands — otherwise there's no reason to come back
// tomorrow.

const emit = defineEmits<{ (e: 'play'): void }>()

const { t } = useI18n()
const { isDailyDone, dailyStars, msUntilTomorrow } = useDailyChallenge()

// Ticks once a minute — a per-second countdown on a multi-hour timer is just
// battery drain the player never looks at.
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | null = null
onMounted(() => { timer = setInterval(() => { now.value = Date.now() }, 60_000) })
onUnmounted(() => { if (timer) clearInterval(timer) })

const countdown = computed(() => {
  void now.value                       // re-evaluate on the tick
  const ms = msUntilTomorrow()
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  return h > 0 ? `${h}h` : `${m}m`
})
</script>

<template lang="pug">
  button.daily-btn(
    class="cursor-pointer pointer-events-auto active:scale-95 transition-transform scale-80 sm:scale-100"
    :class="{ 'is-done': isDailyDone, 'pulse-new': !isDailyDone }"
    :aria-label="t('daily.title')"
    :disabled="isDailyDone"
    @click="!isDailyDone && emit('play')"
  )
    div.relative
      div.absolute.inset-0.translate-y-1.rounded-lg(class="bg-[#7a1250]")
      div.relative.rounded-lg.border-2.flex.items-center.justify-center.p-2(
        class="bg-gradient-to-b from-[#ff6be0] to-[#c41d8f] border-[#0f1a30]"
      )
        //- A flame — "today's event", distinct from every other glyph in the row.
        svg(viewBox="0 0 24 24" class="w-7 h-7" fill="none" stroke="white" stroke-width="2" stroke-linejoin="round")
          path(d="M12 3c.6 3-1.6 4.2-2.8 5.7C7.7 10.5 7 12 7 13.8A5 5 0 0 0 12 19a5 5 0 0 0 5-5.2c0-2.6-1.4-4-2.7-5.4C13 7 12.4 5.2 12 3Z")
          path(d="M12 19a2.4 2.4 0 0 0 2.4-2.5c0-1.6-1.4-2.2-2.4-3.5-1 1.3-2.4 1.9-2.4 3.5A2.4 2.4 0 0 0 12 19Z" fill="white" stroke="none" opacity="0.65")

      //- Not played → a loud "!". Played → when the next one arrives.
      div.absolute.top-0.right-0.rounded-full.border-2.border-white.text-white.font-black.game-text.flex.items-center.justify-center(
        v-if="!isDailyDone"
        class="-translate-y-1 translate-x-1 w-4 h-4 text-[10px] bg-red-500"
      ) !
      div.absolute.rounded-full.border.border-white.font-black.game-text.flex.items-center.justify-center.whitespace-nowrap(
        v-else
        class="-bottom-2 left-1/2 -translate-x-1/2 px-1 h-3.5 text-[9px] bg-[#0f1a30] text-[#8ad0ff]"
      ) {{ countdown }}

  //- Stars earned on today's run, once it's been played.
  div.flex.items-center.justify-center.pointer-events-none(
    v-if="isDailyDone && dailyStars > 0"
    class="gap-0.5 -mt-1"
  )
    svg(v-for="s in dailyStars" :key="s" viewBox="0 0 24 24" class="w-2.5 h-2.5" fill="none")
      path(d="M12 2.5l2.9 5.9 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5L2.5 9.3l6.6-.9z" fill="#ffd23c" stroke="#fff2c9" stroke-width="1.2")
</template>

<style scoped lang="sass">
.daily-btn.is-done
  filter: saturate(0.35) brightness(0.75)
  cursor: not-allowed

.pulse-new
  animation: daily-pulse 1.6s ease-in-out infinite

@keyframes daily-pulse
  0%, 100%
    filter: drop-shadow(0 0 0 rgba(255, 61, 240, 0))
  50%
    filter: drop-shadow(0 0 9px rgba(255, 61, 240, 0.8))

@media (prefers-reduced-motion: reduce)
  .pulse-new
    animation: none
</style>
