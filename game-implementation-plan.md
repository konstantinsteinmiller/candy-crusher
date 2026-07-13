# Candy Crusher — Implementation Plan

Derived from `GDD.md`. **Status: core game complete and verified in a real
browser (dev + production bundle).** 287 tests, typecheck clean, prod build OK.

Post-launch work now lives in `retention-roadmap.md`; drop-in assets in
`art-todo.md` / `sound-todo.md`.

## Context

The repo is the previous game (`epicrolla`, a canvas runner) used as a structure
donor. A blind find-and-replace had renamed `epicrollaState` → `candy-crusherState`
(an illegal JS identifier) leaving the tree non-compiling. That is fixed as part
of the port, not separately.

**Keep (genre-agnostic, QA-hardened):** `src/platforms/*`, `src/utils/save/*`,
`src/use/ads/*`, `useAds`, `useGamePause`, `useGamePauseAudio`, `useSound`,
`useAssets`, `useScreenshake`, `useCoinExplosion`, `useRewardedThrottle`,
`useFirstStartInterstitial`, `useCrazyGames`, i18n (21 locales), `OptionsModal`,
`FButton`/`FModal`/atoms.

**Replace (runner-specific):** `useEpicGame` (engine), `useEpicArt` (renderer),
`useEpicProgress` (upgrades), `useEpicSkins`, `usePowerups`, `GameScene.vue`,
`StageBadge`, `PowerupBanner`, `EpicUpgradesModal`, `SkinModal`.

**Port onto new stats (decision: full meta layer):** coins wallet, `TreasureChest`,
`DailyRewards`, `BattlePass`, `useAchievements`, `useMissions`, `AdRewardButton`.

## Core design (from GDD)

- **Cube**: square with 4 triangular facets (green/pink/blue/yellow) split by its
  diagonals, drawn with 2.5D extrusion + neon edges. 4-fold symmetric, so a 90°
  spin lands on an identical silhouette with a different colour on top — the
  rotation reads as a real cube spin.
  `rot` is an integer; `topColor = facets[((-rot) % 4 + 4) % 4]`. Visual angle
  tweens toward `rot * 90°` with easing + overshoot.
- **Controls**: `A`/`←` and `D`/`→` move between lanes. `Space`/`↑`/`W`/left-click
  turn the cube right; `↓`/`S`/right-click turn it left. Touch: swipe = change
  lane, tap = turn right. A control legend shows on level 1 only, with each key
  cap lighting green while held.
- **Three lanes.** Candy falls down one of three fixed columns; the cube slides
  between them (A/← and D/→). Every item is therefore TWO decisions — be in its
  lane, and have its colour up — and there are three outcomes:
  right lane + right colour → catch; right lane + wrong colour → wrong-colour
  collision (cube shakes, GDD 2.1); wrong lane → missed outright (the GDD's
  "completely missed"), candy detonates on the floor and the cube is untouched.
- **Cross-lane candy** (`crossLaneChance`, from L6): items curve out of their
  spawn lane into a neighbour — the GDD's "curving, non-linear trajectory". The
  destination is fixed at spawn and telegraphed by the arc, never a late jump.
- **Quotas**: per-colour targets in the top bar (`2/5`), multi-colour from L11.
- **Lives**: `maxMisses` per level. Exceeded → Level Failed (retry / rewarded
  continue). The GDD has no lose state; adding one gives the run stakes and is
  the rewarded-ad placement. Playbook rule: L1 winnable but not un-losable.
- **Stars**: 3 = zero misses (flawless), 2 = 1–2 misses, 1 = 3+.
- **Score**: 100 × combo per catch; combo climbs on consecutive correct catches.
  Coins = score / 10. Feeds battle-pass XP, missions, achievements.

## Levels

24 handcrafted `LevelDef`s, then a procedural generator that keeps escalating.
Difficulty knobs: `fallMs`, `spawnIntervalMs`, quota size, colour count,
`crossLaneChance` (0 until L6, peaking on the L11/L17/L22 set pieces),
`maxMisses`.

## File plan

