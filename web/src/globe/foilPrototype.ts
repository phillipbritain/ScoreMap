// PROTOTYPE (throwaway): holographic foil looks for the hot event indicator (issue #510).
// Score card variants cycle with [ / ] (?foilCard=0..8); pin and card cluster looks cycle with
// { / } (?foilPin=0, A..D). State lives in the URL only so a saved choice never hides a default.

export interface FoilVariant<K extends string = string> {
  key: K
  name: string
  shortName: string
}

export const foilCardVariants = [
  { key: '0', name: 'Today: flame outline E', shortName: 'Today' },
  { key: '1', name: 'Holo rim', shortName: 'Holo rim' },
  { key: '2', name: 'Foil glint', shortName: 'Foil glint' },
  { key: '3', name: 'Prism bevel', shortName: 'Prism bevel' },
  { key: '4', name: 'Holo glass', shortName: 'Holo glass' },
  { key: '5', name: 'Shine sweep', shortName: 'Shine sweep' },
  { key: '6', name: 'Sparkle foil', shortName: 'Sparkle foil' },
  { key: '7', name: 'Over-content foil', shortName: 'Over-content' },
  { key: '8', name: 'Hover: glass + rim', shortName: 'Hover' },
] as const satisfies readonly FoilVariant[]

export type FoilCardKey = (typeof foilCardVariants)[number]['key']

export const foilPinVariants = [
  { key: '0', name: 'Today: gentle crawl', shortName: 'Today' },
  { key: 'A', name: 'Holo ring', shortName: 'Holo ring' },
  { key: 'B', name: 'Holo halo', shortName: 'Holo halo' },
  { key: 'C', name: 'Glint ring', shortName: 'Glint ring' },
  { key: 'D', name: 'Sparkle', shortName: 'Sparkle' },
] as const satisfies readonly FoilVariant[]

export type FoilPinKey = (typeof foilPinVariants)[number]['key']

export const FOIL_CARD_PARAM = 'foilCard'
export const FOIL_PIN_PARAM = 'foilPin'

const cardKeys = new Set<string>(foilCardVariants.map((variant) => variant.key))
const pinKeys = new Set<string>(foilPinVariants.map((variant) => variant.key))

export function parseFoilCardKey(raw: string | null): FoilCardKey {
  return raw && cardKeys.has(raw) ? (raw as FoilCardKey) : '0'
}

export function parseFoilPinKey(raw: string | null): FoilPinKey {
  const normalized = raw?.toUpperCase() ?? null
  return normalized && pinKeys.has(normalized) ? (normalized as FoilPinKey) : '0'
}

export function readFoilParams(search: string = window.location.search): { card: FoilCardKey; pin: FoilPinKey } {
  const params = new URLSearchParams(search)
  return {
    card: parseFoilCardKey(params.get(FOIL_CARD_PARAM)),
    pin: parseFoilPinKey(params.get(FOIL_PIN_PARAM)),
  }
}

let activePin: FoilPinKey = typeof window !== 'undefined' && import.meta.env.DEV ? readFoilParams().pin : '0'
const pinListeners = new Set<() => void>()

export function currentFoilPin(): FoilPinKey {
  return activePin
}

export function setFoilPin(next: FoilPinKey): void {
  if (next === activePin) return
  activePin = next
  for (const listener of pinListeners) listener()
}

export function onFoilPinChange(listener: () => void): () => void {
  pinListeners.add(listener)
  return () => {
    pinListeners.delete(listener)
  }
}

export function applyFoilCardAttribute(card: FoilCardKey): void {
  if (card === '0') {
    delete document.documentElement.dataset.foilCard
  } else {
    document.documentElement.dataset.foilCard = card
  }
}

// Apply initial card attribute on module load in dev so direct links like ?foilCard=4 paint immediately.
if (typeof document !== 'undefined' && import.meta.env.DEV) {
  applyFoilCardAttribute(readFoilParams().card)
}

/**
 * Tracks the pointer over hot score cards for Card variant 8 ("Hover"), updating CSS custom
 * properties so the holo glass sheen and rim angle follow the pointer while hovered. Disabled
 * when reduce motion is on.
 */
