import { MercatorCoordinate, type CustomLayerInterface, type Map as MapLibreMap } from 'maplibre-gl'
import { theme as defaultTheme, type HotIndicatorHalo, type Theme } from '../theme/tokens'
import { cardClusterReach, type CardLayoutDrawing, type DrawnCardCluster, type DrawnSmallPin, type DrawnVenueCluster } from './cardLayoutLayers'
import { countEm, countGlyphs, countQuads, type GlyphAtlas } from './countGlyphs'
import { radians } from './geo'
import { isBehindGlobe } from './horizon'
import { hotIndicatorExtent, hotIndicatorFrameMs, hotIndicatorGlsl, hotIndicatorPhase, hotIndicatorSpectrum } from './hotIndicator'
import { smallPinReach } from './panelClearance'
import { statusLook } from './statusLook'
import { rgba } from './trailLayer'

export const gatheringLayerId = 'gatherings'

/** What the card layout gathers games into (see cardLayout's Gathering), but for venue dots, which the trail layer draws. */
export type Gatherings = Pick<CardLayoutDrawing, 'venueClusters' | 'cardClusters' | 'smallPins'>

/**
 * A venue cluster, card cluster or small pin where it's drawn on screen now, in pixels, and how near
 * the camera it is, as MapLibre scales what it draws: 1 at the center of the view, less further off
 * (see nearness). A small pin is ringed if its game is selected.
 */
export type GatheringOnScreen = { x: number; y: number; nearness: number } & (
  | ({ kind: 'venueCluster' } & DrawnVenueCluster)
  | ({ kind: 'cardCluster' } & DrawnCardCluster)
  | ({ kind: 'smallPin'; selected: boolean } & DrawnSmallPin)
)

/** The card layout's venue clusters, card clusters and small pins, drawn by the map beneath the place names (ADR-0010). */
export interface GatheringLayer extends CustomLayerInterface {
  /** Draws these from now on. */
  show(gatherings: Gatherings): void
  /** Rings the selected game's small pin, if it shows as one, and the last one's no longer. */
  select(gameId: string | null): void
  /** Where each is drawn on screen now: none behind the globe. */
  drawn(): GatheringOnScreen[]
  /** How far round the spectrum the last frame drew the hot indicators' halos (see hotIndicatorPhase): null if it drew none. */
  hotIndicatorTurn(): number | null
}

const nothing: Gatherings = { venueClusters: [], cardClusters: [], smallPins: [] }

/**
 * The card layout's venue clusters, card clusters and small pins, drawn on the map each frame where
 * their places on the globe are then, as the trails they end at are (see trailLayer): given to a map
 * source as places, they'd need giving again with every change to them, too slow for a pan (each goes
 * to MapLibre's worker to be made into tiles). Their footprints, which keep place names clear of them,
 * stay in the card layout source (see cardLayoutLayers).
 *
 * Drawn as MapLibre would draw them as circle and symbol layers, in the theme's looks (see
 * gatheringShapes), and as it does, smaller further from the camera, all but the hot indicator's halo
 * and the count a little less so. A card cluster's count is written with the font server's own glyphs
 * (see countGlyphs). Each frame that draws a halo asks for another a halo's animation frame later
 * (see hotIndicatorPhase), as long as one shows.
 */