| File | Status |
| --- | --- |
| `src/use/useCandyState.ts` | new (replaces `useEpicState`; `STATE_KEY = 'candy_state'`) |
| `src/keys.ts` | rewrite — `candy_*` field names |
| `src/use/useCandyConfig.ts` | new (coins wallet) |
| `src/use/useCandyLevels.ts` | new (24 defs + procedural) |
| `src/use/useCandyProgress.ts` | new (level, per-level stars, unlocks) |
| `src/use/useCandyGame.ts` | new (fixed-step engine, spawn director, catch, combo, particles) |
| `src/use/useCandyArt.ts` | new (canvas 2D neon renderer) |
| `src/use/useArtOverrides.ts` | new (drop-in `public/images` override probe) |
| `src/views/CandyScene.vue` | new (replaces `GameScene.vue`) |
| `src/components/**` | `TargetBar`, `LevelBadge`, `LevelCompleteModal`, `LevelFailedModal` |
| meta composables | rewire stats: tiles→catches, clears→levels, items→perfect |
| i18n | new keys in `en.ts` first, then all 20 other locales |

## Execution order — all done

1. ✅ `game-implementation-plan.md`
2. ✅ State + keys + config (`candy_state`; unbroke the blind-rename damage)
3. ✅ Levels + progress
4. ✅ Engine (`useCandyGame`)
5. ✅ Art overrides + renderer (`useCandyArt`)
6. ✅ Scene + HUD components
7. ✅ Meta rewiring (achievements / missions / battle pass / chest / daily / ad reward / cheats)
8. ✅ i18n (en source + 20 locales, all 135 keys structurally identical)
9. ✅ Deleted the dead runner files
10. ✅ Ads: first-session interstitial, interstitial on "Next" (GDD 4.2), rewarded
    continue, CG `gameplayStart`/`gameplayStop`, rewarded readiness gating
11. ✅ Typecheck + 268 tests + real-browser verify (Chrome DevTools MCP)
12. ✅ `art-todo.md`, `sound-todo.md`
13. ✅ `retention-roadmap.md` (18 items)

## Design decisions worth remembering

- **Level 1 uses TWO colours, not one.** A single-colour quota is
  unplayable-by-accident: if that colour starts face-up, the player clears the
  level without one input. Caught in browser verification; pinned by a test.
- **A lose state was added** (`maxMisses` per level). The GDD defines none, but
  "impossible to lose = 0 fun", and it is where the rewarded-continue lives.
- **The interstitial fires on the "Next" tap**, not behind the result screen —
  the GDD's "natural friction break after Level Complete, before the next level".
- **Difficulty is TIME, not pixels** (`fallMs` + normalised `0→1` item progress),
  so every viewport plays identically.
- **The lane slide must NOT overshoot.** The rotation tween is a springy,
  under-damped spring on purpose (an overshooting spin is juice). The lane tween
  is a plain exponential approach, because lane position is INFORMATION — an
  under-damped slide sailed 0.65 of a lane past its target and rang for ~1s,
  drawing the cube in a lane it was not logically in. Caught in browser testing.
- **Neon = pre-baked glow sprites**, never per-frame `shadowBlur` (which would
  drop frames on mobile with 300 particles live).
- **Difficulty pass (post-playtest).** The late campaign was brutal: L24 wanted
  36 catches at a 1.2s fall / 780ms gap, which is near reaction-time when every
  item costs a LANE decision and a COLOUR decision. Three changes:
  quotas cut ~30% (campaign total 434 → 309 catches); the speed ramp flattened
  (L24 now 1.65s fall / 1.07s gap — ~35% more time per candy); and the endless
  generator's floors raised from 900ms/620ms to 1250ms/900ms, which is where
  the ramp actually broke.
- **Rubber-band assist** (`useCandyProgress.assistTimeScale`): each consecutive
  loss on a level slows the GAMEPLAY clock 15%, to a 60% floor; a clear wipes
  the counter. It scales candy fall + spawn rate only — NOT the cube's tweens.
  Slowing the input tweens would make an assisted level feel laggy rather than
  easier, which is the opposite of the help it's offering. Silent by design:
  telling a frustrated player you made it easier devalues the win they're about
  to get.
