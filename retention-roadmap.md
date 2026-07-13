# Candy Crusher — Retention Roadmap

18 features, ordered by **impact per unit of effort**. Each says what it is, the
metric it moves and why, and a concrete implementation against the code that
exists today.

**Items 1-8 are shipped (✅).** The game now also has a level-select grid with
star-gated reward chests, six cube skins, an interactive first-play tutorial,
near-miss feedback, three pre-level boosters (coin *or* rewarded ad), a Daily
Challenge, and combo insurance. Items 9-18 remain.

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

### 2. ~~Star-gated rewards in the level grid~~ — ✅ SHIPPED
`useStarChests` + `StarChestRow`, along the top of the level grid, right next to
the star count it is asking you to grow. Chests at **15 / 30 / 50 / 75** stars
paying 400 / 900 / 2,000 / 4,500 coins; an un-openable one shows a progress rail
so you can see how far off you are. Claims persist in `candy_star_chests`.

An openable chest badges the Levels button — a sink nobody knows about is not a
sink.

### 3. ~~Cube skins~~ — ✅ SHIPPED
`useCandySkins` + `SkinModal`. Six skins — Neon (free), Chrome, Candy Gloss,
Shadow, Gold, Holo — priced 800 → 12,000 coins, the last three also star-gated.
Each shop card renders a **live preview** of the cube in that material, because a
flat swatch would be lying about what you are buying.

**A skin only ever changes the MATERIAL** — rim, body, sheen, shading. It never
touches the four gameplay colours: those are how the player reads what to catch,
and recolouring them would turn a cosmetic into a difficulty modifier, a paid one
at that. A test asserts the style object literally cannot express a facet colour.

### 4. ~~A real interactive tutorial for level 1~~ — ✅ SHIPPED
On a player's first-ever level the engine **freezes the whole board** when the
first candy reaches `t = 0.55`, spotlights it and the cube (dimming everything
else), rings the lane it will land in, and shows a two-step coach card that ticks
green as each step is satisfied: *move into its lane*, then *turn its colour up*.

Freezing only the ONE candy — which is what the plan above said — was worse than
useless: the spawn director kept firing and a player who stopped to read the card
**lost the level while reading it**. The one thing a tutorial must guarantee is
that you cannot fail it. Caught in browser testing; pinned by a test that idles
30 seconds and asserts zero misses.

### 5. ~~Near-miss / close-call feedback~~ — ✅ SHIPPED
`missDistance()` measures how far the player was in INPUTS — lane steps for a
wrong-lane miss, quarter-turns for a wrong-colour one. One input out (they read it
and were merely late) → a softer shake, a **"SO CLOSE!"** float, a gentler
vignette, and the combo is **halved rather than wiped**. Two out → the full error.

The punishment now fits the size of the mistake, so a miss teaches instead of
feeling arbitrary.

---

## Tier 2 — Strong loop reinforcement

### 6. ~~Pre-level boosters (coin sink #2)~~ — ✅ SHIPPED
`useBoosters` + `BoosterBar`, on the idle screen — the exact moment a player is
deciding whether a level they just lost is worth another go, which is the
highest-intent moment in the game for both a coin spend and a rewarded ad.

- **Slow-Mo** (250c) — the gameplay clock runs at 75%. Stacks *multiplicatively*
  with the rubber-band assist: a player who has lost three times AND paid for
  Slow-Mo has asked for help twice.
- **Shield** (400c) — absorbs one extra miss. It buys **survival, not stars**: the
  mistake still costs a star. A shield that also protected your rating would let
  you *buy* a 3-star clear and cheapen every honestly-earned one on the grid.
  Shown as an extra blue pip on the miss meter.
- **Auto-Pilot** (700c) — solves the first 3 candies outright, on **both axes**.
  In a three-lane game, a booster that only fixed the colour would be half a
  booster.

Each is also obtainable with a rewarded ad (hidden entirely when no ad can fill).
Armed boosters **persist**: losing a paid booster to a page refresh is the fastest
way to make someone never buy another one.

### 7. ~~Daily Challenge level~~ — ✅ SHIPPED
`getDailyLevel(day)` seeds the generator from the **local** date, so every player
on Earth gets the identical level today — that "we all played the same one" is
what makes a daily worth opening; a privately-rolled random level is just another
level. Four colours, heavy cross-lane, tuned as a *showcase* rather than a wall.

One attempt a day, spent on a **loss as well as a win** (that is what gives it
stakes) — so there is no Retry button, and the fail screen says so. Pays
300 + 200/star. It carries its own level id (`-1`), so it can never write stars
into a campaign level or move the frontier. The button nags when unplayed and
shows a countdown to tomorrow once spent.

### 8. ~~Combo shield / streak insurance~~ — ✅ SHIPPED
At a combo of **10+**, the *first* miss of the level burns the streak down to 5
instead of wiping it, and fires a distinct **"COMBO SAVED!"** float. Once per
level — an unlimited shield would make the combo meaningless. The miss still
counts: it protects the streak, not the level.

---

## Remaining (9-18)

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