export function gatheringLayer(theme: Theme = defaultTheme): GatheringLayer {
  let map: MapLibreMap | null = null
  let gl: { program: WebGLProgram; buffer: WebGLBuffer; vao: WebGLVertexArrayObject; glyphs: WebGLTexture; uniforms: Uniforms } | null = null
  let shown: Gatherings = nothing
  let selected: string | null = null
  let atlas: GlyphAtlas | null = null
  let atlasLoaded = false
  let turnDrawn: number | null = null
  let nextFrame: ReturnType<typeof setTimeout> | undefined
  let vertices = new Float32Array(16 * 6 * 64)
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const repaint = () => map?.triggerRepaint()
  // Drawn afresh as the viewer turns reduced motion on or off, any halo frame already asked for
  // dropped: with it on, they stand still at once.
  const motionChanged = () => {
    clearTimeout(nextFrame)
    nextFrame = undefined
    repaint()
  }

  const onScreen = (): GatheringOnScreen[] => {
    if (!map) return []
    const at = (lngLat: [number, number]) => {
      if (isBehindGlobe(map!, lngLat)) return null
      const { x, y } = map!.project(lngLat)
      return { x, y, nearness: nearness(map!, lngLat) }
    }
    const placed: GatheringOnScreen[] = []
    for (const cluster of shown.venueClusters) {
      const spot = at(cluster.lngLat)
      if (spot) placed.push({ kind: 'venueCluster', ...cluster, ...spot })
    }
    for (const cluster of shown.cardClusters) {
      const spot = at(cluster.lngLat)
      if (spot) placed.push({ kind: 'cardCluster', ...cluster, ...spot })
    }
    for (const pin of shown.smallPins) {
      const spot = at(pin.lngLat)
      if (spot) placed.push({ kind: 'smallPin', ...pin, ...spot, selected: pin.gameId === selected })
    }
    return placed
  }

  /** Writes these shapes' triangles into the vertices, growing them as need be: how many floats it wrote. */
  const write = (shapes: readonly GatheringShape[], pixelRatio: number): number => {
    const out = { at: 0 }
    for (const shape of shapes) {
      // Each shape is a pair of triangles, or a pair for each of a count's glyphs.
      const needed = out.at + vertexFloats * 6 * (shape.kind === 'count' ? shape.text.length : 1)
      if (needed > vertices.length) {
        const grown = new Float32Array(Math.max(needed, vertices.length * 2))
        grown.set(vertices.subarray(0, out.at))
        vertices = grown
      }
      if (shape.kind === 'circle') circle(vertices, out, shape, pixelRatio)
      else if (shape.kind === 'hotIndicator') hotIndicator(vertices, out, shape)
      else if (atlas) count(vertices, out, shape, atlas, pixelRatio)
    }
    return out.at
  }

  return {
    id: gatheringLayerId,
    type: 'custom',
    renderingMode: '2d',

    onAdd(added, context) {
      map = added
      const program = linkProgram(context)
      const buffer = context.createBuffer()
      const vao = context.createVertexArray()
      context.bindVertexArray(vao)
      context.bindBuffer(context.ARRAY_BUFFER, buffer)
      let offset = 0
      for (const [name, size] of attributes) {
        const location = context.getAttribLocation(program, name)
        context.enableVertexAttribArray(location)
        context.vertexAttribPointer(location, size, context.FLOAT, false, vertexFloats * 4, offset * 4)
        offset += size
      }
      context.bindVertexArray(null)
      const uniform = (name: string) => context.getUniformLocation(program, name)
      const uniforms = {
        viewport: uniform('u_viewport'),
        pixelRatio: uniform('u_pixel_ratio'),
        turn: uniform('u_turn'),
        breathe: uniform('u_breathe'),
        spectrum: uniform('u_spectrum'),
        glyphs: uniform('u_glyphs'),
      }
      context.useProgram(program)
      context.uniform3fv(uniforms.spectrum, hotIndicatorSpectrum(theme).flatMap((color) => rgba(color).slice(0, 3).map((channel) => channel * 255)))
      gl = { program, buffer, vao, glyphs: context.createTexture(), uniforms }
      reducedMotion.addEventListener('change', motionChanged)
      void countGlyphs(added, theme.cluster.count.font.name).then((found) => {
        if (map !== added) return
        atlas = found
        atlasLoaded = false
        added.triggerRepaint()
      })
    },

    onRemove(_removed, context) {
      if (gl) {
        context.deleteProgram(gl.program)
        context.deleteBuffer(gl.buffer)
        context.deleteVertexArray(gl.vao)
        context.deleteTexture(gl.glyphs)
      }
      reducedMotion.removeEventListener('change', motionChanged)
      clearTimeout(nextFrame)
      nextFrame = undefined
      map = gl = atlas = null
    },

    render(context) {
      turnDrawn = null
      if (!map || !gl) return
      const placed = onScreen()
      if (placed.length === 0) return
      const pixelRatio = map.getPixelRatio()
      const phase = hotIndicatorPhase(performance.now(), reducedMotion.matches)
      const shapes = gatheringShapes(placed, theme)
      if (shapes.some((shape) => shape.kind === 'hotIndicator')) {
        turnDrawn = phase.turn
        // The halos' next animation frame; none needed while they stand still.
        if (!reducedMotion.matches && nextFrame === undefined)
          nextFrame = setTimeout(() => {
            nextFrame = undefined
            repaint()
          }, hotIndicatorFrameMs)
      }
      const length = write(shapes, pixelRatio)
      context.useProgram(gl.program)
      context.uniform2f(gl.uniforms.viewport, map.getCanvas().width / pixelRatio, map.getCanvas().height / pixelRatio)
      context.uniform1f(gl.uniforms.pixelRatio, pixelRatio)
      context.uniform1f(gl.uniforms.turn, phase.turn)
      context.uniform1f(gl.uniforms.breathe, phase.breathe)
      context.activeTexture(context.TEXTURE0)
      context.bindTexture(context.TEXTURE_2D, gl.glyphs)
      if (atlas && !atlasLoaded) {
        uploadAtlas(context, atlas)
        atlasLoaded = true
      }
      context.uniform1i(gl.uniforms.glyphs, 0)
      context.bindVertexArray(gl.vao)
      context.bindBuffer(context.ARRAY_BUFFER, gl.buffer)
      context.bufferData(context.ARRAY_BUFFER, vertices.subarray(0, length), context.STREAM_DRAW)
      context.disable(context.DEPTH_TEST)
      context.disable(context.STENCIL_TEST)
      context.drawArrays(context.TRIANGLES, 0, length / vertexFloats)
      context.bindVertexArray(null)
    },

    show(gatherings) {
      const changed = !sameGatherings(gatherings, shown)
      shown = gatherings
      // Each frame draws them where they are then: a new frame is needed only for new ones.
      if (changed) repaint()
    },

    select(gameId) {
      if (gameId === selected) return
      selected = gameId
      repaint()
    },

    drawn: () => onScreen(),

    hotIndicatorTurn: () => turnDrawn,
  }
}

