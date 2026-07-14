import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/i18n/locales/en'

// The HUD's level badge is a door to the level grid, and the pause menu can
// surrender a run. Both are new affordances on elements that already existed, so
// what needs pinning is mostly what they must NOT do.

vi.mock('@/use/useSound', () => ({
  default: () => ({ playSound: vi.fn(), playRandomVariant: vi.fn(), playLoop: vi.fn() }),
  useMusic: () => ({}),
  forceStopMusic: vi.fn(),
  setMusicRate: vi.fn()
}))

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
const withI18n = { global: { plugins: [i18n] } }

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
  // FModal teleports to <body> and the node outlives the wrapper, so a stale
  // modal from the previous test would otherwise answer the next one's query.
  document.body.innerHTML = ''
})

describe('level badge', () => {
  const mountBadge = async (props: Record<string, unknown> = {}) => {
    const { default: LevelBadge } = await import('@/components/atoms/LevelBadge.vue')
    return mount(LevelBadge, { props: { level: 7, ...props }, ...withI18n })
  }

  it('is a real button, and asks to change level when pressed', async () => {
    const w = await mountBadge()
    expect(w.find('button.level-badge').exists()).toBe(true)
    await w.find('.level-badge').trigger('click')
    expect(w.emitted('select')).toHaveLength(1)
  })

  it('is reachable by assistive tech and on hover', async () => {
    const w = await mountBadge()
    expect(w.find('.level-badge').attributes('aria-label')).toBe(en.hud.changeLevel)
    expect(w.find('.level-badge').attributes('title')).toBe(en.hud.changeLevel)
  })

  it('still opens the grid from the Daily and from Endless', async () => {
    // These modes have no level number of their own, but the badge is the way
    // OUT of them — if it went inert here the player would be stranded.
    for (const mode of ['isDaily', 'isEndless']) {
      const w = await mountBadge({ [mode]: true })
      await w.find('.level-badge').trigger('click')
      expect(w.emitted('select')).toHaveLength(1)
    }
  })

  it('no longer carries the vConsole chord', () => {
    // The chord needs 20 taps in 60s, but the first tap now opens a modal that
    // covers the badge — so it moved to the wallet. If it ever comes back here,
    // it is silently dead on the only platform it arms on (mobile portrait).
    expect(readFileSync('src/components/atoms/LevelBadge.vue', 'utf8')).not.toContain('registerChordTap')
    expect(readFileSync('src/components/organisms/CoinBadge.vue', 'utf8')).toContain('registerChordTap')
  })
})

describe('level select button', () => {
  const mountBtn = async () => {
    const { default: LevelSelectButton } = await import('@/components/organisms/LevelSelectButton.vue')
    return mount(LevelSelectButton, withI18n)
  }

  it('is reachable on a brand-new save', async () => {
    // It used to hide until you had beaten level 1. But it is the ONLY door to
    // the level map, the star chests and the star total — hiding it meant a new
    // player could not find the level map at all.
    const w = await mountBtn()
    expect(w.find('.level-select-btn').exists()).toBe(true)

    await w.find('.level-select-btn').trigger('click')
    expect(w.emitted('open')).toHaveLength(1)
  })

  it('shows the star total in white, not a black blob', async () => {
    // `.game-text` outlines every glyph in black; a near-black number inside a
    // black outline is unreadable at 10px.
    const src = readFileSync('src/components/organisms/LevelSelectButton.vue', 'utf8')
    const badge = src.slice(src.indexOf('Total stars'), src.indexOf('openable star chest'))
    expect(badge).toContain('text-white')
    expect(badge).not.toContain('#3a2a00')
  })
})

describe('surrender', () => {
  const scene = () => readFileSync('src/views/CandyScene.vue', 'utf8')

  it('is a HUD button beside the level badge, not a pause-menu entry', async () => {
    // One tap to quit, not two. The pause menu must not carry it any more.
    const options = readFileSync('src/components/organisms/OptionsModal.vue', 'utf8')
    expect(options).not.toContain('surrender')

    expect(scene()).toContain('button.surrender-btn')
    expect(scene()).toContain('IconFlag')
  })

  it('only exists while a run is in progress', () => {
    // On the idle screen there is nothing to give up, so the button would do
    // nothing — and a dead control in the HUD is worse than no control.
    const btn = scene().slice(scene().indexOf('button.surrender-btn'))
    expect(btn.slice(0, 400)).toContain("v-if=\"phase === 'playing'\"")
  })

  it('is a flag glyph with an accessible name', () => {
    const btn = scene().slice(scene().indexOf('button.surrender-btn'), scene().indexOf('LevelBadge('))
    expect(btn).toContain(":aria-label=\"t('options.surrender')\"")
  })

  it('does not feed the rubber-band assist', () => {
    // A fail slows the clock (down to 60%). If a surrender counted as one, anyone
    // could tap the flag three times to buy themselves permanent slow-motion.
    const fn = scene().slice(scene().indexOf('const handleSurrender'))
    expect(fn.slice(0, 600)).not.toContain('recordFail')
  })
})