export function startFoilHoverTracking(): () => void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let hovered: HTMLElement | null = null

  const clearHovered = () => {
    if (!hovered) return
    delete hovered.dataset.foilHovered
    hovered.style.removeProperty('--foil-pointer-angle')
    hovered.style.removeProperty('--foil-pointer-x')
    hovered.style.removeProperty('--foil-pointer-y')
    hovered = null
  }

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || reducedMotion.matches) {
      clearHovered()
      return
    }
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('.score-card') : null
    const card = target && target.querySelector(':scope > .score-card__hot-indicator') ? target : null
    if (!card) {
      clearHovered()
      return
    }
    if (hovered && hovered !== card) clearHovered()
    hovered = card
    const rect = card.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const nx = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
    const ny = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
    const angle = (Math.atan2(ny - 0.5, nx - 0.5) * (180 / Math.PI) + 90 + 360) % 360
    card.dataset.foilHovered = 'true'
    card.style.setProperty('--foil-pointer-angle', `${angle.toFixed(1)}deg`)
    card.style.setProperty('--foil-pointer-x', `${(nx * 100).toFixed(1)}%`)
    card.style.setProperty('--foil-pointer-y', `${(ny * 100).toFixed(1)}%`)
  }

  const onReducedMotionChange = () => {
    if (reducedMotion.matches) clearHovered()
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true })
  document.addEventListener('pointerleave', clearHovered)
  window.addEventListener('blur', clearHovered)
  reducedMotion.addEventListener('change', onReducedMotionChange)

  return () => {
    clearHovered()
    window.removeEventListener('pointermove', onPointerMove)
    document.removeEventListener('pointerleave', clearHovered)
    window.removeEventListener('blur', clearHovered)
    reducedMotion.removeEventListener('change', onReducedMotionChange)
  }
}

// Rainbow holo spectrum shared across pin and card cluster looks (ADR-0012: indicator's own colors).
const HOLO_STOPS = ['#ff5ec4', '#ffd85e', '#4df7d8', '#5cb8ff', '#b975ff', '#ff5ec4'] as const

export const foilPinFrameMs = 50
export const foilPinFrames = 120 // 6.0 s full cycle at 20 fps

function addRainbowStops(gradient: CanvasGradient): void {
  const step = 1 / (HOLO_STOPS.length - 1)
  for (let i = 0; i < HOLO_STOPS.length; i++) {
    gradient.addColorStop(i * step, HOLO_STOPS[i])
  }
}

function drawFourPointStar(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  arm: number,
  alpha: number,
  tint: string,
): void {
  if (alpha <= 0.02 || arm <= 0.4) return
  context.save()
  context.translate(x, y)

  // Soft tinted bloom behind the star
  const bloom = context.createRadialGradient(0, 0, 0, 0, 0, arm * 1.45)
  bloom.addColorStop(0, '#ffffff')
  bloom.addColorStop(0.45, tint)
  bloom.addColorStop(1, 'transparent')
  context.globalAlpha = alpha * 0.7
  context.fillStyle = bloom
  context.beginPath()
  context.arc(0, 0, arm * 1.45, 0, Math.PI * 2)
  context.fill()

  // Crisp 4-point star
  const waist = arm * 0.24
  context.globalAlpha = alpha
  context.fillStyle = '#ffffff'
  context.beginPath()
  context.moveTo(0, -arm)
  context.quadraticCurveTo(waist * 0.35, -waist * 0.35, arm, 0)
  context.quadraticCurveTo(waist * 0.35, waist * 0.35, 0, arm)
  context.quadraticCurveTo(-waist * 0.35, waist * 0.35, -arm, 0)
  context.quadraticCurveTo(-waist * 0.35, -waist * 0.35, 0, -arm)
  context.closePath()
  context.fill()

  context.restore()
}

export interface PinOutlineSpec {
  size: number
  width: number
  opacity: number
  glowOpacity: number
}

/**
 * Draws holographic foil pin / card cluster indicator variants A–D onto the indicator's 2D canvas,
 * centered at (0, 0) after scale/translate have already been applied.
 */
