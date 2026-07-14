// ─── Candy Crusher renderer ─────────────────────────────────────────────────
//
// Canvas 2D, retro-cyberpunk / neon arcade (GDD 3.1).
//
// **Neon is done with pre-baked glow sprites, not per-frame `shadowBlur`.**
// `ctx.shadowBlur` re-runs a gaussian blur on the CPU for every single draw
// call; with ~10 items + 300 particles that is a guaranteed frame-drop on a
// mid-range phone. Instead we bake each colour's radial bloom into an offscreen
// canvas ONCE and blit it with `globalCompositeOperation = 'lighter'` (additive),
// which is a GPU-friendly composite. Same look, ~40× the throughput.
//
// **Layout is computed, never hard-coded.** `configureGeometry` derives every
// dimension from the current canvas rect minus the safe-area insets, so the
// scene reflows for 320×658 portrait, tablet, desktop and fullscreen without a
// single fixed pixel value.

import {
  game, itemPos, cubeX, phase, combo, cubeFaceY,
  setCubeFaceY, setViewAspect, isPreviewing, PREVIEW_COUNT,
  type Item, type ItemKind
} from '@/use/useCandyGame'
import {
  COLOR_HEX, laneX, LANE_COUNT, LANES,
  type CandyColor, type CandyTheme
} from '@/use/useCandyLevels'
import { artImage } from '@/use/useArtOverrides'
import { activeSkinStyle } from '@/use/useCandySkins'

export interface Insets { top: number; right: number; bottom: number; left: number }

interface Layout {
  cssW: number
  cssH: number
  /** Playfield rect in CSS px (canvas minus safe-area insets minus HUD gutters). */
  x: number; y: number; w: number; h: number
  /** The scale unit every radius derives from — the playfield's short side. */
  unit: number
  cubeHalf: number
  cubeCY: number
  /** y of the cube's top (catching) face, CSS px. */
  faceY: number
  itemR: number
}

/** The cube's CURRENT x in CSS px. Derived from the tweened lane every frame,
 *  so it is not part of the (resize-time) layout. */
const cubeCXNow = (): number => layout.x + cubeX() * layout.w

let layout: Layout = {
  cssW: 0, cssH: 0, x: 0, y: 0, w: 0, h: 0,
  unit: 0, cubeHalf: 0, cubeCY: 0, faceY: 0, itemR: 0
}

export const getLayout = (): Layout => layout

/**
 * Recompute the scene layout. Call on mount and on every resize / orientation
 * change. Also republishes the two values the ENGINE needs back from the
 * renderer (the normalised face height and the playfield aspect), because the
 * engine is resolution-agnostic and can't derive them itself.
 */
export const configureGeometry = (
  cssW: number,
  cssH: number,
  insets: Insets,
  /** Extra bottom space to keep clear, in CSS px. Level 1 shows the controls
   *  legend down there, and the playfield must sit ABOVE it — otherwise the
   *  cube and the candy's landing zone are drawn underneath a UI panel. */
  reserveBottom = 0
): void => {
  // Gutters: leave room for the target bar + miss meter + score on top, and the
  // progress slider under the cube. Expressed as fractions so they scale with
  // the viewport instead of colliding on a short one.
  //
  // The playfield's TOP edge is where the spawn nodes are drawn, so this gutter
  // is what keeps the falling candy clear of the HUD text above it.
  const topGutter = insets.top + cssH * 0.16
  const bottomGutter = insets.bottom + cssH * 0.06 + reserveBottom
  const sideGutter = 0

  const x = insets.left + sideGutter
  const y = topGutter
  const w = Math.max(1, cssW - insets.left - insets.right - sideGutter * 2)
  const h = Math.max(1, cssH - topGutter - bottomGutter)
  const unit = Math.min(w, h)

  // The cube is sized to comfortably fit a lane without touching its neighbours
  // — at three lanes across a narrow portrait board, a cube sized off `unit`
  // alone would visually bleed into the lane next door and make the player's own
  // position ambiguous.
  const laneGap = (laneX(1) - laneX(0)) * w
  const cubeHalf = Math.min(unit * 0.105, laneGap * 0.34)
  const cubeCY = y + h * 0.84
  const faceY = cubeCY - cubeHalf

  layout = {
    cssW, cssH, x, y, w, h, unit,
    cubeHalf, cubeCY, faceY,
    itemR: Math.min(unit * 0.058, laneGap * 0.2)
  }

  // Hand the engine what only the renderer knows.
  setCubeFaceY((faceY - y) / h)
  setViewAspect(w / h)
}

// ─── Sprite cache ───────────────────────────────────────────────────────────

const SPRITE_PX = 160
const spriteCache = new Map<string, HTMLCanvasElement>()

const makeCanvas = (size: number): HTMLCanvasElement => {
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  return c
}

/** Reusable full-screen scratch layer for the tutorial scrim. Allocated once and
 *  resized only when the viewport changes — a fresh canvas per frame would churn
 *  a screen's worth of memory 60 times a second. */
let scrim: HTMLCanvasElement | null = null
const scrimCanvas = (w: number, h: number): HTMLCanvasElement => {
  if (!scrim) scrim = document.createElement('canvas')
  if (scrim.width !== Math.round(w) || scrim.height !== Math.round(h)) {
    scrim.width = Math.round(w)
    scrim.height = Math.round(h)
  }
  return scrim
}

/** Radial bloom in `hex`, baked once. Blitted additively — this IS the neon. */
const glowSprite = (hex: string): HTMLCanvasElement => {
  const key = `glow:${hex}`
  const hit = spriteCache.get(key)
  if (hit) return hit

  const c = makeCanvas(SPRITE_PX)
  const g = c.getContext('2d')!
  const r = SPRITE_PX / 2
  const grad = g.createRadialGradient(r, r, 0, r, r, r)
  grad.addColorStop(0, hexA(hex, 0.95))
  grad.addColorStop(0.28, hexA(hex, 0.45))
  grad.addColorStop(0.6, hexA(hex, 0.12))
  grad.addColorStop(1, hexA(hex, 0))
  g.fillStyle = grad
  g.fillRect(0, 0, SPRITE_PX, SPRITE_PX)

  spriteCache.set(key, c)
  return c
}

