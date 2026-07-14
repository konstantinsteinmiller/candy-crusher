# Art TODO — drop-in assets

**How this works:** every drawable has a stable key. Drop a file at the exact
path below into `public/images/` and it replaces the built-in procedural art on
the next load. **No code change, no manifest edit, no rebuild step.**

- `.webp` is tried first, then `.png`.
- A file only counts if it actually decodes, so a broken or half-uploaded file
  silently falls back instead of showing a black box.
- Missing assets are a non-event — **the game is complete and shippable right
  now on its procedural art.** This list is polish, not blockers.
- Everything is drawn on a **transparent** background and gets its neon aura
  added by the renderer. Don't bake glow into the sprite — you'll get it twice.

Palette. The four game colours are load-bearing: an item must read instantly as
exactly one of these, from across the screen, at speed.

| Colour | Core | Glow | Rim |
| --- | --- | --- | --- |
| green | `#3cff8f` | `#00ff9d` | `#c9ffe4` |
| pink | `#ff3df0` | `#ff00d4` | `#ffcaf7` |
| blue | `#3cc9ff` | `#00b3ff` | `#c9f0ff` |
| yellow | `#ffd23c` | `#ffc400` | `#fff2c9` |

---

## 1. Falling items — Theme A: Fruit (highest priority)

Used by levels 1–3, 6–7, 10–11, 14–15, 18–19, 22–23.

| Path | Size | Spec | Current fallback |
| --- | --- | --- | --- |
| `public/images/item-fruit-green.webp` | 256×256 | Striped melon / fruit slice, bright rind, one specular highlight top-left | Procedural striped disc |
| `public/images/item-fruit-pink.webp` | 256×256 | ” | ” |
| `public/images/item-fruit-blue.webp` | 256×256 | ” | ” |
| `public/images/item-fruit-yellow.webp` | 256×256 | ” | ” |

**Style:** centred, circular silhouette filling ~68% of the canvas. The renderer
scales it as a circle, so a tall or off-centre sprite will look like it is
floating off its own aura. Chunky and high-contrast — it has to be readable at
~40px on a phone while moving.

## 2. Falling items — Theme B: Bakery

Used by levels 4–5, 8–9, 12–13, 16–17, 20–21, 24.

| Path | Size | Spec | Current fallback |
| --- | --- | --- | --- |
| `public/images/item-bakery-green.webp` | 256×256 | Sprinkled donut, colour-coded glowing ring, punched-out hole | Procedural donut + sprinkles |
| `public/images/item-bakery-pink.webp` | 256×256 | ” | ” |
| `public/images/item-bakery-blue.webp` | 256×256 | ” | ” |
| `public/images/item-bakery-yellow.webp` | 256×256 | ” | ” |

## 3. The bomb — the one item you must NOT catch

Introduced at level 12. Standing in its lane is the mistake, and no facet colour
saves you.

| Path | Size | Spec | Current fallback |
| --- | --- | --- | --- |
| `public/images/item-bomb.webp` | 256×256 | One sprite. **No colour and no theme variants** | Dark spiked mine, red rim, hot orange core |

⚠️ Deliberately **colour-agnostic**. The moment it reads as "a candy of some
colour", the mechanic is dead — the player will try to match it. It must read as
obviously *not food*, at speed, in peripheral vision.

It **spins** instead of bobbing, so author it with no "up" — it has to look right
at every rotation. The renderer adds the pulsing red aura and the red danger
column down its lane; don't bake either in.

## 4. Golden candy — worth 3×

Introduced at level 3, rolled at 6%.

| Path | Size | Spec | Current fallback |
| --- | --- | --- | --- |
| `public/images/item-golden-green.webp` | 256×256 | Its colour first, gold second | Themed item sprite + gold shell and sheen |
| `public/images/item-golden-pink.webp` | 256×256 | ” | ” |
| `public/images/item-golden-blue.webp` | 256×256 | ” | ” |
| `public/images/item-golden-yellow.webp` | 256×256 | ” | ” |

⚠️ Golden candy **still carries a real colour and still has to be matched** — it
is a fat bonus, not a free one. If the gold treatment swamps the hue, the player
cannot tell which facet to turn up and a reward turns into a trap. Read the hue
from across the room; read the gold second.

Theme-agnostic — one set covers fruit and bakery levels alike (the gold *is* its
theme).

## 5. Cube facets

| Path | Size | Spec | Current fallback |
| --- | --- | --- | --- |
| `public/images/cube-facet-green.webp` | 256×256 | Square texture — the renderer **clips it to a triangle** (centre + one edge) | Opaque neon gradient, lit outer edge → dark centre |
| `public/images/cube-facet-pink.webp` | 256×256 | ” | ” |
| `public/images/cube-facet-blue.webp` | 256×256 | ” | ” |
| `public/images/cube-facet-yellow.webp` | 256×256 | ” | ” |

⚠️ The facet is **clipped to a triangle**, not drawn as one. Author a full square
and expect only the centre-to-edge triangle to survive. Keep it low-detail: at
play size a facet is ~45px, and the face currently facing UP already gets a white
rim + brightness boost from the renderer — don't bake either into the texture.

## 6. Scenery (optional)

| Path | Size | Spec | Current fallback |
| --- | --- | --- | --- |
| `public/images/background.webp` | 1080×1920 | Full-bleed backdrop, **cover-fitted** — keep anything important away from the edges | Procedural gradient + perspective grid + horizon bloom |
| `public/images/guide-node.webp` | 64×64 | One glowing circular node for the border tracks | Procedural white glow dot |

The background sits UNDER the neon borders and the guide-node tracks. It has to
stay dark and low-contrast: items are read by colour, and a busy background
destroys that read. If in doubt, don't ship one — the procedural grid is doing
real work.

---

## Not needed as assets

Deliberately procedural, and should stay that way. These are animated, pooled, or
tinted per-colour at runtime, so a bitmap would be strictly worse:

- particle bursts and shards, the catch bloom, the combo aura
- the cube's rotation, squash-and-stretch, and error shake
- neon borders, the error vignette, praise popups ("NICE" / "EXCELLENT!")
- stars, coins, and all HUD chrome (inline SVG + CSS)
- the six **cube skins** (`useCandySkins.ts`) — these are procedural *materials*
  (rim, fill, gloss, shimmer) layered around the facet colour, not textures. A
  skin cannot express a facet image, and a facet image cannot express a skin.

---

## Priority, if you are only doing some of it

1. **Items — fruit** (§1). Six of the first ten levels use them; it is the first
   thing anyone sees.
2. **The bomb** (§3). One file, and it is the sprite whose read carries the most
   risk of being misread as food.
3. **Cube facets** (§5). The most-looked-at pixels on the screen.
4. **Items — bakery** (§2), then **golden** (§4).
5. **Scenery** (§6) last, and only if it stays quiet — the procedural grid is
   doing real work and a busy backdrop actively damages the colour read.