interface Uniforms {
  viewport: WebGLUniformLocation | null
  pixelRatio: WebGLUniformLocation | null
  turn: WebGLUniformLocation | null
  breathe: WebGLUniformLocation | null
  spectrum: WebGLUniformLocation | null
  glyphs: WebGLUniformLocation | null
}

/** Whether two sets of gatherings draw the same. */
function sameGatherings(a: Gatherings, b: Gatherings): boolean {
  const same = <T extends object>(x: readonly T[], y: readonly T[], equal: (p: T, q: T) => boolean) =>
    x.length === y.length && x.every((item, i) => equal(item, y[i]))
  const at = (p: { lngLat: [number, number] }, q: { lngLat: [number, number] }) => p.lngLat[0] === q.lngLat[0] && p.lngLat[1] === q.lngLat[1]
  return (
    same(a.venueClusters, b.venueClusters, (p, q) => at(p, q) && p.color === q.color) &&
    same(a.cardClusters, b.cardClusters, (p, q) =>
      at(p, q) && p.status === q.status && p.color === q.color && p.hotIndicator === q.hotIndicator && p.gameIds.length === q.gameIds.length && p.gameIds.every((id, i) => id === q.gameIds[i]),
    ) &&
    same(a.smallPins, b.smallPins, (p, q) => at(p, q) && p.gameId === q.gameId && p.status === q.status && p.color === q.color && p.hotIndicator === q.hotIndicator)
  )
}

/**
 * How near the camera a place is, as MapLibre scales what it draws there: the camera's distance to
 * the center of the view over its distance to the place (along the view), 1 at the center. On the
 * globe, as on a map tilted away, what's further off is drawn smaller: circles in proportion, and
 * symbols half as much (see gatheringShapes).
 */
function nearness(map: MapLibreMap, lngLat: [number, number]): number {
  const camera = map._camera.projectedCamera
  // How far from the camera along the view a place is, as clip space's w: on the globe's unit sphere,
  // or on the flat map MapLibre turns it into as it zooms in.
  const onSphere = () => {
    const m = camera.projection === 'globe' ? camera.verticalPerspective.modelViewProjectionMatrix : camera.modelViewProjectionMatrix
    const [lng, lat] = [lngLat[0] * radians, lngLat[1] * radians]
    // MapLibre's unit sphere has north on the Y axis and longitude zero on the Z axis (see isBehindGlobe).
    const [x, y, z] = [Math.sin(lng) * Math.cos(lat), Math.sin(lat), Math.cos(lng) * Math.cos(lat)]
    return m[3] * x + m[7] * y + m[11] * z + m[15]
  }
  const onFlatMap = () => {
    const m = camera.projection === 'globe' ? camera.mercator.mercatorMatrix : camera.projection === 'mercator' ? camera.mercatorMatrix : null
    if (!m) return onSphere()
    const { x, y } = MercatorCoordinate.fromLngLat(lngLat)
    return m[3] * x + m[7] * y + m[15]
  }
  let w: number
  if (camera.projection === 'mercator') w = onFlatMap()
  else if (camera.projection !== 'globe' || camera.globeness >= 0.999) w = onSphere()
  else if (camera.globeness <= 0) w = onFlatMap()
  else w = onFlatMap() + (onSphere() - onFlatMap()) * camera.globeness
  return w > 0 ? camera.cameraToCenterDistance / w : 1
}

