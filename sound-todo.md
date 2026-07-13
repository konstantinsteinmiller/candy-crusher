# Sound TODO — drop-in SFX

**How this works:** the game already calls the FINAL sound names below. None of
those files ship yet, so each one is currently served by a **placeholder** taken
from the existing library. Drop a real `.ogg` at the exact path and it takes over
on the next load — no code change.

The swap is proven by decode, not by existence: the background preload probes
each final name, and only a file that actually decodes is promoted over its
placeholder. A corrupt file silently keeps the placeholder rather than going
silent.

`.ogg`, mono, 44.1kHz. Keep them SHORT — `catch` fires up to ~1×/second during a
combo, and anything with a tail turns a good streak into mud.

| Path | Length | Spec | Placeholder today |
| --- | --- | --- | --- |
| `public/audio/sfx/catch.ogg` | 80–150ms | The core hit. Bright, clean, punchy — pitch is raised per combo step, so leave headroom and **no reverb tail** | `coin-pickup.ogg` |
| `public/audio/sfx/miss.ogg` | 150–250ms | Wrong colour. Dull thud / crunch. Should feel like a mistake, not a punishment | `obstacle-hit.ogg` |
| `public/audio/sfx/rotate.ogg` | 40–80ms | Cube quarter-turn. A soft mechanical click. **Fires on every input** — it must be near-subliminal, or it will drive players insane | `anchor-swap.ogg` |
| `public/audio/sfx/praise.ogg` | 200–400ms | Combo milestone stinger (with the NICE / GREAT! / EXCELLENT! popup) | `happy.ogg` |
| `public/audio/sfx/star.ogg` | 250–400ms | One star landing on the result screen. Plays up to 3× in sequence, **pitched up per star** — so it must sound right transposed | `level-up.ogg` |
| `public/audio/sfx/level-clear.ogg` | 0.8–1.5s | Level cleared jingle | `win.ogg` |
| `public/audio/sfx/fail.ogg` | 0.5–1.0s | Out of misses | `lose.ogg` |

## Music

Two tracks already ship and are selectable in Options:

- `public/audio/music/trance.ogg` — "Trance Tunnel" (default)
- `public/audio/music/bg-cozy.ogg` — "Cozy Harmony"

To swap or add a track, drop the `.ogg` in and register it in `MUSIC_TRACK_FILES`
in `src/use/useUser.ts` (plus an `options.musicTracks.*` i18n key). A neon /
synthwave track at ~120–130 BPM fits the art direction better than either
current placeholder.

## Do not add

Ad-safety is already handled and is easy to break: music is hard-stopped and
every in-flight one-shot is killed **before** any ad request, and nothing may
start under an ad. If you add a sound, play it through `playSound()` /
`useMusic()` and it inherits that guarantee. Don't construct `Audio()` directly —
it will bypass the mute gate and fail platform review.
