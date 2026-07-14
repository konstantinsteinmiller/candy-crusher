# Game Design Document (GDD)

## 1. Executive Summary
**Project Name:** Candy Crusher
**Target Platform:** Mobile (iOS/Android), Web (HTML5)  
**Genre:** Arcade / Rhythm-Action / Color-Matching Puzzle  
**Core Hook:** A fast-paced, neon-infused arcade game where players rotate a multi-colored prism cube to catch falling thematic items (like watermelons or donuts) based on strict color-matching mechanics. Perfect accuracy, timing, and sequence recognition are rewarded with high scores, star ratings, and progress.

---

## 2. Gameplay Mechanics

### 2.1 Player Character (The Color Prism Cube)
* **Structure:** Located at the bottom of the screen (typically centered or movable based on specific level rules, as seen in Level 11). The cube is represented as a 2D perspective box showing four external colored triangular facets (Green, Pink, Blue, Yellow).
* **Rotation Mechanics:** * The player can rotate the cube's facets to change which color faces **UPWARDS** (the catching surface).
    * **Controls:**
        * **Mobile:** Tap left/right sides of the screen, or swipe to cycle colors.
        * **Web/Desktop:** Click on the screen, or use the **Up Arrow** / **Down Arrow** keys to cycle through the color arrangements sequentially.
* **Feedback Loops:**
    * **Successful Catch:** When a matching item lands on the correct top color facet, a vibrant particle burst occurs matching the item's color theme.
    * **Failure Catch / Miss:** If an item hits the wrong color facet, or is completely missed, the cube performs a horizontal shaking animation, a visual error effect triggers, and negative feedback is registered.

### 2.2 Collectibles (Candy / Themes)
* The falling items change visually based on level themes:
    * **Theme A (Fruit):** Striped watermelons or fruit slices surrounded by glowing colored auras (Pink, Blue, Yellow, Green).
    * **Theme B (Bakery):** Sprinkled neon donuts with distinct color-coded glowing rings.
* **Physics/Movement:** Items spawn from the top of the screen or along fixed vertical guide nodes (white glowing circular tracks on the left and right borders) and descend toward the bottom.

### 2.3 Color Matching & Victory Conditions
* **The Top Bar Requirement:** Each level specifies a distinct quota of items to collect. For example:
    * `2/5` pink items caught.
    * Complex stages (like Level 11) track multiple distinct colors simultaneously (e.g., Pink: ✓, Green: 0/2, Blue: 0/3, Yellow: 0/4).
* **Win Condition:** Collect all required items displayed in the top bar.
* **Scoring & Star System:**
    * **3 Stars (Excellent!):** Achieved through flawless execution. The player must catch every required item without any misses or wrong-color collisions, clearing the level at maximum speed.
    * **2 Stars (Nice/Good):** Cleared the level but with minimal errors/misses.
    * **1 Star:** Cleared the level with multiple mistakes or a heavily reduced scoring rate.

---

## 3. UI and Visual Design

### 3.1 Aesthetics
* **Style:** Retro-cyberpunk / Neon Arcade. Deep black or midnight blue backgrounds contrasted against high-intensity, glowing neon borders and particle systems.
* **UI Assets:**
    * **Level Title:** Displayed in the top right corner (`LEVEL: 4`, `LEVEL: 19`) using a blocky, digital sci-fi font.
    * **Action Feedback Text:** Giant floating text popups such as "**NICE**" or "**EXCELLENT!**" centered on screen to keep player engagement high.
    * **Borders:** Multi-layered neon glowing borders flanking the screen.

### 3.2 Screens Flow
1.  **Gameplay HUD:** Displays the current target queue at the top frame, a pause button (`||`), lateral guide lights, and a bottom slider indicator representing stage progression length.
2.  **Level Complete Screen:**
    * Displays a large "**COMPLETED!**" banner.
    * A central panel featuring the 3-star rating layout.
    * A glowing **Home Button** (red circle with white house icon) to return to main menu.
    * A glowing **Next Button** (green circle with right-pointing arrow) to proceed directly to the next stage.

---

## 4. Game Progression & monetization

### 4.1 Level Architecture
* **Linear Levels:** Increasing speed, more frequent color-switching requirements, and multi-color target tracking queues as levels increase (e.g., Level 19 features faster patterns than Level 4).
* **Dynamic Layout Variations:** Advanced levels can shift the cube's horizontal location (e.g., Level 11 places the cube in the bottom right corner with items curving downward along a non-linear trajectory).

### 4.2 Monetization Integration
* **Interstitial Ads:** Displayed at the natural friction break when a level ENDS — fired *before* the Level Complete / Level Failed screen appears, with the board frozen exactly as the player left it, so the panel is the first thing they see when the ad closes. It is never shown behind a result screen and never fires on the Next tap.
  * *This overrides the original "immediately following the Level Complete screen" wording.* A result screen that appears for a beat and is then buried under an unrequested ad is a known CrazyGames QA rejection, and it robs the player of the moment the whole level was building toward.
  * Capped at one interstitial per **120s** (`INTERSTITIAL_MIN_GAP_MS`) so a player grinding a hard level does not eat a full-screen ad every 30 seconds. When throttled, the result panel simply appears immediately.
  * The GameMonetize / GameDistribution **first-play interstitial** (on the session's first click-to-start) deliberately bypasses the cap — it is a moderation requirement, not a nicety.

## General
In GENERAL for all work: Do your work on a very high-fidelity basis, don't do just good enough! that's important. Make the interactions feel good,
add vfx juice where applicable (take care of optimizing to not overload the CPU/GPU).
Don't take shortcuts to save on tokens or implementation time.

The game starts right into the first scene and has no usual main-menu.

The game needs to be fully responsive (all mobile orientations, min portrait sizes: 320x658px, tablet and desktop sizes) and optimized for mobile portrait and landscape play,
but also tablets and desktop (up to fullscreen). Don't use fixed pixel values if possible, use percentage or vw and vh to define size relations.
Take safe-area into account. Take into account that images are
not selectable like in normal web environments, but allow drag and click events to perform game logic.
Follow web-game standards: fast jump into the game by optimizing hot-path loading and delaying uncritical assets until after
the game has started to show.

Save all state variables in one object named `candy_state`.

## After implementing the game -> Roadmap
create a roadmap(min 15 features/action points, sorted by highest impact, best performance, highest game feel improvements)
for future features that would increase the Day1 retention, the average playtime, the easy-to-pickup and hard-to-put-down
metrics, that increase conversion of new players with actionable implementations suggestions. So that I can tackle these features later if I value them benefical.
