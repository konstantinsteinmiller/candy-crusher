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

### The two inputs — fire constantly, must be near-subliminal

| Path | Length | Spec | Placeholder today |
| --- | --- | --- | --- |
| `public/audio/sfx/rotate.ogg` | 40–80ms | Cube quarter-turn. A soft mechanical click. **Fires on every turn input** — near-subliminal or it will drive players insane | `anchor-swap.ogg` |
| `public/audio/sfx/move.ogg` | 40–80ms | Lane change. A short airy whoosh. Same warning: it fires as often as `rotate`, and the two are heard back-to-back constantly — they must sit in **different frequency bands** or the HUD turns to mush | `dodge.ogg` |

### The core loop

| Path | Length | Spec | Placeholder today |
| --- | --- | --- | --- |
| `public/audio/sfx/catch.ogg` | 80–150ms | The core hit. Bright, clean, punchy — pitch rises per combo step, so leave headroom and **no reverb tail** | `coin-pickup.ogg` |
| `public/audio/sfx/miss.ogg` | 150–250ms | Wrong colour. Dull thud / crunch. Should feel like a mistake, not a punishment | `obstacle-hit.ogg` |
| `public/audio/sfx/near-miss.ogg` | 150–250ms | You were *one facet or one lane* away. Must read as **"so close"**, not as "wrong" — this is the sound that teaches the read, and if it is identical to `miss` the lesson is lost | `dodge.ogg` |

### The two special items

| Path | Length | Spec | Placeholder today |
| --- | --- | --- | --- |
| `public/audio/sfx/golden.ogg` | 250–500ms | Golden candy caught — worth 3×. Should feel like a **jackpot**, clearly above a normal catch. Unlike `catch` it is NOT pitch-shifted by combo, so it can be as rich as you like | `celebration-1.ogg` |
| `public/audio/sfx/bomb.ogg` | 300–600ms | A bomb detonating on the cube. A real impact — but ⚠️ **it must NOT sound like losing the run.** A bomb costs one miss, not the level. It currently borrows the level-lost sting, which wrongly tells the player they are finished | `obstacle-hit.ogg` |

### Rewards and results

| Path | Length | Spec | Placeholder today |
| --- | --- | --- | --- |
| `public/audio/sfx/shield.ogg` | 200–350ms | A save: combo-shield insurance, a Shield booster absorbing a miss, or Auto-Pilot steering a catch in. Protective, reassuring — "the game caught you" | `gravity.ogg` |
| `public/audio/sfx/praise.ogg` | 200–400ms | Combo milestone stinger (with the NICE / GREAT! / EXCELLENT! popup) | `happy.ogg` |
| `public/audio/sfx/star.ogg` | 250–400ms | One star landing on the result screen. Plays up to 3× in sequence, **pitched up per star** — so it must sound right transposed | `level-up.ogg` |
| `public/audio/sfx/level-clear.ogg` | 0.8–1.5s | Level cleared jingle | `win.ogg` |
| `public/audio/sfx/fail.ogg` | 0.5–1.0s | Out of misses — the run is genuinely over | `lose.ogg` |

### Already shipping — no action needed

`modal-open`, `reward-continue`, `happy`, `barricade` are real files that are
already called by their own names. They have no placeholder because they *are*
the asset.

## Music

Two tracks already ship and are selectable in Options:

- `public/audio/music/trance.ogg` — "Trance Tunnel" (default)
- `public/audio/music/bg-cozy.ogg` — "Cozy Harmony"

To swap or add a track, drop the `.ogg` in and register it in `MUSIC_TRACK_FILES`
in `src/use/useUser.ts` (plus an `options.musicTracks.*` i18n key). A neon /
synthwave track at ~120–130 BPM fits the art direction better than either
current placeholder.

⚠️ **The music is pitch-shifted at runtime.** Tempo rides the combo:
`playbackRate` climbs from 1.0× to **1.12×** across a 15-catch streak and snaps
back the instant the streak breaks. Any track you drop in must still sound right
12% fast — anything with a prominent vocal or a sharply-tuned lead will audibly
detune. Instrumental, synth-led tracks take it invisibly; that is why the two
current ones do.

## Do not add

Ad-safety is already handled and is easy to break: music is hard-stopped and
every in-flight one-shot is killed **before** any ad request, and nothing may
start under an ad. If you add a sound, play it through `playSound()` /
`useMusic()` and it inherits that guarantee. Don't construct `Audio()` directly —
it will bypass the mute gate and fail platform review.