/** `#rrggbb` + alpha → `rgba()`. */
const hexA = (hex: string, a: number): string => {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

/** Cycling rim hue for the holographic skin. Kept OUT of the four gameplay
 *  colours' business — it only ever paints the rim, never a facet fill. */
const shimmerHue = (t: number): string =>
  `hsl(${Math.round((t * 60) % 360)}, 100%, 78%)`

/** Scale a hex colour's brightness, staying OPAQUE. Used for the cube facets:
 *  shading them with a translucent black would let the near-black cube body
 *  bleed through and turn every neon face muddy grey — the colours have to stay
 *  fully saturated, just darker or lighter. */
const shade = (hex: string, factor: number): string => {
  const n = parseInt(hex.slice(1), 16)
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  return `rgb(${clamp(((n >> 16) & 255) * factor)}, ${clamp(((n >> 8) & 255) * factor)}, ${clamp((n & 255) * factor)})`
}

/**
 * The falling item, baked once per theme+colour.
 *
 * Theme A (fruit) — a striped melon slice with a bright rind.
 * Theme B (bakery) — a sprinkled donut with a colour-coded glowing ring.
 *
 * A dropped-in override (`public/images/item-<theme>-<colour>.webp`) replaces
 * the body entirely; the aura behind it is still drawn by the scene, so any
 * art the player supplies inherits the neon treatment for free.
 */
const itemSprite = (theme: CandyTheme, color: CandyColor): HTMLCanvasElement => {
  const key = `item:${theme}:${color}`
  const hit = spriteCache.get(key)
  if (hit) return hit

  const c = makeCanvas(SPRITE_PX)
  const g = c.getContext('2d')!
  const { core, edge } = COLOR_HEX[color]
  const cx = SPRITE_PX / 2
  const R = SPRITE_PX * 0.34

  if (theme === 'fruit') {
    // Body
    g.fillStyle = core
    g.beginPath()
    g.arc(cx, cx, R, 0, Math.PI * 2)
    g.fill()

    // Darker stripes, clipped to the body — the GDD's "striped watermelon".
    g.save()
    g.beginPath()
    g.arc(cx, cx, R, 0, Math.PI * 2)
    g.clip()
    g.fillStyle = hexA('#000000', 0.28)
    for (let i = -3; i <= 3; i++) {
      g.save()
      g.translate(cx, cx)
      g.rotate(0.35)
      g.fillRect(i * (R * 0.42) - R * 0.06, -R * 1.4, R * 0.13, R * 2.8)
      g.restore()
    }
    g.restore()

    // Rind + inner highlight
    g.strokeStyle = edge
    g.lineWidth = SPRITE_PX * 0.028
    g.beginPath()
    g.arc(cx, cx, R, 0, Math.PI * 2)
    g.stroke()

    g.fillStyle = hexA('#ffffff', 0.5)
    g.beginPath()
    g.ellipse(cx - R * 0.32, cx - R * 0.36, R * 0.2, R * 0.13, -0.6, 0, Math.PI * 2)
    g.fill()
  } else {
    // Donut: ring body with a punched-out hole.
    g.fillStyle = core
    g.beginPath()
    g.arc(cx, cx, R, 0, Math.PI * 2)
    g.fill()
    g.globalCompositeOperation = 'destination-out'
    g.beginPath()
    g.arc(cx, cx, R * 0.36, 0, Math.PI * 2)
    g.fill()
    g.globalCompositeOperation = 'source-over'

    // Colour-coded glowing rings (outer + inner).
    g.strokeStyle = edge
    g.lineWidth = SPRITE_PX * 0.025
    g.beginPath()
    g.arc(cx, cx, R, 0, Math.PI * 2)
    g.stroke()
    g.lineWidth = SPRITE_PX * 0.018
    g.beginPath()
    g.arc(cx, cx, R * 0.36, 0, Math.PI * 2)
    g.stroke()

    // Sprinkles — deterministic angles so the sprite is stable across bakes.
    const sprinkleHues = ['#ffffff', edge, '#ffe9fb', '#d6fff2']
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + 0.4
      const rr = R * 0.68
      g.save()
      g.translate(cx + Math.cos(a) * rr, cx + Math.sin(a) * rr)
      g.rotate(a * 1.7)
      g.fillStyle = sprinkleHues[i % sprinkleHues.length]!
      g.fillRect(-SPRITE_PX * 0.022, -SPRITE_PX * 0.007, SPRITE_PX * 0.044, SPRITE_PX * 0.014)
      g.restore()
    }
  }

  spriteCache.set(key, c)
  return c
}

/** The bomb. Deliberately NOT candy-shaped and NOT one of the four hues — a
 *  hazard the player could mistake for catchable is a hazard that reads as a bug.
 *  Dark iron body, hot fuse, spikes. */
const bombSprite = (): HTMLCanvasElement => {
  const key = 'bomb'
  const hit = spriteCache.get(key)
  if (hit) return hit

  const c = makeCanvas(SPRITE_PX)
  const g = c.getContext('2d')!
  const cx = SPRITE_PX / 2
  const R = SPRITE_PX * 0.31

  // Spiked mine silhouette — reads as "danger" at a glance, at any size.
  g.fillStyle = '#2b3346'
  g.strokeStyle = '#ff2d55'
  g.lineWidth = SPRITE_PX * 0.022
  g.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    const rr = R * 1.32
    g.moveTo(cx, cx)
    g.lineTo(cx + Math.cos(a) * rr, cx + Math.sin(a) * rr)
  }
  g.stroke()

  const body = g.createRadialGradient(cx - R * 0.3, cx - R * 0.3, R * 0.1, cx, cx, R)
  body.addColorStop(0, '#5b6478')
  body.addColorStop(1, '#141a28')
  g.fillStyle = body
  g.beginPath()
  g.arc(cx, cx, R, 0, Math.PI * 2)
  g.fill()

  g.strokeStyle = '#ff2d55'
  g.lineWidth = SPRITE_PX * 0.026
  g.beginPath()
  g.arc(cx, cx, R, 0, Math.PI * 2)
  g.stroke()

  // Hot core.
  g.fillStyle = '#ff9a3c'
  g.beginPath()
  g.arc(cx, cx, R * 0.26, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#fff2c9'
  g.beginPath()
  g.arc(cx, cx, R * 0.12, 0, Math.PI * 2)
  g.fill()

  spriteCache.set(key, c)
  return c
}