type Point = { x: number; y: number }

/** Something drawn of a gathering, as MapLibre would draw it in a circle or symbol layer, shrunk by `scale` further from the camera. */
export type GatheringShape =
  | { kind: 'circle'; at: Point; radius: number; strokeWidth: number; blur: number; color: string; opacity: number; stroke: string; strokeOpacity: number; scale: number }
  | { kind: 'hotIndicator'; at: Point; reach: number; halo: HotIndicatorHalo; opacity: number; scale: number }
  | { kind: 'count'; at: Point; text: string; size: number; color: string; opacity: number; scale: number }

/**
 * What's drawn of these gatherings, from the bottom up as the map's layers for them were stacked, in
 * the theme's looks:
 *
 * - Venue clusters, every one's ring, then every one's dot, as the trail layer draws a venue dot: in
 *   its games' color dimmed by the status it shows as, with no count, as its games' cards are on screen.
 * - Card clusters: every one's glow, as wide beyond its disc as a small pin's of its status and as
 *   strong as the theme's share of it; then the hot indicator's halo of one holding a hot game with no
 *   room, faded as the cluster is; then every one's disc and outline, in its games' color, faded by the
 *   status it shows as; then every one's count, unfaded.
 * - Small pins: every one's glow, then the halos, then every one's core and ring, Live on top (see
 *   stacking), then the selected game's ring, in the theme's selection color, out to as far as a small
 *   pin reaches (see panelClearance).
 *
 * Circles shrink with nearness, as MapLibre's circle layers scale with the map; halos and counts half as
 * much, as its symbols do. Halos and counts lower on screen draw over those above, as its symbols do.
 */
export function gatheringShapes(placed: readonly GatheringOnScreen[], theme: Theme = defaultTheme): GatheringShape[] {
  const { cluster, pin, trail, selection } = theme
  const shapes: GatheringShape[] = []
  const symbolScale = (nearness: number) => Math.min(4, Math.max(0, 0.5 + 0.5 * nearness))
  const circle = (at: GatheringOnScreen, radius: number, look: Partial<Extract<GatheringShape, { kind: 'circle' }>>): GatheringShape => ({
    kind: 'circle',
    at: { x: at.x, y: at.y },
    radius,
    strokeWidth: 0,
    blur: 0,
    color: 'transparent',
    opacity: 1,
    stroke: 'transparent',
    strokeOpacity: 1,
    scale: at.nearness,
    ...look,
  })
  const byY = <T extends { y: number }>(items: readonly T[]) => [...items].sort((a, b) => a.y - b.y)
  const venueClusters = placed.filter((at) => at.kind === 'venueCluster')
  const cardClusters = placed.filter((at) => at.kind === 'cardCluster')
  const smallPins = placed.filter((at) => at.kind === 'smallPin')

  for (const at of venueClusters) shapes.push(circle(at, trail.venue.ring.radius, { strokeWidth: trail.venue.ring.width, stroke: at.color }))
  for (const at of venueClusters) shapes.push(circle(at, trail.venue.radius, { color: at.color }))

  const reach = cardClusterReach(theme)
  for (const at of cardClusters) {
    const { glow, core } = statusLook(theme, at.status)
    // The cluster's wider disc needs the same span outside its edge as the small pin's glow.
    const radius = glow.radius === 0 ? 0 : Math.max(0, glow.radius + reach - core.radius - core.ring)
    shapes.push(circle(at, radius, { color: at.color, blur: 1, opacity: glow.opacity * cluster.glowOpacity }))
  }
  for (const at of byY(cardClusters))
    if (at.hotIndicator)
      shapes.push({ kind: 'hotIndicator', at: { x: at.x, y: at.y }, reach, halo: cluster.hotIndicator, opacity: statusLook(theme, at.status).clusterOpacity, scale: symbolScale(at.nearness) })
  for (const at of cardClusters) {
    const opacity = statusLook(theme, at.status).clusterOpacity
    // As wide as the cluster reaches, outline and all: the outline is drawn outside the disc.
    shapes.push(circle(at, reach - cluster.outlineWidth, { color: at.color, opacity, strokeWidth: cluster.outlineWidth, stroke: at.color, strokeOpacity: opacity }))
  }
  for (const at of byY(cardClusters))
    shapes.push({ kind: 'count', at: { x: at.x, y: at.y }, text: String(at.gameIds.length), size: cluster.count.size, color: cluster.count.color ?? at.color, opacity: 1, scale: symbolScale(at.nearness) })

  for (const at of smallPins) {
    const { glow } = statusLook(theme, at.status)
    shapes.push(circle(at, glow.radius, { color: at.color, blur: 1, opacity: glow.opacity }))
  }
  for (const at of byY(smallPins)) {
    if (!at.hotIndicator) continue
    const { core } = statusLook(theme, at.status)
    shapes.push({ kind: 'hotIndicator', at: { x: at.x, y: at.y }, reach: core.radius + core.ring, halo: pin.hotIndicator, opacity: 1, scale: symbolScale(at.nearness) })
  }
  // Live on top (see stacking); a stable sort keeps the rest in order.
  for (const at of [...smallPins].sort((a, b) => statusLook(theme, a.status).stacking - statusLook(theme, b.status).stacking)) {
    const { core } = statusLook(theme, at.status)
    shapes.push(circle(at, core.radius, { color: core.color ?? at.color, opacity: core.opacity, strokeWidth: core.ring, stroke: at.color }))
  }
  for (const at of smallPins)
    if (at.selected) shapes.push(circle(at, smallPinReach - selection.width, { strokeWidth: selection.width, stroke: selection.color }))
  return shapes
}

