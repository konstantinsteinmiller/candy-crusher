import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'

// Roadmap #18 — the post-clear "2× COINS" rewarded placement.
//
// The button lives on the highest-intent screen in the session, so the failure
// that matters is not "it doesn't pay" — it is offering a reward that cannot
// actually be served. That can't be caught locally by clicking around (no ad
// provider ever fills in dev), so it is pinned here instead.

const isRewardedReady = ref(true)
vi.mock('@/use/useAds', () => ({ isRewardedReady }))

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })

const mountModal = async (over: Record<string, unknown> = {}) => {
  const { default: LevelCompleteModal } = await import('@/components/organisms/LevelCompleteModal.vue')
  return mount(LevelCompleteModal, {
    props: { level: 5, stars: 3, score: 955, coins: 132, isPerfect: true, busy: false, doubled: false, ...over },
    global: { plugins: [i18n] }
  })
}

beforeEach(() => {
  isRewardedReady.value = true
  vi.resetModules()
})

describe('post-clear 2× coins', () => {
  it('is offered when a rewarded ad can actually be served', async () => {
    const w = await mountModal()
    expect(w.find('.double-btn').exists()).toBe(true)
    expect(w.find('.double-btn').text()).toContain('2×')
  })

  it('is hidden — not merely disabled — when no ad can fill', async () => {
    // A tappable button that silently does nothing is worse than no button: it
    // spends the player's trust at the exact moment they chose to engage.
    isRewardedReady.value = false
    const w = await mountModal()
    expect(w.find('.double-btn').exists()).toBe(false)
  })

  it('asks the scene to run the ad rather than paying out itself', async () => {
    const w = await mountModal()
    await w.find('.double-btn').trigger('click')
    // The coins must be granted AFTER the ad reports success, which only the
    // scene can know — a modal that paid on click would pay on a closed ad too.
    expect(w.emitted('double')).toHaveLength(1)
  })

  it('cannot be taken twice for the same clear', async () => {
    const w = await mountModal({ doubled: true })
    expect(w.find('.double-btn').exists()).toBe(false)
    // …and it says so, instead of just vanishing and looking like a glitch.
    expect(w.text()).toContain(en.result.doubled)
  })

  it('does not let a double-tap queue two ads while one is in flight', async () => {
    const w = await mountModal({ busy: true })
    expect(w.find('.double-btn').attributes('disabled')).toBeDefined()
  })
})
