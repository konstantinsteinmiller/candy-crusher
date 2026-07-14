# Candy Crusher

A fast-paced neon arcade colour-matching game built in TypeScript + Vue 3.

WIP: [playable demo](https://konstantinsteinmiller.github.io/candy-crusher/)

Candy falls down three lanes. You slide a multi-coloured prism cube between them
and spin it so the **matching colour is facing up** when each piece lands. Every
item is two decisions at once — be in its lane, and have its colour on top.

- 24 handcrafted levels, then an endless procedural continuation
- 3-star ratings: three stars only for a flawless, miss-free clear
- A silent rubber-band assist: every consecutive loss on a level slows it 15%, to a 60% floor
- Level select: replay any level you've beaten to chase a missing star
- Multi-colour target queues, and candy that curves between lanes as you climb
- Retro-cyberpunk neon: pooled particle bursts, combo heat, screenshake, praise popups
- Fully responsive — 320×658 portrait through to desktop fullscreen, safe-area aware

## Play

```sh
pnpm install
pnpm dev
```

**Controls**

| Action | Keys | Mouse |
| --- | --- | --- |
| Move left / right | `A` `D` · `←` `→` | drag (swipe) |
| Turn cube right | `Space` · `↑` · `W` | left-click / tap |
| Turn cube left | `↓` · `S` | right-click |

A control legend is shown on level 1 only, and each key lights up green while
it's held.

## Docs

| File | What it is |
| --- | --- |
| `GDD.md` | The game design document this was built from |
| `game-implementation-plan.md` | Architecture + execution order |
| `art-todo.md` | Drop-in art manifest — add a file, it replaces the procedural art |
| `sound-todo.md` | Drop-in SFX manifest — same deal |
| `retention-roadmap.md` | 18 prioritised post-launch features |

## Architecture

All persisted state lives in **one** object, `candy_state`, mirrored to whichever
cloud backend the active platform build provides.

| Module | Role |
| --- | --- |
| `use/useCandyGame.ts` | Fixed-step (120 Hz) engine: rotation, spawn director, catch/miss, combo, pooled VFX |
| `use/useCandyArt.ts` | Canvas 2D neon renderer (pre-baked glow sprites, not per-frame `shadowBlur`) |
| `use/useCandyLevels.ts` | 24 handcrafted levels + the deterministic procedural generator; 3-lane layout |
| `use/useCandyProgress.ts` | Level, per-level stars, unlocks |
| `use/useCandyState.ts` | The single `candy_state` blob (debounced, flushed on pagehide) |
| `use/useArtOverrides.ts` | Drop-in image override probe |
| `utils/save/` | `SaveManager` + per-platform cloud-save strategies |
| `use/ads/` | Ad provider abstraction (audio hard-muted around every ad) |

Difficulty is expressed in **time**, not pixels: an item carries a normalised
`0→1` progress and a per-level `fallMs`, so a 320px phone and a 4K desktop play
identically.

## Builds

```sh
pnpm build:crazy-web      pnpm build:gamepix        pnpm build:gamemonetize
pnpm build:playgama       pnpm build:game-distribution
pnpm build:itch           pnpm build:glitch         pnpm build:yandex
```

## Test

```sh
pnpm test          # 367 unit tests
pnpm type-check
```