// Each vertex: where it is on screen (2), where it is in its shape (2), and four each of the shape's
// colors and sizes, by its kind (see the fragment shader).
const attributes: [string, number][] = [
  ['a_pos', 2],
  ['a_local', 2],
  ['a_fill', 4],
  ['a_stroke', 4],
  ['a_shape', 4],
]
const vertexFloats = attributes.reduce((sum, [, size]) => sum + size, 0)

const circleKind = 0
const hotIndicatorKind = 1
const glyphKind = 2

type Rgba = [number, number, number, number]

const premultiplied = ([r, g, b, a]: Rgba, opacity: number): Rgba => {
  const alpha = a * opacity
  return [r * alpha, g * alpha, b * alpha, alpha]
}

/** A quad's two triangles, from its corners' vertices: top left, top right, bottom left, bottom right. */
function quad(out: Float32Array, cursor: { at: number }, corners: readonly (readonly number[])[]): void {
  for (const corner of [corners[0], corners[1], corners[2], corners[2], corners[1], corners[3]]) {
    out.set(corner, cursor.at)
    cursor.at += vertexFloats
  }
}

/**
 * A circle `radius` pixels across with a stroke `strokeWidth` wide outside it, blurred by `blur` (a
 * share of its radius), as MapLibre draws a circle layer's, its whole shrunk by `scale`.
 */
function circle(out: Float32Array, cursor: { at: number }, shape: Extract<GatheringShape, { kind: 'circle' }>, pixelRatio: number): void {
  const { at, radius, strokeWidth, blur, color, opacity, stroke, strokeOpacity, scale } = shape
  const reach = radius + strokeWidth
  if (reach <= 0 || (opacity === 0 && (strokeWidth === 0 || strokeOpacity === 0))) return
  const fill = premultiplied(rgba(color), opacity)
  const strokeColor = premultiplied(rgba(stroke), strokeOpacity)
  // MapLibre's circle smooths its edge over a pixel of its unscaled size, or blurs it further.
  const antialiasBlur = -Math.max(1 / pixelRatio / reach, blur)
  const kind = [circleKind, radius / reach, antialiasBlur, strokeWidth]
  const across = reach * scale
  const corner = (ex: number, ey: number) => [at.x + ex * across, at.y + ey * across, ex, ey, ...fill, ...strokeColor, ...kind]
  quad(out, cursor, [corner(-1, -1), corner(1, -1), corner(-1, 1), corner(1, 1)])
}

/** The hot indicator's halo (see hotIndicator), drawn in its own pixels, shrunk by `scale`. */
function hotIndicator(out: Float32Array, cursor: { at: number }, { at, reach, halo, opacity, scale }: Extract<GatheringShape, { kind: 'hotIndicator' }>): void {
  const extent = hotIndicatorExtent(reach, halo) + 1
  const corner = (ex: number, ey: number) => [at.x + ex * extent * scale, at.y + ey * extent * scale, ex * extent, ey * extent, halo.opacity, reach, halo.size, opacity, 0, 0, 0, 0, hotIndicatorKind, 0, 0, 0]
  quad(out, cursor, [corner(-1, -1), corner(1, -1), corner(-1, 1), corner(1, 1)])
}