/** Golden candy: the normal sprite under a gold shell. Same silhouette, so it
 *  still reads as CATCHABLE — it just reads as catchable and precious. */
const goldenSprite = (theme: CandyTheme, color: CandyColor): HTMLCanvasElement => {
  const key = `golden:${theme}:${color}`
  const hit = spriteCache.get(key)
  if (hit) return hit

  const c = makeCanvas(SPRITE_PX)
  const g = c.getContext('2d')!
  const cx = SPRITE_PX / 2

  g.drawImage(itemSprite(theme, color), 0, 0)

  // Gold rim + sheen, clipped to the body so it can't halo past the silhouette.
  g.save()
  g.beginPath()
  g.arc(cx, cx, SPRITE_PX * 0.37, 0, Math.PI * 2)
  g.clip()
  g.globalCompositeOperation = 'lighter'
  const sheen = g.createLinearGradient(0, 0, SPRITE_PX, SPRITE_PX)
  sheen.addColorStop(0, 'rgba(255, 210, 60, 0)')
  sheen.addColorStop(0.45, 'rgba(255, 210, 60, 0.55)')
  sheen.addColorStop(0.6, 'rgba(255, 255, 255, 0.35)')
  sheen.addColorStop(1, 'rgba(255, 210, 60, 0)')
  g.fillStyle = sheen
  g.fillRect(0, 0, SPRITE_PX, SPRITE_PX)
  g.restore()

  g.strokeStyle = '#ffd23c'
  g.lineWidth = SPRITE_PX * 0.045
  g.beginPath()
  g.arc(cx, cx, SPRITE_PX * 0.35, 0, Math.PI * 2)
  g.stroke()
  g.strokeStyle = '#fff2c9'
  g.lineWidth = SPRITE_PX * 0.014
  g.beginPath()
  g.arc(cx, cx, SPRITE_PX * 0.35, 0, Math.PI * 2)
  g.stroke()

  spriteCache.set(key, c)
  return c
}

/** The aura colour a falling object gets. Bombs glow red — never one of the four
 *  gameplay hues, which would make them look catchable. */
const itemGlow = (item: { kind: ItemKind; color: CandyColor }): string => {
  if (item.kind === 'bomb') return '#ff2d55'
  if (item.kind === 'golden') return '#ffc400'
  return COLOR_HEX[item.color].glow
}

// ─── Scene ──────────────────────────────────────────────────────────────────

const drawBackground = (ctx: CanvasRenderingContext2D, t: number): void => {
  const { cssW, cssH } = layout

  const bg = artImage('background')
  if (bg) {
    // Cover-fit the supplied background without distorting it.
    const scale = Math.max(cssW / bg.naturalWidth, cssH / bg.naturalHeight)
    const dw = bg.naturalWidth * scale
    const dh = bg.naturalHeight * scale
    ctx.drawImage(bg, (cssW - dw) / 2, (cssH - dh) / 2, dw, dh)
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, cssH)
    grad.addColorStop(0, '#070b1c')
    grad.addColorStop(0.55, '#0a1030')
    grad.addColorStop(1, '#04060f')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, cssW, cssH)

    // Perspective floor grid — cheap depth cue, drawn as plain lines.
    ctx.save()
    ctx.globalAlpha = 0.16
    ctx.strokeStyle = '#3cc9ff'
    ctx.lineWidth = 1
    const horizon = cssH * 0.58
    ctx.beginPath()
    for (let i = -10; i <= 10; i++) {
      ctx.moveTo(cssW / 2 + i * cssW * 0.06, horizon)
      ctx.lineTo(cssW / 2 + i * cssW * 0.55, cssH)
    }
    // Receding horizontals, spaced so they bunch toward the horizon.
    for (let i = 1; i <= 9; i++) {
      const p = i / 9
      const yy = horizon + Math.pow(p, 2.2) * (cssH - horizon)
      ctx.moveTo(0, yy)
      ctx.lineTo(cssW, yy)
    }
    ctx.stroke()
    ctx.restore()

    // Slow horizon shimmer.
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.10 + Math.sin(t * 0.8) * 0.03
    const hg = ctx.createRadialGradient(cssW / 2, horizon, 0, cssW / 2, horizon, cssW * 0.6)
    hg.addColorStop(0, 'rgba(60, 201, 255, 0.55)')
    hg.addColorStop(1, 'rgba(60, 201, 255, 0)')
    ctx.fillStyle = hg
    ctx.fillRect(0, 0, cssW, cssH)
    ctx.restore()
  }
}

/**
 * Multi-layered neon borders flanking the screen, plus the vertical guide-node
 * tracks the GDD calls for (white glowing circular tracks, left and right).
 *
 * These are pure scenery — they breathe on a sine and carry no gameplay signal.
 * The information the player actually plays off (which lanes exist, which one
 * they're standing in, which one is about to fire) lives on the lane columns in
 * `drawLanes`, so the borders can stay quiet.
 */