export function drawFoilPinIndicator(
  context: CanvasRenderingContext2D,
  variant: Exclude<FoilPinKey, '0'>,
  reach: number,
  outline: PinOutlineSpec,
  frame: number,
  reducedMotion: boolean,
): void {
  const phase = reducedMotion ? 0 : frame / foilPinFrames
  const angle = phase * Math.PI * 2
  const ringRadius = reach + 0.5
  const ringWidth = Math.max(1.8, outline.width)

  if (variant === 'A') {
    // A. Holo ring: a thin rainbow ring turning slowly, with a tight subtle rainbow bloom.
    if (outline.size > 0) {
      const bloom = context.createConicGradient(angle, 0, 0)
      addRainbowStops(bloom)
      context.save()
      context.globalAlpha = outline.glowOpacity * 0.65
      context.strokeStyle = bloom
      context.lineWidth = ringWidth + 3.2
      context.filter = 'blur(2.4px)'
      context.beginPath()
      context.arc(0, 0, ringRadius + 0.4, 0, Math.PI * 2)
      context.stroke()
      context.restore()
    }
    const ring = context.createConicGradient(angle, 0, 0)
    addRainbowStops(ring)
    context.globalAlpha = Math.min(1, outline.opacity + 0.05)
    context.strokeStyle = ring
    context.lineWidth = ringWidth
    context.beginPath()
    context.arc(0, 0, ringRadius, 0, Math.PI * 2)
    context.stroke()
    return
  }

  if (variant === 'B') {
    // B. Holo halo: a soft rainbow glow shifting hue, with no hard ring.
    const haloRadius = reach + Math.max(outline.size * 1.25, 8)
    const hueA = (phase * 360) % 360
    const hueB = (hueA + 95) % 360
    const hueC = (hueA + 200) % 360

    // Main hue-shifting concentric glow
    const baseGlow = context.createRadialGradient(0, 0, Math.max(0.5, reach * 0.55), 0, 0, haloRadius)
    baseGlow.addColorStop(0, `hsla(${hueA}, 95%, 72%, 0.92)`)
    baseGlow.addColorStop(0.42, `hsla(${hueB}, 95%, 68%, 0.55)`)
    baseGlow.addColorStop(0.75, `hsla(${hueC}, 95%, 70%, 0.22)`)
    baseGlow.addColorStop(1, 'transparent')
    context.globalAlpha = Math.min(1, outline.glowOpacity * 1.95)
    context.fillStyle = baseGlow
    context.beginPath()
    context.arc(0, 0, haloRadius, 0, Math.PI * 2)
    context.fill()

    // Two gentle orbiting iridescent lobes so the halo feels prismatic, never flat, with zero hard edge.
    const orbit = reach * 0.48
    const lobeRadius = haloRadius * 0.72
    const lobes = [
      { a: angle, hue: (hueA + 40) % 360 },
      { a: angle + Math.PI, hue: (hueA + 185) % 360 },
    ]
    for (const lobe of lobes) {
      const lx = Math.cos(lobe.a) * orbit
      const ly = Math.sin(lobe.a) * orbit
      const grad = context.createRadialGradient(lx, ly, 0, lx, ly, lobeRadius)
      grad.addColorStop(0, `hsla(${lobe.hue}, 100%, 76%, 0.5)`)
      grad.addColorStop(0.55, `hsla(${(lobe.hue + 45) % 360}, 95%, 70%, 0.16)`)
      grad.addColorStop(1, 'transparent')
      context.globalAlpha = Math.min(1, outline.glowOpacity * 1.35)
      context.fillStyle = grad
      context.beginPath()
      context.arc(lx, ly, lobeRadius, 0, Math.PI * 2)
      context.fill()
    }
    return
  }

  if (variant === 'C') {
    // C. Glint ring: a rainbow ring with a white glint running around it.
    const staticAngle = -Math.PI * 0.25
    const glintAngle = reducedMotion ? -Math.PI * 0.75 : ((phase * 2) % 1) * Math.PI * 2 - Math.PI * 0.75

    // Subtle rainbow bloom
    if (outline.size > 0) {
      const bloom = context.createConicGradient(staticAngle, 0, 0)
      addRainbowStops(bloom)
      context.save()
      context.globalAlpha = outline.glowOpacity * 0.55
      context.strokeStyle = bloom
      context.lineWidth = ringWidth + 2.8
      context.filter = 'blur(2px)'
      context.beginPath()
      context.arc(0, 0, ringRadius + 0.3, 0, Math.PI * 2)
      context.stroke()
      context.restore()
    }

    // Crisp rainbow ring
    const ring = context.createConicGradient(staticAngle, 0, 0)
    addRainbowStops(ring)
    context.globalAlpha = Math.min(1, outline.opacity + 0.05)
    context.strokeStyle = ring
    context.lineWidth = ringWidth
    context.beginPath()
    context.arc(0, 0, ringRadius, 0, Math.PI * 2)
    context.stroke()

    // White glint comet arc racing around the ring
    const tailArc = Math.PI * 0.42
    const glint = context.createConicGradient(glintAngle - tailArc, 0, 0)
    glint.addColorStop(0, 'rgba(255, 255, 255, 0)')
    glint.addColorStop(0.11, 'rgba(255, 255, 255, 0.5)')
    glint.addColorStop(0.2, 'rgba(255, 255, 255, 1)')
    glint.addColorStop(0.24, 'rgba(255, 255, 255, 0.45)')
    glint.addColorStop(0.28, 'rgba(255, 255, 255, 0)')
    glint.addColorStop(1, 'rgba(255, 255, 255, 0)')
    context.globalAlpha = 1
    context.strokeStyle = glint
    context.lineWidth = ringWidth + 0.7
    context.beginPath()
    context.arc(0, 0, ringRadius, 0, Math.PI * 2)
    context.stroke()

    // Specular catchlight flare at the glint head
    const headAngle = glintAngle - tailArc + 0.2 * Math.PI * 2
    const hx = Math.cos(headAngle) * ringRadius
    const hy = Math.sin(headAngle) * ringRadius
    const flare = context.createRadialGradient(hx, hy, 0, hx, hy, 3.6)
    flare.addColorStop(0, '#ffffff')
    flare.addColorStop(0.45, 'rgba(255, 255, 255, 0.75)')
    flare.addColorStop(1, 'transparent')
    context.globalAlpha = 0.95
    context.fillStyle = flare
    context.beginPath()
    context.arc(hx, hy, 3.6, 0, Math.PI * 2)
    context.fill()
    return
  }

  // D. Sparkle: a rainbow ring with 3 tiny star glints twinkling at its edge.
  if (outline.size > 0) {
    const bloom = context.createConicGradient(angle * 0.5, 0, 0)
    addRainbowStops(bloom)
    context.save()
    context.globalAlpha = outline.glowOpacity * 0.55
    context.strokeStyle = bloom
    context.lineWidth = ringWidth + 2.6
    context.filter = 'blur(2px)'
    context.beginPath()
    context.arc(0, 0, ringRadius + 0.3, 0, Math.PI * 2)
    context.stroke()
    context.restore()
  }

  const ring = context.createConicGradient(angle * 0.5, 0, 0)
  addRainbowStops(ring)
  context.globalAlpha = Math.min(1, outline.opacity + 0.05)
  context.strokeStyle = ring
  context.lineWidth = ringWidth
  context.beginPath()
  context.arc(0, 0, ringRadius, 0, Math.PI * 2)
  context.stroke()

  // 3 tiny star glints unevenly spaced at the ring's edge, twinkling on staggered cycles.
  const stars = [
    { rad: -0.72, offset: 0.0, speed: 2, tint: '#4df7d8', size: 4.4 },
    { rad: 1.72, offset: 0.37, speed: 3, tint: '#ffd85e', size: 3.9 },
    { rad: 3.72, offset: 0.71, speed: 2, tint: '#ff5ec4', size: 4.1 },
  ]
  const starOrbit = ringRadius + 1.4
  for (const star of stars) {
    const wave = reducedMotion ? 0.85 : Math.pow(Math.max(0, Math.sin((phase * star.speed + star.offset) * Math.PI * 2)), 2)
    const intensity = 0.2 + 0.8 * wave
    const sx = Math.cos(star.rad) * starOrbit
    const sy = Math.sin(star.rad) * starOrbit
    drawFourPointStar(context, sx, sy, star.size * (0.45 + 0.55 * wave), intensity, star.tint)
  }
}
