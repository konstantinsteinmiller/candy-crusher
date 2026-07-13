# Candy Crusher — Retention Roadmap

18 features, ordered by **impact per unit of effort**. Each says what it is, the
metric it moves and why, and a concrete implementation against the code that
exists today.

The shipped game already has: 24 handcrafted levels + a procedural continuation,
a 3-star system, coins, daily rewards, a treasure chest, daily missions,
achievements, a battle pass, rewarded-continue, and the interstitial placement.
This list is what it does **not** have.

---

## Tier 1 — Highest impact (do these first)

### 1. ~~A level map / world select screen~~ — ✅ SHIPPED
Delivered as `LevelSelectModal` (a grid of level cards) rather than a scrolling
map: every level you've beaten, its star rating with the missing stars shown as
empty sockets, a colour-dot preview of each level's load, padlocks past the
frontier, and auto-scroll to the level you're on. Replaying deliberately does not
move the campaign frontier.

A scrolling **node path** with a world theme is still the richer version of this,
and is the natural next iteration — the data (`stars`, `maxLevel`) already backs it.

### 2. Star-gated rewards in the level grid
**Moves:** replay rate, average playtime.
**Now the top item.** The grid ships, so stars are finally *visible* — but they
still spend nowhere, so a 1-star clear has no consequence beyond a smaller number.
Star gates give a concrete reason to replay solved levels, which is the cheapest
content you will ever ship.
**How:** `totalStars` is already a computed in `useCandyProgress`, and the grid
already renders it in its header. Add reward chests at 15 / 30 / 50 / 75 stars
along the top of the modal, paying coins + a cosmetic. Persist claims in
`candy_star_chests: string[]` in the one blob.

### 3. Cube skins
**Moves:** conversion, coin sink, session length.
Coins currently only flow *in*. With nothing to buy, every meta reward is
abstract. The cube is on screen 100% of the time — it is the perfect cosmetic
surface.
**How:** `useCandySkins.ts` + a `SkinModal`, mirroring the deleted `useEpicSkins`
(see git history for the shape). A skin overrides the facet gradients and edge
colours in `useCandyArt.drawCube` — it does **not** touch the four gameplay
colours, which must stay readable. Price in coins, gate some behind star counts.

### 4. A real interactive tutorial for level 1
**Moves:** Day-1 retention (biggest single lever for new-player drop-off).
Today level 1 shows one line of text. New players who don't grasp "rotate to
match" in the first 10 seconds churn.
**How:** In `CandyScene`, when `progress.maxLevel === 1`, freeze the first item at
`t ≈ 0.55` (the engine is time-parameterised, so just stop advancing `t`), dim
everything except that item and the matching facet, and pulse a hand icon on the
tap side that rotates toward it. Resume on the correct rotation. ~40 lines.

### 5. Near-miss / close-call feedback
**Moves:** game feel, perceived fairness.
A wrong-colour hit currently reads identically whether the player was 1 rotation
away or 3. That makes failure feel arbitrary instead of instructive.
**How:** In `useCandyGame.onMiss`, compute the rotation distance between
`topColor()` and `item.color`. Distance 1 → a softer shake, a "SO CLOSE!" float,
and a lighter combo penalty (halve rather than reset). Distance 2 → the full
error. Costs nothing and makes the miss *teach*.

---

## Tier 2 — Strong loop reinforcement

### 6. Pre-level power-ups (coin sink #2)
**Moves:** coin sink, conversion, rewarded-ad impressions.
**How:** A booster row on the idle overlay: **Slow-Mo** (`fallMs × 1.3` for the
level), **Shield** (absorb the first miss — just seed `misses = -1`), **Auto-Spin**
(the cube auto-rotates to the first 3 items). Buy with coins *or* a rewarded ad.
All three are a handful of lines because the engine reads `fallMs` and `misses`
straight off the level def and refs.

### 7. Daily Challenge level
**Moves:** Day-1 and Day-7 return rate.
**How:** `useCandyLevels` already has a deterministic seeded generator
(`hashInt`). Seed it with the date string instead of the level id → everyone
worldwide gets the same level today. One attempt per day, big coin payout, a
"come back tomorrow" timer on the idle overlay.