const drawBorders = (ctx: CanvasRenderingContext2D, t: number): void => {
  const { x, y, w, h, unit } = layout
  const right = x + w

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'

  for (const bx of [x, right]) {
    // Bar: three strokes of decreasing width / increasing brightness.
    const layers: Array<[number, string]> = [
      [unit * 0.030, 'rgba(255, 61, 240, 0.10)'],
      [unit * 0.014, 'rgba(255, 61, 240, 0.22)'],
      [unit * 0.004, 'rgba(255, 200, 250, 0.85)']
    ]
    for (const [lw, stroke] of layers) {
      ctx.lineWidth = lw
      ctx.strokeStyle = stroke
      ctx.beginPath()
      ctx.moveTo(bx, y)
      ctx.lineTo(bx, y + h)
      ctx.stroke()
    }

    // Guide-node tracks running down each border, breathing softly.
    const nodes = 9
    for (let i = 0; i < nodes; i++) {
      const ny = y + ((i + 0.5) / nodes) * h
      const pulse = 0.55 + Math.sin(t * 2.2 + i * 0.8) * 0.45
      const r = unit * 0.010 * (0.85 + pulse * 0.35)
      const gs = glowSprite('#ffffff')
      const d = r * 7
      ctx.globalAlpha = 0.2 + pulse * 0.25
      ctx.drawImage(gs, bx - d / 2, ny - d / 2, d, d)
      ctx.globalAlpha = 1
      ctx.fillStyle = 'rgba(255,255,255,0.8)'
      ctx.beginPath()
      ctx.arc(bx, ny, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

/**
 * The three lane columns, their spawn nodes, and the landing pad under the
 * cube's lane.
 *
 * These are not decoration — with the cube now moving, the player has to plan a
 * POSITION as well as a colour, and they can only do that if the lanes are
 * legible. The lane the cube is standing in is lit noticeably brighter so
 * "where am I" is answerable without looking away from the falling candy.
 */
const drawLanes = (ctx: CanvasRenderingContext2D): void => {
  const { x, y, w, h, unit, cubeCY, cubeHalf } = layout
  const node = artImage('guide-node')

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'

  for (const lane of LANES) {
    const nx = x + laneX(lane) * w
    // How "occupied" this lane is by the cube — 1 when the cube sits squarely in
    // it, falling off as it slides away. Driving the highlight off the TWEENED
    // lane means the light travels WITH the cube instead of snapping ahead of it.
    const occupancy = Math.max(0, 1 - Math.abs(game.cubeLaneVisual - lane))

    // Column
    const colGrad = ctx.createLinearGradient(0, y, 0, y + h)
    colGrad.addColorStop(0, `rgba(60, 201, 255, ${0.015 + occupancy * 0.05})`)
    colGrad.addColorStop(1, `rgba(60, 201, 255, ${0.05 + occupancy * 0.16})`)
    ctx.fillStyle = colGrad
    ctx.fillRect(nx - (w / LANE_COUNT) * 0.42, y, (w / LANE_COUNT) * 0.84, h)

    // Rails
    ctx.lineWidth = Math.max(1, unit * 0.002)
    ctx.strokeStyle = `rgba(60, 201, 255, ${0.10 + occupancy * 0.35})`
    ctx.beginPath()
    ctx.moveTo(nx, y)
    ctx.lineTo(nx, cubeCY)
    ctx.stroke()

    // Landing pad at the foot of the lane.
    ctx.strokeStyle = `rgba(60, 201, 255, ${0.18 + occupancy * 0.6})`
    ctx.lineWidth = Math.max(1, unit * 0.004)
    ctx.beginPath()
    ctx.ellipse(nx, cubeCY + cubeHalf * 0.6, cubeHalf * 1.15, cubeHalf * 0.3, 0, 0, Math.PI * 2)
    ctx.stroke()

    // Spawn node — flashes as an item launches from this lane.
    const pulse = game.nodePulse[lane] ?? 0
    const r = unit * 0.011 * (1 + pulse * 1.4)
    if (node) {
      const d = r * 4.5
      ctx.globalAlpha = 0.45 + pulse * 0.55
      ctx.drawImage(node, nx - d / 2, y - d / 2, d, d)
      ctx.globalAlpha = 1
    } else {
      const gs = glowSprite('#ffffff')
      const d = r * (7 + pulse * 8)
      ctx.globalAlpha = 0.2 + pulse * 0.7
      ctx.drawImage(gs, nx - d / 2, y - d / 2, d, d)
      ctx.globalAlpha = 1
      ctx.fillStyle = `rgba(255,255,255,${0.5 + pulse * 0.5})`
      ctx.beginPath()
      ctx.arc(nx, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  ctx.restore()
}

const drawItems = (ctx: CanvasRenderingContext2D): void => {
  const level = game.level
  const { x, y, w, h, itemR } = layout
  const theme = level.theme

  for (const item of game.items) {
    if (item.dead) continue
    const p = itemPos(item, level, cubeFaceY)
    const px = x + p.x * w
    const py = y + p.y * h

    // Items ease up to full size over the first slice of the fall so they
    // don't pop into existence at the spawn node.
    const grow = Math.min(1, item.t * 6)
    const isBomb = item.kind === 'bomb'
    const isGolden = item.kind === 'golden'
    const r = itemR * (0.75 + grow * 0.25) * (isGolden ? 1.12 : 1)
    const glow = itemGlow(item)

    // Aura. A bomb PULSES — a steady glow reads as scenery, and the one thing a
    // bomb must never do is fade into the background.
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    const gs = glowSprite(glow)
    const pulse = isBomb ? 0.72 + Math.sin(game.clock * 9 + item.id) * 0.28 : 1
    const d = r * (isBomb ? 6.0 : 5.2) * pulse
    ctx.globalAlpha = (isGolden ? 0.95 : 0.75) * pulse
    ctx.drawImage(gs, px - d / 2, py - d / 2, d, d)
    ctx.restore()

    // Body (override sprite if the player dropped one in, else procedural).
    // Bombs and golden candy take overrides too: they are the two items whose
    // read matters most, so they are the two most likely to want real art.
    const override = isBomb
      ? artImage('item-bomb')
      : isGolden
        ? artImage(`item-golden-${item.color}` as const)
        : artImage(`item-${theme}-${item.color}` as const)
    const sprite = override ?? (
      isBomb
        ? bombSprite()
        : isGolden
          ? goldenSprite(theme, item.color)
          : itemSprite(theme, item.color)
    )
    const bodyD = r * (override ? 2.4 : 3.0)

    ctx.save()
    ctx.translate(px, py)
    // A bomb SPINS rather than bobbing — a different motion, so it separates from
    // the candy even in peripheral vision.
    ctx.rotate(isBomb ? item.spin * 1.4 : Math.sin(item.spin) * 0.18)
    ctx.drawImage(sprite, -bodyD / 2, -bodyD / 2, bodyD, bodyD)
    ctx.restore()

    // Motion trail: a faint second aura trailing the descent, so fast items
    // read as fast rather than as a teleporting sprite.
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.22
    const td = r * 3.4
    ctx.drawImage(gs, px - td / 2, py - td / 2 - r * 1.1, td, td)
    ctx.restore()

    // A bomb marks the lane it is going to land in, all the way down. You cannot
    // ask a player to get OUT of the way and then hide where the way is.
    if (isBomb) {
      const laneCX = x + laneX(item.targetLane) * w
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.18 + Math.sin(game.clock * 9 + item.id) * 0.1
      ctx.fillStyle = '#ff2d55'
      ctx.fillRect(laneCX - (w / LANE_COUNT) * 0.34, py, (w / LANE_COUNT) * 0.68, layout.cubeCY - py)
      ctx.restore()
    }
  }
}

/**
 * The prism cube (GDD 2.1): a 2D-perspective box whose four triangular facets
 * are split by the square's diagonals. The square has 4-fold symmetry, so a 90°
 * spin lands on an identical silhouette with a different colour on top — which
 * is exactly why the rotation reads as a real cube turning rather than as
 * colours teleporting between fixed faces.
 */
const drawCube = (ctx: CanvasRenderingContext2D): void => {
  const { cubeCY, cubeHalf, unit } = layout
  // Read the cube's x from the TWEENED lane every frame — it is moving now, so
  // it can't come from the resize-time layout.
  const cubeCX = cubeCXNow()

  // Squash-and-stretch on a catch; horizontal shake on a wrong-colour hit.
  const squash = game.squash
  const sx = 1 + squash * 0.16
  const sy = 1 - squash * 0.16
  const shakeX = Math.sin(game.clock * 90) * game.shake * unit * 0.035
  // Bank into the slide — but only just.
  //
  // This started at ~16° and read as the cube violently rocking every time you
  // tapped a direction, which is noise in the exact spot the player is trying to
  // read a colour. The lean's whole job is to whisper "I'm moving"; the lane
  // highlight and the cube's actual x already SAY where it is. 4° is enough to
  // feel and small enough to ignore.
  const lean = Math.max(-0.07, Math.min(0.07, game.cubeLaneVel * 0.016))

  const angle = game.rotVisual * (Math.PI / 2)
  const depth = cubeHalf * 0.34

  ctx.save()
  ctx.translate(cubeCX + shakeX, cubeCY)
  ctx.rotate(lean)

  // Combo aura — the cube visibly heats up as the streak builds.
  if (combo.value > 2 && phase.value === 'playing') {
    const heat = Math.min(1, (combo.value - 2) / 10)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.20 + heat * 0.35
    const gs = glowSprite(heat > 0.6 ? '#ffd23c' : '#ff9a3c')
    const d = cubeHalf * (7 + heat * 3)
    ctx.drawImage(gs, -d / 2, -d / 2, d, d)
    ctx.restore()
  }

  // Perspective: a mild vertical squash sells the "2D perspective box".
  ctx.scale(sx, sy * 0.94)

  // Extruded body beneath the top plate — the box's thickness.
  //
  // The offset is applied in WORLD space (translate, THEN rotate). Offsetting
  // inside the rotated frame instead would spin the thickness around with the
  // cube, so mid-spin the slab juts out sideways and the illusion of a solid
  // object standing on the floor collapses. Depth follows the viewer, not the
  // object.
  // The active cube SKIN. It only ever changes the material — rim, body, sheen,
  // shading. It must never touch the four gameplay colours: those are how the
  // player reads what to catch, and recolouring them would turn a cosmetic into
  // a difficulty modifier (a paid one, at that).
  const skin = activeSkinStyle()

  ctx.save()
  ctx.translate(0, depth)
  ctx.rotate(angle)
  ctx.fillStyle = skin.body
  ctx.beginPath()
  ctx.rect(-cubeHalf, -cubeHalf, cubeHalf * 2, cubeHalf * 2)
  ctx.fill()
  ctx.restore()

  ctx.save()
  ctx.rotate(angle)

  const corners: Array<[number, number]> = [
    [-cubeHalf, -cubeHalf], // 0 TL
    [cubeHalf, -cubeHalf],  // 1 TR
    [cubeHalf, cubeHalf],   // 2 BR
    [-cubeHalf, cubeHalf]   // 3 BL
  ]
  // Which LOCAL facet is currently facing world-up — the catching surface. It
  // gets a brighter fill and a heavier rim so the player can read "what will I
  // catch" off the cube itself, not just off the target bar. This is the single
  // most important read in the game, and because the emphasis rides INSIDE the
  // rotated frame it turns with the cube instead of snapping between faces.
  const upIndex = ((-game.rot % 4) + 4) % 4

  // Facet i occupies the triangle (centre, corner[i], corner[i+1]) — so facet 0
  // is the top edge, 1 the right, 2 the bottom, 3 the left, matching the local
  // direction indices the engine's `topColor()` maths assumes.
  for (let i = 0; i < 4; i++) {
    const a = corners[i]!
    const b = corners[(i + 1) % 4]!
    const color = game.facets[i]!
    const { core, edge } = COLOR_HEX[color]
    const isUp = i === upIndex

    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(a[0], a[1])
    ctx.lineTo(b[0], b[1])
    ctx.closePath()

    const override = artImage(`cube-facet-${color}` as const)
    if (override) {
      ctx.save()
      ctx.clip()
      ctx.drawImage(override, -cubeHalf, -cubeHalf, cubeHalf * 2, cubeHalf * 2)
      ctx.restore()
    } else {
      // Shade from the lit outer edge toward a darker centre so the box reads as
      // a solid, lit object rather than four flat triangles. Opaque stops only —
      // see `shade()`.
      // The skin SHADES the colour; it never replaces it. The up-facing facet is
      // still lifted a step so the catching surface stays the clearest read on
      // screen whatever material the player has equipped.
      const fg = ctx.createLinearGradient(0, 0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
      fg.addColorStop(0, shade(core, skin.fillDark * (isUp ? 1.7 : 1)))
      fg.addColorStop(1, shade(core, skin.fillLight * (isUp ? 1.25 : 1)))
      ctx.fillStyle = fg
      ctx.fill()
    }

    // Every facet gets the same rim. The up-facing one used to take a thick WHITE
    // border on top of that — it read as a hard outline stuck to the cube rather
    // than as light, and it fought the candy for attention. The brightened fill
    // above already says which face is up.
    ctx.strokeStyle = skin.rim === 'auto'
      ? (skin.shimmer ? shimmerHue(game.clock) : edge)
      : skin.rim
    ctx.lineWidth = Math.max(1, unit * 0.004 * skin.rimWidth)
    ctx.stroke()
  }

  // Glossy specular sweep across the top plate — the thing that makes chrome
  // read as chrome and candy read as sugar-glazed. Clipped to the plate so it
  // can't leak past the silhouette.
  if (skin.gloss) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(-cubeHalf, -cubeHalf, cubeHalf * 2, cubeHalf * 2)
    ctx.clip()
    ctx.globalCompositeOperation = 'lighter'
    const gg = ctx.createLinearGradient(-cubeHalf, -cubeHalf, cubeHalf * 0.2, cubeHalf * 0.6)
    gg.addColorStop(0, 'rgba(255,255,255,0)')
    gg.addColorStop(0.42, 'rgba(255,255,255,0.30)')
    gg.addColorStop(0.52, 'rgba(255,255,255,0.06)')
    gg.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = gg
    ctx.fillRect(-cubeHalf, -cubeHalf, cubeHalf * 2, cubeHalf * 2)
    ctx.restore()
  }
  ctx.restore()

  ctx.restore()

  // ── Catching-surface indicator ──
  // Drawn in WORLD space (outside the rotation), because it marks the fixed
  // "up" direction, not a face of the cube. It takes the colour that is
  // currently up, which is the single most important read in the game.
  const upColor = game.facets[((-game.rot % 4) + 4) % 4]!
  const { glow } = COLOR_HEX[upColor]
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const flashAmt = Math.max(0, game.flash)
  ctx.globalAlpha = 0.5 + flashAmt * 0.5
  const gs = glowSprite(glow)
  const d = cubeHalf * 4.2
  ctx.drawImage(gs, cubeCX + shakeX - d / 2, layout.faceY - d / 2, d, d)
  ctx.restore()

  // Error rim on a wrong-colour hit.
  if (game.flash < 0) {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = Math.min(1, -game.flash)
    const eg = glowSprite('#ff2d55')
    const d2 = cubeHalf * 6
    ctx.drawImage(eg, cubeCX + shakeX - d2 / 2, cubeCY - d2 / 2, d2, d2)
    ctx.restore()
  }

  // Shield booster ate a miss — a cold blue bubble, so it can never be confused
  // with the red of an unprotected mistake.
  if (game.shieldFlash > 0.001) {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = Math.min(1, game.shieldFlash) * 0.85
    ctx.strokeStyle = '#3cc9ff'
    ctx.lineWidth = Math.max(1.5, unit * 0.006)
    ctx.beginPath()
    ctx.arc(cubeCX + shakeX, cubeCY, cubeHalf * (1.8 + (1 - game.shieldFlash) * 1.4), 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // Auto-Pilot took the wheel — a quick cyan sweep so the player understands the
  // catch they didn't make was the booster, not a bug.
  if (game.autoPilotFlash > 0.001) {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = Math.min(1, game.autoPilotFlash) * 0.6
    const ag = glowSprite('#3cc9ff')
    const d3 = cubeHalf * 5
    ctx.drawImage(ag, cubeCX + shakeX - d3 / 2, cubeCY - d3 / 2, d3, d3)
    ctx.restore()
  }
}

/**
 * Tutorial spotlight.
 *
 * A dark scrim over the whole board with two holes punched in it: the candy the
 * engine is holding, and the cube. Everything a brand-new player needs to look
 * at, and nothing else.
 *
 * Drawn with `destination-out` on an offscreen-style pass rather than by
 * compositing gradients: punching real holes means the scrim can be genuinely
 * dark without dimming the two things it is trying to point at.
 */
const drawTutorialSpotlight = (ctx: CanvasRenderingContext2D): void => {
  if (!game.tutorialHold) return

  const held = game.items.find((i) => !i.dead && i.t >= 0.5)
  const { cssW, cssH, x, y, w, h, cubeCY, cubeHalf, itemR } = layout

  // The scrim is composited on an OFFSCREEN layer, then blitted over the board.
  //
  // Punching the holes with `destination-out` straight onto the main canvas
  // does not do what it looks like it does: it erases the pixels ALREADY THERE
  // — which is the game — so the candy and the cube come out as black voids,
  // the exact opposite of a spotlight. The holes have to be punched in the
  // scrim while the scrim is alone on its own surface.
  const scrim = scrimCanvas(cssW, cssH)
  const s = scrim.getContext('2d')!
  s.setTransform(1, 0, 0, 1, 0, 0)
  s.clearRect(0, 0, cssW, cssH)

  s.globalCompositeOperation = 'source-over'
  s.fillStyle = 'rgba(2, 4, 12, 0.78)'
  s.fillRect(0, 0, cssW, cssH)

  s.globalCompositeOperation = 'destination-out'
  const punch = (px: number, py: number, r: number): void => {
    const g = s.createRadialGradient(px, py, r * 0.35, px, py, r)
    g.addColorStop(0, 'rgba(0,0,0,1)')
    g.addColorStop(0.7, 'rgba(0,0,0,0.9)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    s.fillStyle = g
    s.beginPath()
    s.arc(px, py, r, 0, Math.PI * 2)
    s.fill()
  }

  if (held) {
    const p = itemPos(held, game.level, cubeFaceY)
    punch(x + p.x * w, y + p.y * h, itemR * 3.8)
  }
  punch(cubeCXNow(), cubeCY, cubeHalf * 3.6)

  ctx.save()
  ctx.drawImage(scrim, 0, 0, cssW, cssH)
  ctx.restore()

  // A pulsing ring around the lane the candy is going to land in — the single
  // clearest way to say "stand HERE" without a word of text.
  if (held) {
    const laneCX = x + laneX(held.targetLane) * w
    const pulse = 0.5 + Math.sin(game.clock * 5) * 0.5
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.35 + pulse * 0.5
    ctx.strokeStyle = COLOR_HEX[held.color].glow
    ctx.lineWidth = Math.max(2, layout.unit * 0.006)
    ctx.beginPath()
    ctx.ellipse(laneCX, cubeCY + cubeHalf * 0.6, cubeHalf * (1.3 + pulse * 0.2), cubeHalf * 0.36, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
}

/**
 * Particles.
 *
 * Two passes, because they composite differently and mixing them is what makes
 * the whole thing read as lit rather than as stickers:
 *
 *   1. `smoke` in NORMAL composite — soot has to OCCLUDE, and an additively
 *      blended dark puff is invisible by definition (adding near-black to the
 *      scene changes nothing). This is why the failure effect needs its own pass.
 *   2. everything else in ADDITIVE (`lighter`) — that's the neon.
 *
 * Each mark's `growth` drives its size over life, so rings expand, smoke swells
 * and sparks shrink to nothing, all from the same integrator.
 */
const drawParticles = (ctx: CanvasRenderingContext2D): void => {
  const { x, y, w, h } = layout

  // ── Pass 1: smoke (normal composite, so it can darken) ──
  ctx.save()
  for (const p of game.particles) {
    if (p.life <= 0 || p.shape !== 'smoke') continue
    const t = 1 - Math.max(0, p.life / p.maxLife) // 0 → 1 over its life
    const px = x + p.x * w
    const py = y + p.y * h
    const size = p.size * w * (1 + (p.growth - 1) * t)

    // Fade in fast, hang, then fade out — a puff that pops in at full opacity
    // reads as a sprite, not as smoke.
    const alpha = Math.min(1, t * 6) * (1 - t) * 0.75
    const g = ctx.createRadialGradient(px, py, 0, px, py, size)
    g.addColorStop(0, hexA(p.color, alpha))
    g.addColorStop(0.55, hexA(p.color, alpha * 0.5))
    g.addColorStop(1, hexA(p.color, 0))
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(px, py, size, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  // ── Pass 2: everything luminous ──
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const p of game.particles) {
    if (p.life <= 0 || p.shape === 'smoke') continue

    const a = Math.max(0, p.life / p.maxLife)
    const t = 1 - a
    const px = x + p.x * w
    const py = y + p.y * h
    const size = p.size * w * (1 + (p.growth - 1) * t)

    switch (p.shape) {
      case 'spark': {
        // A bloom sprite IS the spark — no separate core needed. It stretches
        // slightly as it dies, which reads as energy dissipating.
        const gs = glowSprite(p.color)
        const d = size * (3 + t * 1.6)
        ctx.globalAlpha = Math.min(1, a * 0.95 * p.glow)
        ctx.drawImage(gs, px - d / 2, py - d / 2, d, d)
        break
      }

      case 'ring': {
        // Expanding shockwave: thins as it grows, so it dissipates instead of
        // just getting bigger.
        ctx.globalAlpha = Math.min(1, a * a * p.glow) // quadratic → snappy exit
        ctx.strokeStyle = p.color
        ctx.lineWidth = Math.max(0.6, size * 0.10 * a)
        ctx.beginPath()
        ctx.arc(px, py, size, 0, Math.PI * 2)
        ctx.stroke()
        break
      }

      case 'shard': {
        // Tumbling chip. Drawn as a tapered quad rather than a rect — a plain
        // rectangle spinning reads as a domino; a wedge reads as debris.
        ctx.globalAlpha = a
        ctx.save()
        ctx.translate(px, py)
        ctx.rotate(p.rot)
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.moveTo(-size * 0.5, -size * 0.28)
        ctx.lineTo(size * 0.5, -size * 0.12)
        ctx.lineTo(size * 0.42, size * 0.30)
        ctx.lineTo(-size * 0.44, size * 0.16)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
        break
      }

      case 'star': {
        // 4-point twinkle: two crossed tapered spikes. Cheap, and instantly
        // legible as "sparkle" at 6px.
        ctx.globalAlpha = Math.min(1, a * p.glow)
        ctx.save()
        ctx.translate(px, py)
        ctx.rotate(p.rot)
        ctx.fillStyle = p.color
        const L = size * 1.6
        const W = size * 0.22
        ctx.beginPath()
        ctx.moveTo(0, -L); ctx.lineTo(W, 0); ctx.lineTo(0, L); ctx.lineTo(-W, 0)
        ctx.closePath()
        ctx.fill()
        ctx.beginPath()
        ctx.moveTo(-L, 0); ctx.lineTo(0, -W); ctx.lineTo(L, 0); ctx.lineTo(0, W)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
        break
      }

      case 'streak': {
        // Motion-stretched dash, oriented ALONG its velocity — so it points the
        // way it is actually travelling instead of at a random angle.
        const speed = Math.hypot(p.vx, p.vy)
        const ang = Math.atan2(p.vy * h, p.vx * w)
        const len = size * (1.5 + speed * 6)
        ctx.globalAlpha = Math.min(1, a * p.glow)
        ctx.save()
        ctx.translate(px, py)
        ctx.rotate(ang)
        const g = ctx.createLinearGradient(-len, 0, len * 0.3, 0)
        g.addColorStop(0, hexA(p.color, 0))
        g.addColorStop(1, p.color)
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.moveTo(-len, 0)
        ctx.lineTo(len * 0.3, -size * 0.35)
        ctx.lineTo(len * 0.3, size * 0.35)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
        break
      }
    }
  }
  ctx.restore()
}

/** Giant floating praise popups — "NICE", "EXCELLENT!" (GDD 3.1). */
const drawFloats = (ctx: CanvasRenderingContext2D): void => {
  const { x, y, w, h, unit } = layout

  for (const f of game.floats) {
    if (f.life <= 0) continue
    const p = f.life / f.maxLife
    // Pop in fast, hold, then fade — a linear fade reads as sluggish.
    const alpha = p > 0.75 ? (1 - p) * 4 : Math.min(1, p * 1.6)
    const pop = p > 0.75 ? 1 + (p - 0.75) * 1.6 : 1

    const px = x + f.x * w
    const py = y + f.y * h
    const size = unit * 0.115 * f.scale * pop

    ctx.save()
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha))
    ctx.translate(px, py)
    ctx.font = `900 ${size}px "Angry", system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = 'rgba(255, 61, 240, 0.55)'
    ctx.fillText(f.text, 0, 2)
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = f.color
    ctx.fillText(f.text, 0, 0)
    ctx.restore()
  }
}

/** Red vignette that flashes on a miss. */
const drawErrorGlow = (ctx: CanvasRenderingContext2D): void => {
  if (game.errorGlow <= 0.001) return
  const { cssW, cssH } = layout
  ctx.save()
  ctx.globalAlpha = Math.min(0.55, game.errorGlow * 0.55)
  const g = ctx.createRadialGradient(
    cssW / 2, cssH / 2, Math.min(cssW, cssH) * 0.28,
    cssW / 2, cssH / 2, Math.max(cssW, cssH) * 0.72
  )
  g.addColorStop(0, 'rgba(255, 45, 85, 0)')
  g.addColorStop(1, 'rgba(255, 45, 85, 0.9)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, cssW, cssH)
  ctx.restore()
}

/**
 * Level-start preview: the first few items, shown in their lanes before anything
 * moves.
 *
 * On the heavy cross-lane levels the opening candy could feel like a gotcha
 * before the player had learned to read an arc. This lets them pick a lane
 * *before* the board comes alive — it converts a reaction into a decision, which
 * is the whole difference between "unfair" and "hard".
 *
 * It draws the actual spawn queue, not a guess: the spawner CONSUMES this list,
 * so the preview cannot lie about what is coming.
 */
const drawPreview = (ctx: CanvasRenderingContext2D): void => {
  if (!isPreviewing()) return
  const items = game.preview.slice(0, PREVIEW_COUNT)
  if (items.length === 0) return

  const { x, y, w, h, unit, itemR } = layout
  const theme = game.level.theme

  ctx.save()
  items.forEach((p, i) => {
    // Stagger them down the lane in the order they will arrive, so the queue
    // reads as a queue rather than as three things happening at once.
    const px = x + laneX(p.lane) * w
    const py = y + h * (0.08 + i * 0.075)
    const fade = 1 - i * 0.22
    const bob = Math.sin(game.clock * 3 + i) * unit * 0.006

    const glow = itemGlow(p)
    const r = itemR * 0.8

    ctx.globalCompositeOperation = 'lighter'
    const gs = glowSprite(glow)
    const d = r * 4.4
    ctx.globalAlpha = 0.5 * fade
    ctx.drawImage(gs, px - d / 2, py + bob - d / 2, d, d)

    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 0.85 * fade
    // The preview must show the SAME art the item will fall as, overrides
    // included — a preview that doesn't match what lands teaches distrust.
    const sprite = p.kind === 'bomb'
      ? (artImage('item-bomb') ?? bombSprite())
      : p.kind === 'golden'
        ? (artImage(`item-golden-${p.color}` as const) ?? goldenSprite(theme, p.color))
        : (artImage(`item-${theme}-${p.color}` as const) ?? itemSprite(theme, p.color))
    const bd = r * 2.6
    ctx.drawImage(sprite, px - bd / 2, py + bob - bd / 2, bd, bd)

    // "1st, 2nd, 3rd" — without the order, three items in three lanes is a
    // puzzle rather than a plan.
    ctx.globalAlpha = 0.55 * fade
    ctx.font = `900 ${unit * 0.028}px "Angry", system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#eaf6ff'
    ctx.fillText(String(i + 1), px, py + bob + r * 2.0)
  })
  ctx.restore()
}

/** One frame. `ctx` is expected to be pre-scaled to DPR by the caller. */
export const drawScene = (ctx: CanvasRenderingContext2D): void => {
  const t = game.clock
  ctx.clearRect(0, 0, layout.cssW, layout.cssH)

  drawBackground(ctx, t)
  drawBorders(ctx, t)
  drawLanes(ctx)
  drawItems(ctx)
  drawPreview(ctx)
  drawCube(ctx)
  drawParticles(ctx)
  // The spotlight sits UNDER the float texts (so praise still reads over it) but
  // OVER the board, which is exactly what it is trying to hide.
  drawTutorialSpotlight(ctx)
  drawFloats(ctx)
  drawErrorGlow(ctx)
}

/** Drop every baked sprite. Called when an art override lands so the affected
 *  sprite is re-derived on the next draw. */
export const invalidateSprites = (): void => {
  spriteCache.clear()
  spriteUrlCache.clear()
}

// ─── Candy art for the DOM ──────────────────────────────────────────────────

const spriteUrlCache = new Map<string, string>()

/**
 * The candy's image as a URL the DOM can render, so the HUD can show the ACTUAL
 * candy the level is asking for instead of an abstract coloured dot.
 *
 * It deliberately reuses the exact same sprite the canvas draws — a hand-drawn
 * SVG lookalike in the HUD would drift out of sync with the real art the moment
 * anyone touched either one, and it would ignore drop-in overrides entirely.
 * With this, dropping `item-fruit-pink.webp` into `public/images` updates the
 * falling candy AND its target chip together, for free.
 *
 * Cached: `toDataURL()` re-encodes a PNG every call, which is far too expensive
 * to run from a Vue render function.
 */
export const itemSpriteUrl = (theme: CandyTheme, color: CandyColor): string => {
  const override = artImage(`item-${theme}-${color}` as const)
  if (override) return override.src

  const key = `${theme}:${color}`
  const hit = spriteUrlCache.get(key)
  if (hit) return hit

  const url = itemSprite(theme, color).toDataURL()
  spriteUrlCache.set(key, url)
  return url
}

export type { Item }
