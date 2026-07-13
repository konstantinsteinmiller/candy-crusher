# Candy Crusher — Retention Roadmap

18 features, ordered by **impact per unit of effort**. Each says what it is, the
metric it moves and why, and a concrete implementation against the code that
exists today.

**16 of 18 are shipped (✅) — everything except 9 and 12.** The game now has a
level-select grid with star-gated reward chests, six cube skins, an interactive
first-play tutorial, near-miss feedback, three pre-level boosters (coin *or*
rewarded ad), a Daily Challenge, combo insurance, a meta panel on the result
screen, combo-driven music tempo, bombs, golden candy, an Endless mode, an 8-hour
offline chest, a level-start preview, and a post-clear 2× coins rewarded button.

**Still open:** #9 (score leaderboard — needs the platform `postScore` calls) and
#12 (mobile haptics — needs an Options toggle to sit behind).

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

## Tier 2 (cont.) — result-screen meta and game feel

### 9. Score-based leaderboard — ⬜ OPEN
**Moves:** competition, return rate.
**How:** `bestScore` is already persisted, and `gamesPlayedTotal` /
`maxStageReached` are already exported from `useCandyProgress` for the GamePix
plugin. Wire `postScore` on the platforms that offer it (GamePix, CrazyGames,
Playgama) at the level-clear checkpoint in `CandyScene`'s phase watcher.

### 10. ~~Surface the meta during the result screen~~ — ✅ SHIPPED
`ResultMetaPanel`, on the Level Complete screen directly above the Next button:
a Battle Pass XP rail that fills toward the next tier, plus a pill for each of
"*n* missions ready" and "*n* awards ready" whenever something is actually
claimable. The pills are suppressed when there is nothing to claim, so the panel
never nags — it only ever reports real, waiting rewards.

### 11. ~~Escalating audio intensity~~ — ✅ SHIPPED
The music tempo rides the combo: `1 + min(1, combo / 15) × 0.12`, so the track
tightens from 1.0× to a capped **1.12×** across a 15-catch streak and snaps back
to 1.0× the instant the streak drops (or the run ends). It rises gently and falls
fast on purpose — the climb should feel earned, and the drop should land on the
same frame as the miss that caused it. The band stays narrow deliberately: past
~1.12× the track stops reading as tension and starts reading as a fault.

### 12. Haptics on mobile — ⬜ OPEN
**Moves:** game feel, perceived responsiveness.
**How:** `navigator.vibrate(8)` on catch, `vibrate([12, 40, 12])` on miss. Gate
behind a new Options toggle (persist as `candy_haptics` in the blob) — some
players hate it, and an un-toggleable buzz is a 1-star review.

---

## Tier 3 — Depth and variety

### 13. ~~Hazard / bomb items~~ — ✅ SHIPPED
An `ItemKind` of `'bomb'` (not a `color`, so it can never satisfy a quota), from
**level 12** at a 10% → 20% hazard rate. It **inverts the read**: standing in its
lane is the mistake, and no facet saves you. Dodging one pays a small score bonus
and *keeps* the combo — a mechanic whose only feedback is "nothing bad happened"
teaches nothing about playing it well, and breaking the streak for good play
would just teach players to stop dodging. Neither the near-miss nor the
combo-shield mercy forgives a bomb hit: streak insurance covers a fumbled catch,
not walking into a bomb.

Bombs **never drift lanes** (`targetLane === lane`, pinned by a test on L24, the
level with both the heaviest cross-lane and hazard pressure). A bomb that changes
lanes mid-fall is a trap, not a decision. It reads as a dark spiked mine with a
hot core, a pulsing red aura, and a red danger column marking its lane all the
way down to the floor.

### 14. ~~Multi-catch / golden candy~~ — ✅ SHIPPED
A golden item worth **3 quota ticks and 3× the score** (`GOLDEN_VALUE`), rolled at
6% from **level 3** — deliberately long before bombs arrive at 12, because a new
mechanic should reward before it punishes. It carries a real colour, so it still
has to be *read*; it is a fat bonus, not a free one. `inFlight()` counts it as
three so the spawner can't over-commit a quota it has already promised.

### 15. ~~Speed-run / endless mode~~ — ✅ SHIPPED
`useEndless` + an Endless button on the idle overlay. No quota, so it can never be
cleared — it ends only when the misses do. `fallMs` ramps continuously with
survival time (`0.994^sec`) toward the readable floor and never past it: an
unreadable endless mode is a broken one. The result screen swaps the quota rail
for **score + survival clock**, and the personal best banks to `candy_best_endless`
ranked on **score, not time** — ranking on time would reward standing still and
dodging, which is the opposite of the game. Endless writes no stars and never
moves the campaign frontier.

### 16. ~~Offline / idle chest earnings~~ — ✅ SHIPPED
The chest now keeps filling while the game is **closed**, for up to **8 hours**:
25 → 100 → 250 coins at 3min / 10min / 1h, then +50/hour to a **600-coin cap**. A
capped chest pulses, because money sitting on the table should be impossible to
walk past. Eight hours and not twenty-four, so the optimal play is to come back
*tomorrow morning* — not to skip a week.

The trap here, and the one bug this feature shipped: a player who has never
collected has no timestamp, and reading that as epoch made a **brand-new player's
first chest fully capped at 600 coins** — the largest offline payout in the game,
for never having played. A fresh player is now seeded just past the small-reward
line instead: the chest is waiting on their first session (a cheap early taste of
the meta loop, which is the entire reason it sits on the idle overlay) but it pays
25, not 600.

### 17. ~~Level-start colour preview~~ — ✅ SHIPPED
The first **3** items — kind, colour and lane — are shown as a queue above the
playfield for a **1.6s** grace window before anything spawns, with the board held
completely still so it can actually be read.

The spawner **consumes** the queue it showed rather than re-rolling. A preview
that can diverge from what falls is worse than no preview: it teaches the player
to distrust the one thing trying to help them.

### 18. ~~Post-clear "2× coins" rewarded placement~~ — ✅ SHIPPED
A **2× COINS** button on the Level Complete panel — the highest-intent moment in
the session, since the player is looking at a number they just earned and being
offered double it. Gated on `isRewardedReady`, so it is **hidden rather than
disabled** when no ad can fill: a tappable reward that silently does nothing
spends the player's trust at the exact moment they chose to engage.

The modal emits; only the scene pays, and only after the ad *reports success* —
and it pays the **second half only**, since the first was banked at clear time.
Once taken it says so rather than vanishing, which would just look like a glitch.

---

## Deliberately NOT recommended

- **Lives / energy timers.** They cap session length, and on web portals (where
  there is no push notification to bring players back) they mostly just make
  people leave and not return.
- **More than one interstitial per level.** The current placement (on the Next
  tap, after the result screen) is exactly what the GDD specifies and what
  passes portal review. Adding a second is the fastest route to a rejection.