### 8. Combo shield / streak insurance
**Moves:** session length, frustration reduction.
Losing a 20-combo to one mistake is the #1 rage-quit moment in this genre.
**How:** At combo ≥ 10, the *first* miss burns the combo down to 5 instead of 0,
and fires a distinct "COMBO SAVED!" float. Track a `comboShieldUsed` flag per
level in `useCandyGame`.

### 9. Score-based leaderboard
**Moves:** competition, return rate.
**How:** `bestScore` is already persisted, and `gamesPlayedTotal` /
`maxStageReached` are already exported from `useCandyProgress` for the GamePix
plugin. Wire `postScore` on the platforms that offer it (GamePix, CrazyGames,
Playgama) at the level-clear checkpoint in `CandyScene`'s phase watcher.

### 10. Surface the meta during the result screen
**Moves:** conversion into the meta loop.
The chest, missions, battle pass and achievements live only on the idle overlay —
which players blow straight past by tapping Next. Most never discover them.
**How:** On the Level Complete panel, show a battle-pass XP bar filling and a
"+1 mission complete" toast. If an achievement just completed, show its badge with
a claim button right there.

### 11. Escalating audio intensity
**Moves:** game feel.
**How:** `setMusicRate()` already exists in `useSound` (the old runner drove it
per-frame). Feed it from the combo: `1.0 → 1.12×` as the combo climbs, snapping
back on a miss. A rising layer of tension for one line of code.

### 12. Haptics on mobile
**Moves:** game feel, perceived responsiveness.
**How:** `navigator.vibrate(8)` on catch, `vibrate([12, 40, 12])` on miss. Gate
behind a new Options toggle (persist as `candy_haptics` in the blob) — some
players hate it, and an un-toggleable buzz is a 1-star review.

---

## Tier 3 — Depth and variety

### 13. Hazard / bomb items
**Moves:** average playtime, skill ceiling.
Today every item is catchable; the only decision is *which colour*. A bomb you
must NOT catch (rotate any other colour up) adds a second decision axis.
**How:** Add `hazardChance` to `LevelDef`; spawn a `color: 'bomb'` item. In
`onCatch`, a bomb hit on any facet = miss. Introduce at level 12+.

### 14. Multi-catch / golden candy
**Moves:** score variance, excitement.
**How:** A rare golden item worth 3 quota ticks and a fat particle burst. Add a
`golden: boolean` to `Item`, roll it in `spawnItem` at ~4%.

### 15. Speed-run / endless mode
**Moves:** average playtime for engaged players.
**How:** The procedural generator is already unbounded and deterministic. An
endless mode is: don't stop at the quota, ramp `fallMs` continuously, track
survival time. Reuse `bestScore`-style persistence under `candy_best_endless`.

### 16. Offline / idle chest earnings
**Moves:** Day-1 return rate.
**How:** `TreasureChest` already has a timed-refill mechanic. Extend it to accrue
while the game is closed, using the persisted timestamp, capped at ~8 hours. The
"your chest is full" pull is one of the most reliable return hooks there is.

### 17. Level-start colour preview
**Moves:** perceived fairness on the heavy cross-lane levels.
On L11/L17/L22 most candy curves out of its spawn lane, and the first one can
feel like a gotcha before the player has learned to read the arc.
**How:** Show the first 3 items' colours as a small queue at the top of the
playfield for 1.5s before the first spawn (`begin()` already grants a −450ms
grace window — widen it and render the preview there).

### 18. Post-clear "2× coins" rewarded placement
**Moves:** rewarded impressions (revenue), coin velocity.
**How:** A **2× COINS** button on the Level Complete panel next to Next. It is the
highest-intent moment in the whole session. `showRewardedAd()` and
`isRewardedReady` are already wired — this is a button and ~15 lines, gated on
readiness exactly like the continue button in `LevelFailedModal`.

---

## Deliberately NOT recommended

- **Lives / energy timers.** They cap session length, and on web portals (where
  there is no push notification to bring players back) they mostly just make
  people leave and not return.
- **More than one interstitial per level.** The current placement (on the Next
  tap, after the result screen) is exactly what the GDD specifies and what
  passes portal review. Adding a second is the fastest route to a rejection.
