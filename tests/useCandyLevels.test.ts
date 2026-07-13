import { describe, expect, it } from 'vitest'
import {
  getLevel, totalQuota, levelColors, starsForMisses,
  HANDCRAFTED_COUNT, CANDY_COLORS, LANE_COUNT, laneX, START_LANE,
  MIN_FALL_MS, MIN_SPAWN_INTERVAL_MS
} from '@/use/useCandyLevels'

describe('star rating', () => {
  it('awards 3 stars only for a flawless clear', () => {
    expect(starsForMisses(0)).toBe(3)
  })
  it('awards 2 stars for minimal errors', () => {
    expect(starsForMisses(1)).toBe(2)
    expect(starsForMisses(2)).toBe(2)
  })
  it('awards 1 star for multiple mistakes', () => {
    expect(starsForMisses(3)).toBe(1)
    expect(starsForMisses(99)).toBe(1)
  })
})

describe('handcrafted campaign', () => {
  it('level 1 uses at least TWO colours', () => {
    // A single-colour level 1 is unplayable-by-accident: if that colour starts
    // face-up the player clears the whole level without one input. This is the
    // regression guard for that.
    expect(levelColors(getLevel(1)).length).toBeGreaterThanOrEqual(2)
  })

  it('level 1 is winnable but not un-losable', () => {
    const l1 = getLevel(1)
    expect(l1.maxMisses).toBeGreaterThan(0)
    expect(l1.maxMisses).toBeLessThanOrEqual(5)
    // Short enough to be a fast first win.
    expect(totalQuota(l1)).toBeLessThanOrEqual(8)
  })

  it('level 11 is the GDD set piece: four colours + heavy lane-crossing candy', () => {
    const l11 = getLevel(11)
    expect(levelColors(l11)).toHaveLength(4)
    expect(l11.crossLaneChance).toBeGreaterThan(0.5)
    // The GDD's exact quota shape for this level.
    expect(l11.quotas).toEqual({ pink: 1, green: 2, blue: 3, yellow: 4 })
  })

  it('the first levels never cross lanes — one new mechanic at a time', () => {
    // Lane-crossing candy only shows up once the player can reliably move AND
    // rotate. Teaching both at once is how you lose a new player.
    for (const id of [1, 2, 3, 4, 5]) {
      expect(getLevel(id).crossLaneChance).toBe(0)
    }
    expect(getLevel(6).crossLaneChance).toBeGreaterThan(0)
  })

  it('level 19 has markedly faster patterns than level 4', () => {
    expect(getLevel(19).fallMs).toBeLessThan(getLevel(4).fallMs)
    expect(getLevel(19).spawnIntervalMs).toBeLessThan(getLevel(4).spawnIntervalMs)
  })

  it('difficulty never regresses across the campaign', () => {
    // The heavy cross-lane levels (11, 17, 22) intentionally get a little more
    // air to stay fair, so they're excluded from the pure-speed trend.
    const speedRamp = Array.from({ length: HANDCRAFTED_COUNT }, (_, i) => getLevel(i + 1))
      .filter((l) => l.crossLaneChance < 0.5)
    for (let i = 1; i < speedRamp.length; i++) {
      expect(speedRamp[i]!.fallMs).toBeLessThanOrEqual(speedRamp[i - 1]!.fallMs)
      expect(speedRamp[i]!.spawnIntervalMs).toBeLessThanOrEqual(speedRamp[i - 1]!.spawnIntervalMs)
    }
  })

  it('the endgame leaves enough time to solve BOTH a lane and a colour', () => {
    // The complaint that started this: L24 asked for 36 catches at a 1.2s fall
    // and a 780ms gap, which is barely over human reaction time when each item
    // needs a move AND a turn. These bounds are the guardrail.
    const l24 = getLevel(24)
    expect(l24.fallMs).toBeGreaterThanOrEqual(1600)
    expect(l24.spawnIntervalMs).toBeGreaterThanOrEqual(1000)
    expect(totalQuota(l24)).toBeLessThanOrEqual(26)
  })

  it('no level asks for a punishing number of catches', () => {
    for (let id = 1; id <= HANDCRAFTED_COUNT; id++) {
      expect(totalQuota(getLevel(id))).toBeLessThanOrEqual(26)
    }
  })

  it('every level only ever spawns colours it actually asks for', () => {
    for (let id = 1; id <= HANDCRAFTED_COUNT; id++) {
      const level = getLevel(id)
      for (const c of levelColors(level)) {
        expect(CANDY_COLORS).toContain(c)
        expect(level.quotas[c]).toBeGreaterThan(0)
      }
      expect(totalQuota(level)).toBeGreaterThan(0)
    }
  })
})

describe('procedural continuation', () => {
  it('takes over past the handcrafted campaign without a gap', () => {
    const first = getLevel(HANDCRAFTED_COUNT + 1)
    expect(first.id).toBe(HANDCRAFTED_COUNT + 1)
    expect(totalQuota(first)).toBeGreaterThan(0)
  })

  it('is deterministic — a given level id is the same on every device', () => {
    const a = getLevel(37)
    const b = getLevel(37)
    expect(a).toEqual(b)
  })

  it('never decays below a humanly readable pace', () => {
    // The asymptote is the whole point: an unbounded ramp eventually produces
    // levels no human can read, which is indistinguishable from a broken game.
    // Every item costs the player TWO decisions (a lane and a colour), so the
    // floor has to leave room for both.
    for (const id of [30, 60, 200, 1000, 100000]) {
      const l = getLevel(id)
      expect(l.fallMs).toBeGreaterThanOrEqual(MIN_FALL_MS)
      expect(l.spawnIntervalMs).toBeGreaterThanOrEqual(MIN_SPAWN_INTERVAL_MS)
      expect(l.maxMisses).toBeGreaterThan(0)
      // Never 100% cross-lane: if NO item ever falls straight, the drift stops
      // being a readable signal and just becomes noise.
      expect(l.crossLaneChance).toBeLessThanOrEqual(0.7)
    }
  })

  it('picks up where the campaign left off instead of spiking past it', () => {
    // The generator used to restart the ramp from a much harsher baseline, so
    // level 25 was a cliff right after level 24.
    const last = getLevel(HANDCRAFTED_COUNT)
    const first = getLevel(HANDCRAFTED_COUNT + 1)
    expect(first.fallMs).toBeLessThanOrEqual(last.fallMs)
    expect(first.fallMs).toBeGreaterThan(last.fallMs * 0.9)
    expect(totalQuota(first)).toBeLessThan(totalQuota(last) * 1.35)
  })

  it('clamps ids below 1 to level 1', () => {
    expect(getLevel(0).id).toBe(1)
    expect(getLevel(-5).id).toBe(1)
  })
})

describe('lanes', () => {
  it('has three lanes and starts the cube in the middle one', () => {
    expect(LANE_COUNT).toBe(3)
    expect(START_LANE).toBe(1)
  })

  it('lays the lanes out evenly across the playfield, inset from the borders', () => {
    const xs = [laneX(0), laneX(1), laneX(2)]
    expect(xs[0]!).toBeGreaterThan(0)
    expect(xs[2]!).toBeLessThan(1)
    expect(xs[1]!).toBeCloseTo(0.5, 5) // the centre lane really is centred
    // Evenly spaced, so no lane is a harder reach than another.
    expect(xs[1]! - xs[0]!).toBeCloseTo(xs[2]! - xs[1]!, 5)
  })

  it('interpolates fractional lanes for the cube slide', () => {
    expect(laneX(0.5)).toBeCloseTo((laneX(0) + laneX(1)) / 2, 5)
  })
})