/**
 * A count, each glyph's signed distance field drawn as MapLibre draws text's (see countQuads): its
 * edge at the field's 0.75, smoothed over a share of a pixel that shrinks as the text grows.
 */
function count(out: Float32Array, cursor: { at: number }, { at, text, size, color, opacity, scale }: Extract<GatheringShape, { kind: 'count' }>, atlas: GlyphAtlas, pixelRatio: number): void {
  const fontScale = (size * scale) / countEm
  const gamma = 0.105 / pixelRatio / fontScale
  const fill = premultiplied(rgba(color), opacity)
  for (const { x, y, w, h, tex } of countQuads(text, atlas)) {
    const corner = (cx: number, cy: number) => [
      at.x + (x + cx * w) * fontScale,
      at.y + (y + cy * h) * fontScale,
      (tex.x + cx * tex.w) / atlas.width,
      (tex.y + cy * tex.h) / atlas.height,
      ...fill,
      0,
      0,
      0,
      0,
      glyphKind,
      gamma,
      0,
      0,
    ]
    quad(out, cursor, [corner(0, 0), corner(1, 0), corner(0, 1), corner(1, 1)])
  }
}

/** The digits' fields as a one-channel texture, smoothed between texels as MapLibre's glyphs are. */
function uploadAtlas(gl: WebGL2RenderingContext, atlas: GlyphAtlas): void {
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, atlas.width, atlas.height, 0, gl.RED, gl.UNSIGNED_BYTE, atlas.data)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
}

const vertexShader = `#version 300 es
in vec2 a_pos;
in vec2 a_local;
in vec4 a_fill;
in vec4 a_stroke;
in vec4 a_shape;
uniform vec2 u_viewport;
out vec2 v_local;
out vec4 v_fill;
out vec4 v_stroke;
out vec4 v_shape;
void main() {
  v_local = a_local;
  v_fill = a_fill;
  v_stroke = a_stroke;
  v_shape = a_shape;
  gl_Position = vec4(a_pos.x / u_viewport.x * 2.0 - 1.0, 1.0 - a_pos.y / u_viewport.y * 2.0, 0.0, 1.0);
}`

// A circle's edges as MapLibre's circle shader works them out (as the trail layer's); the hot
// indicator's halo (see hotIndicator); and a glyph's edge as MapLibre's text shader works it out.
const fragmentShader = `#version 300 es
precision highp float;
in vec2 v_local;
in vec4 v_fill;
in vec4 v_stroke;
in vec4 v_shape;
uniform float u_pixel_ratio;
uniform float u_turn;
uniform float u_breathe;
uniform sampler2D u_glyphs;
out vec4 fragColor;
${hotIndicatorGlsl}
void main() {
  if (v_shape.x < 0.5) {
    float extrudeLength = length(v_local);
    float antialiasedBlur = v_shape.z;
    float opacityT = smoothstep(0.0, antialiasedBlur, extrudeLength - 1.0);
    float colorT = v_shape.w < 0.01 ? 0.0 : smoothstep(antialiasedBlur, 0.0, extrudeLength - v_shape.y);
    fragColor = opacityT * mix(v_fill, v_stroke, colorT);
  } else if (v_shape.x < 1.5) {
    fragColor = hotIndicator(v_local, v_fill.xyz, u_turn, u_breathe) * v_fill.w;
  } else {
    float dist = texture(u_glyphs, v_local).r;
    float gamma = v_shape.y;
    fragColor = v_fill * smoothstep(0.75 - gamma, 0.75 + gamma, dist);
  }
  if (fragColor.a < 0.5 / 255.0) discard;
}`

function linkProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const shader = (type: number, source: string) => {
    const made = gl.createShader(type)!
    gl.shaderSource(made, source)
    gl.compileShader(made)
    if (!gl.getShaderParameter(made, gl.COMPILE_STATUS)) throw new Error(`Gathering shader: ${gl.getShaderInfoLog(made)}`)
    return made
  }
  const program = gl.createProgram()
  gl.attachShader(program, shader(gl.VERTEX_SHADER, vertexShader))
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragmentShader))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Gathering program: ${gl.getProgramInfoLog(program)}`)
  return program
}
