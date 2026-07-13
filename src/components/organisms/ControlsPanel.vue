<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { mobileCheck } from '@/utils/function'
import { isShortViewport } from '@/use/useUser'

// The control legend. Shown on LEVEL 1 ONLY — a permanent legend is clutter, and
// a player who has cleared level 1 has demonstrably learned the controls.
//
// Each key cap lights up green while its key is actually held, so the panel
// doubles as live input feedback: a player who presses D and sees the D cap
// flash has *confirmed* the mapping rather than just read it. That is worth far
// more than the text next to it.
//
// `pressed` holds cap ids, not raw key names — one action can have several caps
// (turn right is Space / ↑ / W / left-click) and each lights independently.

const props = defineProps<{ pressed: Set<string> }>()

const { t } = useI18n()

interface Row { action: string; caps: Array<{ id: string; label: string }> }

// Touch has no keyboard, so showing key caps to a phone player is noise. They
// get the gesture legend instead.
const isTouch = mobileCheck()

const rows = computed<Row[]>(() => isTouch
  ? [
      { action: t('controls.moveLane'), caps: [{ id: 'swipe', label: t('controls.swipe') }] },
      { action: t('controls.turnRight'), caps: [{ id: 'lmb', label: t('controls.tap') }] }
    ]
  : [
      {
        action: t('controls.moveLeft'),
        caps: [{ id: 'a', label: 'A' }, { id: 'arrowleft', label: '←' }]
      },
      {
        action: t('controls.moveRight'),
        caps: [{ id: 'd', label: 'D' }, { id: 'arrowright', label: '→' }]
      },
      {
        action: t('controls.turnRight'),
        caps: [
          { id: 'space', label: t('controls.space') },
          { id: 'arrowup', label: '↑' },
          { id: 'w', label: 'W' },
          { id: 'lmb', label: t('controls.lmb') }
        ]
      },
      {
        action: t('controls.turnLeft'),
        caps: [
          { id: 'arrowdown', label: '↓' },
          { id: 's', label: 'S' },
          { id: 'rmb', label: t('controls.rmb') }
        ]
      }
    ]
)

const isLit = (id: string): boolean => props.pressed.has(id)
</script>

<template lang="pug">
  div.controls-panel.rounded-xl.pointer-events-none(
    :class="isShortViewport ? 'px-2.5 py-1.5' : 'px-3 py-2 sm:px-4 sm:py-3'"
  )
    div.uppercase.game-text.tracking-widest.text-center.opacity-60(
      class="text-[#3cc9ff] mb-1"
      :class="isShortViewport ? 'text-[0.55rem]' : 'text-[0.6rem] sm:text-xs'"
    ) {{ t('controls.title') }}

    div.flex.flex-col(:class="isShortViewport ? 'gap-1' : 'gap-1 sm:gap-1.5'")
      div.flex.items-center.justify-between(
        v-for="row in rows"
        :key="row.action"
        :class="isShortViewport ? 'gap-2' : 'gap-3 sm:gap-5'"
      )
        span.game-text.text-white.opacity-80.whitespace-nowrap(
          :class="isShortViewport ? 'text-[0.6rem]' : 'text-[0.65rem] sm:text-sm'"
        ) {{ row.action }}

        div.flex.items-center(:class="isShortViewport ? 'gap-1' : 'gap-1 sm:gap-1.5'")
          span.keycap.game-text.rounded(
            v-for="cap in row.caps"
            :key="cap.id"
            :class="[\
              isShortViewport ? 'text-[0.55rem] px-1 py-0.5' : 'text-[0.6rem] sm:text-xs px-1.5 py-0.5 sm:px-2 sm:py-1',\
              { 'is-lit': isLit(cap.id) }\
            ]"
          ) {{ cap.label }}
</template>

<style scoped lang="sass">
.controls-panel
  background: linear-gradient(180deg, rgba(10, 18, 42, 0.82), rgba(6, 10, 26, 0.82))
  border: 1px solid rgba(60, 201, 255, 0.3)
  box-shadow: 0 0 0.6rem rgba(60, 201, 255, 0.18)
  backdrop-filter: blur(3px)

.keycap
  min-width: 1.5rem
  text-align: center
  font-weight: 900
  color: #cfe6ff
  border: 1px solid rgba(140, 190, 230, 0.45)
  background: linear-gradient(180deg, rgba(40, 60, 100, 0.7), rgba(18, 28, 52, 0.7))
  // Under the finger the cap has to react NOW. 60ms out, and a slow 260ms decay
  // so a quick tap still leaves a visible afterglow instead of a flicker you
  // can't be sure you saw.
  transition: color 60ms ease-out, border-color 60ms ease-out, background 60ms ease-out, box-shadow 260ms ease-out, transform 60ms ease-out

  &.is-lit
    color: #06170e
    border-color: #3cff8f
    background: linear-gradient(180deg, #6bffab, #14d96a)
    box-shadow: 0 0 0.35rem #00ff9d, 0 0 1rem rgba(0, 255, 157, 0.75)
    transform: translateY(1px) scale(1.06)
</style>
