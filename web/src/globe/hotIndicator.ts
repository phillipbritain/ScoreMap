import type { Map as MapLibreMap, StyleImageInterface } from 'maplibre-gl'
import type { Theme } from '../theme/theme'

type HotIndicatorHalo = Theme['components']['Pin']['hotIndicator']
type HotIndicatorSpectrum = Theme['components']['ScoreCard']['hotIndicator']['spectrum']

// Smooth breathing aura: 120 frames, 50 ms apart, once through the spectrum in 6 s.
const frameMs = 50
const frames = 120

/** The spectrum's colors in the order the halo shifts through them, back round to the first. */
const spectrumOrder = ['pink', 'yellow', 'aqua', 'blue', 'violet'] as const satisfies readonly (keyof HotIndicatorSpectrum)[]

/**
 * The hot indicator wrapping a pin or cluster, reaching this far beyond its middle. The image id carries its
 * geometry and colors, so changing the theme asks for a new image. Animation updates its pixels,
 * keeping a single image per size and color rather than filling the atlas with animation frames.
 */
export function hotIndicatorImage(theme: Theme, { size, opacity }: HotIndicatorHalo, reach: number): string {
  const { spectrum } = theme.components.ScoreCard.hotIndicator
  return ['hot-indicator', reach, size, opacity, ...spectrumOrder.map((hue) => spectrum[hue])].join('|')
}

/** Draws hot indicator images as the map needs them; used images schedule their next animation frame. */
export function drawHotIndicatorsOnDemand(map: MapLibreMap): void {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const repaint = () => map.triggerRepaint()
  reducedMotion.addEventListener('change', repaint)
  map.on('remove', () => reducedMotion.removeEventListener('change', repaint))
  map.setMissingStyleImageResolver((id) => {
    const [kind, reach, size, opacity, ...spectrum] = id.split('|')
    if (kind !== 'hot-indicator' || map.hasImage(id)) return
    const pixelRatio = window.devicePixelRatio || 1
    const image = drawnHotIndicator(Number(reach), { size: Number(size), opacity: Number(opacity) }, spectrum, pixelRatio, reducedMotion, repaint)
    if (image) map.addImage(id, image, { pixelRatio })
  })
}

type Rgb = readonly [number, number, number]

/** A CSS color's red, green and blue, as a canvas reads it. */
function rgbOf(context: CanvasRenderingContext2D, color: string): Rgb {
  context.fillStyle = '#000'
  context.fillStyle = color
  const read = String(context.fillStyle)
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(read)
  if (hex) return [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16)]
  const [r = 0, g = 0, b = 0] = (read.match(/[\d.]+/g) ?? []).map(Number)
  return [r, g, b]
}

/**
 * A soft breathing aura in the spectrum's colors around the pin or cluster, with no hard ring, its
 * colors shifting smoothly: a glow fading out from behind the middle to `size` beyond `reach`, and
 * two lobes circling inside it, so it never looks flat.
 */
function drawnHotIndicator(reach: number, halo: HotIndicatorHalo, spectrum: string[], pixelRatio: number, reducedMotion: MediaQueryList, repaint: () => void): StyleImageInterface | null {
  const radius = reach + halo.size
  const orbit = reach * 0.48
  const lobeRadius = radius * 0.72
  const half = Math.ceil(Math.max(radius, orbit + lobeRadius) + 2)
  const side = Math.max(1, Math.round(2 * half * pixelRatio))
  const canvas = document.createElement('canvas')
  canvas.width = side
  canvas.height = side
  const context = canvas.getContext('2d')
  if (!context) return null

  const colors = spectrum.map((color) => rgbOf(context, color))
  /** The spectrum's color this far round it (0 to 1, wrapping), blended between its neighbors, at this alpha. */
  const colorAt = (turn: number, alpha: number) => {
    const at = (((turn % 1) + 1) % 1) * colors.length
    const from = colors[Math.floor(at)]
    const to = colors[(Math.floor(at) + 1) % colors.length]
    const blend = at - Math.floor(at)
    const [r, g, b] = from.map((channel, i) => Math.round(channel + (to[i] - channel) * blend))
    return `rgba(${r}, ${g}, ${b}, ${alpha})`
  }

  const draw = (frame: number) => {
    const turn = frame / frames
    const breathe = reducedMotion.matches ? 1 : 0.85 + 0.15 * Math.sin(turn * 2 * Math.PI * 2)
    context.clearRect(0, 0, side, side)
    context.save()
    context.scale(pixelRatio, pixelRatio)
    context.translate(half, half)

    const glow = context.createRadialGradient(0, 0, Math.max(0.5, reach * 0.55), 0, 0, radius)
    glow.addColorStop(0, colorAt(turn, 0.92))
    glow.addColorStop(0.42, colorAt(turn + 0.26, 0.55))
    glow.addColorStop(0.75, colorAt(turn + 0.56, 0.22))
    glow.addColorStop(1, 'transparent')
    context.globalAlpha = halo.opacity * breathe
    context.fillStyle = glow
    context.beginPath()
    context.arc(0, 0, radius, 0, 2 * Math.PI)
    context.fill()

    for (const [angle, color] of [[0, 0.11], [0.5, 0.51]]) {
      const x = Math.cos((turn + angle) * 2 * Math.PI) * orbit
      const y = Math.sin((turn + angle) * 2 * Math.PI) * orbit
      const lobe = context.createRadialGradient(x, y, 0, x, y, lobeRadius)
      lobe.addColorStop(0, colorAt(turn + color, 0.5))
      lobe.addColorStop(0.55, colorAt(turn + color + 0.125, 0.16))
      lobe.addColorStop(1, 'transparent')
      context.globalAlpha = halo.opacity * 0.7 * breathe
      context.fillStyle = lobe
      context.beginPath()
      context.arc(x, y, lobeRadius, 0, 2 * Math.PI)
      context.fill()
    }
    context.restore()
    return context.getImageData(0, 0, side, side).data
  }

  let previous = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const image: StyleImageInterface = {
    width: side,
    height: side,
    data: draw(0),
    render() {
      // Only images actually used in the current view reach render. Once hidden, an image's last
      // scheduled repaint runs and nothing schedules another. Reduced motion needs no timer.
      if (!reducedMotion.matches && timer === undefined) {
        timer = setTimeout(() => { timer = undefined; repaint() }, frameMs)
      }
      const frame = reducedMotion.matches ? 0 : Math.floor(performance.now() / frameMs) % frames
      if (frame === previous) return false
      previous = frame
      image.data = draw(frame)
      return true
    },
    onRemove() {
      clearTimeout(timer)
      timer = undefined
    },
  }
  return image
}
