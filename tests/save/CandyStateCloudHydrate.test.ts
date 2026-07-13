import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

// ─── Cloud → composable hydrate (CrazyGames cloud-only mode) ────────────────
//
// Proves the load-side wiring: the whole game state lives in the single
// `candy_state` blob (an allowlisted payload key), so the
// CrazyGamesStrategy mirrors it verbatim to `sdk.data`. On boot,
// `reloadCandyState()` is wired into the `saveDataVersion` bump inside
// useSaveStatus, so every `watch(saveDataVersion)` consumer (coins, stage,
// upgrades, battle pass) sees the freshly-hydrated blob instead of the empty
// pre-hydrate snapshot.

const MANIFEST_KEY = '__save_internal__crazy_keys'
const STATE_KEY = 'candy_state'

const makeFakeData = (seed: Record<string, string> = {}) => {
  const store = new Map<string, string>(Object.entries(seed))
  return {
    store,
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => { store.set(key, value) }),
    removeItem: vi.fn(async (key: string) => { store.delete(key) })
  }
}

const flush = async () => { await nextTick(); await nextTick() }

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})

/** A CG-cloud snapshot whose `candy_state` blob carries a full set of
 *  persisted properties, plus the meta blob the merge resolver needs to pick
 *  remote over an empty local. */
const seededCloud = async () => {
  const { META_KEY } = await import('@/utils/save/SaveMergePolicy')
  const cloudBlob = {
    candy_stars: { 1: 3, 2: 3, 3: 2, 4: 2 },
    candy_coins: 500,
    candy_level: 5,
    candy_max_level: 5,
    spinner_battle_pass: {
      xp: 40,
      unlockedStages: 3,
      claimedStages: [1, 2],
      seasonStartedAt: null
    },
    spinner_user_sound_volume: 0.4
  }
  const meta = {
    savedAt: '2026-05-19T00:00:00.000Z',
    progressScore: 5 * 500 + 5 * 150,
    schemaVersion: 1,
    maxStage: 5
  }
  return makeFakeData({
    [MANIFEST_KEY]: JSON.stringify([STATE_KEY, META_KEY]),
    [STATE_KEY]: JSON.stringify(cloudBlob),
    [META_KEY]: JSON.stringify(meta)
  })
}

const bootCloudOnly = async (data: ReturnType<typeof makeFakeData>) => {
  const { SaveManager } = await import('@/utils/save/SaveManager')
  const { CrazyGamesStrategy } = await import('@/utils/save/CrazyGamesStrategy')
  const { installSaveStatus } = await import('@/use/useSaveStatus')
  const manager = new SaveManager(
    new CrazyGamesStrategy(() => data),
    window.localStorage,
    { blob: { persistToRaw: false } }
  )
  installSaveStatus(manager)
  await manager.init()
  await flush()
  return manager
}

describe('candy_state cloud hydrate → composable refresh', () => {
  it('loads the cloud star ratings into useCandyProgress after boot', async () => {
    const prog = await import('@/use/useCandyProgress')
    expect(prog.starsFor(1)).toBe(0)

    await bootCloudOnly(await seededCloud())

    expect(prog.starsFor(1)).toBe(3)
    expect(prog.starsFor(3)).toBe(2)
  })

  it('refreshes every saveDataVersion-backed property from the cloud blob', async () => {
    const prog = await import('@/use/useCandyProgress')
    const { default: useCandyConfig } = await import('@/use/useCandyConfig')
    const { default: useBattlePass } = await import('@/use/useBattlePass')

    const cfg = useCandyConfig()
    const bp = useBattlePass()
    const progApi = prog.default()

    await bootCloudOnly(await seededCloud())

    expect(prog.starsFor(1)).toBe(3)
    expect(cfg.coins.value).toBe(500)
    expect(progApi.level.value).toBe(5)
    expect(progApi.maxLevel.value).toBe(5)
    // 3 + 3 + 2 + 2 — the headline meta number the HUD shows.
    expect(progApi.totalStars.value).toBe(10)
    expect(bp.unlockedStages.value).toBe(3)
    expect(bp.currentXp.value).toBe(40)
  })

  it('refreshes refs on a post-boot recovery hydrate (background retry path)', async () => {
    const prog = await import('@/use/useCandyProgress')
    const data = makeFakeData()
    const manager = await bootCloudOnly(data)
    expect(prog.starsFor(1)).toBe(0)

    const seeded = await seededCloud()
    for (const [k, v] of seeded.store) data.store.set(k, v)

    await manager.retryHydrate()
    await flush()

    expect(prog.starsFor(1)).toBe(3)
  })
})

describe('candy_state persistence round-trip (write → sdk.data)', () => {
  it('mirrors the whole blob (star ratings included) to sdk.data', async () => {
    const data = makeFakeData()
    const manager = await bootCloudOnly(data)

    const blob = {
      candy_stars: { 1: 3, 2: 1 },
      candy_coins: 250,
      candy_level: 3
    }
    window.localStorage.setItem(STATE_KEY, JSON.stringify(blob))

    await manager.flush()

    expect(data.store.get(STATE_KEY)).toBe(JSON.stringify(blob))
    const manifest = JSON.parse(data.store.get(MANIFEST_KEY)!)
    expect(manifest).toContain(STATE_KEY)

    // Round-trips: a fresh boot over the same cloud restores the star ratings.
    vi.resetModules()
    localStorage.clear()
    const prog = await import('@/use/useCandyProgress')
    await bootCloudOnly(data)
    expect(prog.starsFor(1)).toBe(3)
    expect(prog.starsFor(2)).toBe(1)
  })
})
