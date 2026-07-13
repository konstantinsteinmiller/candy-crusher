<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import FModal from '@/components/molecules/FModal.vue'
import useCandyProgress, { starsFor } from '@/use/useCandyProgress'
import { getLevel, totalQuota, levelColors, COLOR_HEX, HANDCRAFTED_COUNT } from '@/use/useCandyLevels'
import useSounds from '@/use/useSound'
import StarChestRow from '@/components/organisms/StarChestRow.vue'

// Level select.
//
// Stars were being collected and then having nowhere to live: a 1-star clear
// felt final, because there was no way back to the level. This is the screen
// that turns them into a goal — you can see every level you've beaten, see the
// ones you only scraped, and go back for the third star.
//
// Replaying an old level deliberately does NOT touch the campaign frontier (see
// `useCandyProgress.recordClear`, which only advances when you clear the level
// you're actually ON). Going back to 3-star level 3 while you're up at level 18
// must never drag your progress back to level 4.

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void
  (e: 'select', levelId: number): void
  (e: 'coins-awarded', sourceEl: HTMLElement): void
}>()

const { t } = useI18n()
const { playSound } = useSounds()
const progress = useCandyProgress()

interface Card {
  id: number
  stars: number
  locked: boolean
  isCurrent: boolean
  /** The colours this level asks for — a tiny at-a-glance preview of its shape. */
  colors: string[]
  catches: number
}

// Always show the whole 24-level handcrafted campaign, even to a brand-new
// player: seeing the road ahead is most of the reason a level map works at all.
// Past that, only levels the player has actually unlocked exist as cards.
const cards = computed<Card[]>(() => {
  const count = Math.max(progress.maxLevel.value, HANDCRAFTED_COUNT)
  return Array.from({ length: count }, (_, i) => {
    const id = i + 1
    const def = getLevel(id)
    return {
      id,
      stars: starsFor(id),
      locked: id > progress.maxLevel.value,
      isCurrent: id === progress.level.value,
      colors: levelColors(def).map((c) => COLOR_HEX[c].core),
      catches: totalQuota(def)
    }
  })
})

const gridRef = ref<HTMLElement | null>(null)

// Scroll the player's current level into view when the modal opens. With 24+
// cards the one you actually want is usually below the fold, and a grid that
// opens at level 1 every time makes you hunt for yourself.
watch(() => props.modelValue, async (open) => {
  if (!open) return
  await nextTick()
  const el = gridRef.value?.querySelector('.is-current') as HTMLElement | null
  el?.scrollIntoView({ block: 'center', behavior: 'auto' })
})

const pick = (card: Card): void => {
  if (card.locked) {
    playSound('miss', 0.03)   // a small "nope" — better than a dead tap
    return
  }
  playSound('star', 0.05)
  emit('select', card.id)
  emit('update:modelValue', false)
}
</script>

<template lang="pug">
  FModal(
    :model-value="modelValue"
    :title="t('levelSelect.title')"
    @update:model-value="emit('update:modelValue', $event)"
  )
    div.flex.flex-col.items-center(class="gap-3")
      //- Total stars — the headline meta number this screen exists to grow.
      div.flex.items-center.justify-center.gap-2
        svg(viewBox="0 0 24 24" class="w-5 h-5" fill="none")
          path(
            d="M12 2.5l2.9 5.9 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5L2.5 9.3l6.6-.9z"
            fill="#ffd23c" stroke="#fff2c9" stroke-width="1.1" stroke-linejoin="round"
          )
        span.font-black.game-text(class="text-[#ffd23c] text-lg") {{ progress.totalStars.value }}
        span.game-text.opacity-60(class="text-xs") {{ t('levelSelect.starsCollected') }}

      //- The star SINK, right next to the star count it's asking you to grow.
      //- Anywhere else and the player would have to already know it exists.
      StarChestRow(@coins-awarded="(el) => emit('coins-awarded', el)")

      div.game-text.opacity-70(class="text-xs sm:text-sm px-2") {{ t('levelSelect.subtitle') }}

      div.grid.w-full(
        ref="gridRef"
        class="grid-cols-4 sm:grid-cols-5 gap-2 sm:gap-3 px-1 pb-2"
      )
        button.level-card.relative.flex.flex-col.items-center.justify-center.rounded-xl(
          v-for="card in cards"
          :key="card.id"
          class="py-2 px-1 gap-1"
          :class="{ 'is-locked': card.locked, 'is-current': card.isCurrent, 'is-perfect': card.stars === 3 }"
          :disabled="card.locked"
          :aria-label="`${t('hud.level')} ${card.id}`"
          @click="pick(card)"
        )
          //- Locked: just a padlock. No level number — an unreachable number is
          //- a tease, a padlock is information.
          svg(
            v-if="card.locked"
            viewBox="0 0 24 24"
            class="w-5 h-5 opacity-50"
            fill="none" stroke="#8a94a6" stroke-width="2" stroke-linecap="round"
          )
            rect(x="5" y="11" width="14" height="9" rx="2")
            path(d="M8 11V8a4 4 0 0 1 8 0v3")

          template(v-else)
            span.font-black.game-text.leading-none(class="text-base sm:text-xl") {{ card.id }}

            //- Star row. Empty sockets stay visible so a 1-star clear SHOWS you
            //- the two you left behind — that's the whole hook of this screen.
            div.flex.items-center.justify-center(class="gap-0.5")
              svg(
                v-for="s in 3"
                :key="s"
                viewBox="0 0 24 24"
                class="w-2.5 h-2.5 sm:w-3 sm:h-3"
                fill="none"
              )
                path(
                  d="M12 2.5l2.9 5.9 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5L2.5 9.3l6.6-.9z"
                  :fill="s <= card.stars ? '#ffd23c' : 'rgba(255,255,255,0.10)'"
                  :stroke="s <= card.stars ? '#fff2c9' : 'rgba(255,255,255,0.25)'"
                  stroke-width="1.2"
                  stroke-linejoin="round"
                )

            //- The colours this level throws at you — a one-glance read of how
            //- busy it is, without opening it.
            div.flex.items-center.justify-center(class="gap-0.5")
              span.rounded-full(
                v-for="(c, i) in card.colors"
                :key="i"
                class="w-1.5 h-1.5"
                :style="{ background: c, boxShadow: `0 0 0.25rem ${c}` }"
              )
</template>

<style scoped lang="sass">
.level-card
  color: #eaf6ff
  border: 2px solid rgba(60, 201, 255, 0.35)
  background: linear-gradient(180deg, rgba(22, 40, 78, 0.95), rgba(12, 22, 46, 0.95))
  box-shadow: 0 0.15rem 0 rgba(0, 0, 0, 0.45)
  transition: transform 120ms ease-out, box-shadow 120ms ease-out, border-color 120ms ease-out
  cursor: pointer

  &:not(:disabled):hover
    transform: translateY(-2px)
    border-color: rgba(60, 201, 255, 0.8)

  &:not(:disabled):active
    transform: translateY(1px) scale(0.96)

.level-card.is-current
  border-color: #3cff8f
  box-shadow: 0 0 0.5rem rgba(60, 255, 143, 0.7), 0 0.15rem 0 rgba(0, 0, 0, 0.45)

// A fully-starred level recedes a little: the eye should land on the ones that
// still owe you a star, because those are the ones worth replaying.
.level-card.is-perfect
  border-color: rgba(255, 210, 60, 0.55)

.level-card.is-locked
  border-color: rgba(255, 255, 255, 0.10)
  background: rgba(10, 16, 32, 0.8)
  box-shadow: none
  cursor: not-allowed
  opacity: 0.65
</style>
