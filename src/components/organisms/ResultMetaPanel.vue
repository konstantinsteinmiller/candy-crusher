<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import useBattlePass, { BP_XP_PER_STAGE } from '@/use/useBattlePass'
import useMissions from '@/use/useMissions'
import useAchievements from '@/use/useAchievements'
import { isShortViewport } from '@/use/useUser'

// The meta, surfaced ON the result screen.
//
// The chest, missions, battle pass and achievements all lived on the idle
// overlay — which players blow straight past by tapping Next. Most never found
// out they existed, so the entire meta loop was invisible to the people it was
// built for.
//
// This shows, at the exact moment they just earned progress toward all three:
// the battle-pass bar actually filling, how many missions they just completed,
// and any achievement that just came due. It is not a menu — it is a receipt.

const { t } = useI18n()
const bp = useBattlePass()
const { missions } = useMissions()
const { pendingCount: achievementsDue } = useAchievements()

/** Progress through the CURRENT battle-pass stage, 0..1. */
const xpIntoStage = computed(() => bp.currentXp.value % BP_XP_PER_STAGE)
const xpPct = computed(() => Math.round((xpIntoStage.value / BP_XP_PER_STAGE) * 100))

/** Missions finished but not yet claimed — the ones this run may have completed. */
const missionsDone = computed(
  () => missions.value.filter((m) => !m.claimed && m.progress >= m.target).length
)

/** Nothing to say? Then say nothing. An empty panel on the result screen is
 *  just a slower path to the Next button. */
const hasAnything = computed(
  () => missionsDone.value > 0 || achievementsDue.value > 0 || xpIntoStage.value > 0
)
</script>

<template lang="pug">
  div.result-meta.w-full.flex.flex-col(
    v-if="hasAnything"
    :class="isShortViewport ? 'gap-1' : 'gap-1.5'"
  )
    //- Battle-pass XP bar — the one that just moved.
    div.flex.flex-col(class="gap-0.5")
      div.flex.items-center.justify-between
        span.uppercase.game-text.opacity-60(class="text-[0.6rem] sm:text-xs tracking-widest") {{ t('battlePass.title') }}
        span.font-black.game-text.tabular-nums(class="text-[0.6rem] sm:text-xs text-[#c46bff]") {{ xpIntoStage }} / {{ BP_XP_PER_STAGE }} XP
      div.xp-rail.relative.w-full.rounded-full.overflow-hidden(class="h-1.5")
        div.xp-fill.absolute.inset-y-0.left-0.rounded-full(:style="{ width: `${xpPct}%` }")

    //- What just came due. Both of these are CLAIMS the player is owed — saying
    //- so here is what turns the meta from a menu into a reason to open one.
    div.flex.items-center.justify-center.flex-wrap(class="gap-1.5 mt-0.5")
      div.pill.flex.items-center.rounded-full(
        v-if="missionsDone > 0"
        class="gap-1 px-2 py-0.5 is-mission"
      )
        svg(viewBox="0 0 24 24" class="w-3 h-3" fill="none" stroke="#3cff8f" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round")
          path(d="M4 12.5l5 5L20 6.5")
        span.font-black.game-text(class="text-[0.6rem] sm:text-xs") {{ t('result.missionsDone', { n: missionsDone }) }}

      div.pill.flex.items-center.rounded-full(
        v-if="achievementsDue > 0"
        class="gap-1 px-2 py-0.5 is-achievement"
      )
        svg(viewBox="0 0 24 24" class="w-3 h-3" fill="none" stroke="#ffd23c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round")
          path(d="M7 4h10v3a5 5 0 01-10 0z")
          path(d="M9 20h6l-1-4h-4z")
        span.font-black.game-text(class="text-[0.6rem] sm:text-xs") {{ t('result.achievementsDue', { n: achievementsDue }) }}
</template>

<style scoped lang="sass">
.result-meta
  color: #eaf6ff

.xp-rail
  background: rgba(0, 0, 0, 0.5)
  border: 1px solid rgba(196, 107, 255, 0.3)

.xp-fill
  background: linear-gradient(90deg, #7a1ed6, #c46bff)
  box-shadow: 0 0 0.5rem rgba(196, 107, 255, 0.8)
  transition: width 700ms cubic-bezier(0.22, 1, 0.36, 1)

.pill
  border: 1px solid rgba(255, 255, 255, 0.18)
  background: rgba(255, 255, 255, 0.06)

.pill.is-mission
  border-color: rgba(60, 255, 143, 0.5)
  color: #3cff8f

.pill.is-achievement
  border-color: rgba(255, 210, 60, 0.5)
  color: #ffd23c
</style>
