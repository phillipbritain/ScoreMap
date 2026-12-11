import type { RendererMap } from './renderer/rendererMap'
import type { CustomLayerInterface } from './renderer/styleSpec'
import { theme as defaultTheme, type Theme } from '../theme/tokens'
import { comingOpacity, stillComing, type CardComing } from './cardComings'
import { moveLag, stillMoving, type CardMove } from './cardMoves'
import { trailPoints, type FirstLeg } from './trailRoute'

export const trailLayerId = 'trails'

/** A moved card's trail, as the card layout gives it (see cardLayoutLayers' cardLayoutDrawing). */
export interface TrailOnGlobe {
  gameId: string
  /** Its game's color (see gameColor). */
  color: string
  /** The card's venue, which the card sits a fixed way from on screen. */
  venue: [number, number]
  /** Where the trail leaves the card, in pixels from the venue on screen. */
  start: { dx: number; dy: number }
  /** Where it ends: its venue, or the venue cluster it meets others at. */
  end: [number, number]
  /** Whether it ends at a ringed dot of its own, rather than a venue cluster. */
  dot: boolean
  /** Which way it goes first from its card (see trailCorners): straight, unless given. */
  firstLeg?: FirstLeg
  /** Its card coming in or going out, which it fades in or out with (see cardComings). */
  coming?: CardComing
  /** Its card gliding to where it was moved, which its start glides with (see cardMoves). */
  move?: CardMove
}

/** A trail where it's drawn on screen, in pixels. */
export interface TrailOnScreen {
  gameId: string
  from: { x: number; y: number }
  to: { x: number; y: number }
  dot: boolean
  /** Which way it goes first from its card (see trailCorners): straight, unless given. */
  firstLeg?: FirstLeg
  /** How far it's shown, as its card comes in or goes out: 1 when it's neither. */
  opacity?: number
}

/** The moved cards' trails and venue dots, drawn by the map beneath the place names (ADR-0010). */
export interface TrailLayer extends CustomLayerInterface {
  /** Draws these trails from now on. */
  show(trails: readonly TrailOnGlobe[]): void
  /** Draws a game's trail and venue dot bolder, as the pointer is on its card, and the last game's no longer. */
  hover(gameId: string | null): void
  /** Draws the selected game's trail and venue dot bolder, as a hovered one's, and the last one's no longer. */
  select(gameId: string | null): void
  /** Where each trail is drawn on screen now. */
  drawn(): TrailOnScreen[]
}

/**
 * The moved cards' trails, and the ringed dots at the venues they end at, drawn on the map each frame
 * where the cards are then. A trail joins a card, a page element a fixed way from its venue on screen,
 * to a place on the globe: as the globe turns, the trail's end at the card moves on screen just as
 * the card does, which no place on the globe would (the globe's perspective carries it off the card).
 * So they're drawn on screen rather than given to a map source as places, which would need giving
 * again every frame of a pan, too slow for it.
 *
 * Drawn as MapLibre would draw them as lines and circles (see cardLayoutLayers' trail looks, from the
 * theme `theme` gives each frame): a trail is a thin line lit in its game's color, in a soft glow,
 * drawn as a transit map's line (across, up or down and at 45°, its bend rounded off; see trailPoints),
 * to a point ringed in it; while the pointer is on its card, or its game is selected, the trail and dot
 * are bolder, the dot lit in a glow of its own.
 */
export function trailLayer(theme: Theme = defaultTheme): TrailLayer {
  let map: RendererMap | null = null
  let program: WebGLProgram | null = null
  let buffer: WebGLBuffer | null = null
  let vao: WebGLVertexArrayObject | null = null
  let uniforms: { viewport: WebGLUniformLocation | null; pixelRatio: WebGLUniformLocation | null } | null = null
  let trails: readonly TrailOnGlobe[] = []
  let hovered: string | null = null
  let selected: string | null = null
  const triangles = trailVertices()
  // How many floats the buffer holds room for.
  let bufferFloats = 0

  const onScreen = (now = performance.now()): TrailOnScreen[] => {
    if (!map) return []
    return trails.map(({ gameId, venue, start, end, dot, firstLeg, coming, move }) => {
      const at = map!.project(venue)
      const opacity = coming ? comingOpacity(coming, now) : 1
      const lag = move ? moveLag(move, now) : { dx: 0, dy: 0 }
      const from = { x: at.x + start.dx + lag.dx, y: at.y + start.dy + lag.dy }
      const trail: TrailOnScreen = { gameId, from, to: map!.project(end), dot, opacity }
      return firstLeg ? { ...trail, firstLeg } : trail
    })
  }

  return {
    id: trailLayerId,
    type: 'custom',
    renderingMode: '2d',

    onAdd(added, context) {
      map = added
      program = linkProgram(context)
      buffer = context.createBuffer()
      bufferFloats = 0
      vao = context.createVertexArray()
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
      uniforms = { viewport: context.getUniformLocation(program, 'u_viewport'), pixelRatio: context.getUniformLocation(program, 'u_pixel_ratio') }
    },

    onRemove(_removed, context) {
      context.deleteProgram(program)
      context.deleteBuffer(buffer)
      context.deleteVertexArray(vao)
      map = program = buffer = vao = uniforms = null
    },

    render(context) {
      if (!map || !program || !uniforms || trails.length === 0) return
      const pixelRatio = map.getPixelRatio()
      const now = performance.now()
      // While a trail fades in or out with its card, or glides with it, each frame draws it a little further along.
      if (trails.some(({ coming, move }) => (coming && stillComing(coming, now)) || (move && stillMoving(move, now)))) map.triggerRepaint()
      const shapes = trailShapes(onScreen(now), trails.map(({ color }) => color), [hovered, selected], theme)
      writeVertices(triangles, shapes, pixelRatio)
      if (triangles.length === 0) return
      context.useProgram(program)
      context.uniform2f(uniforms.viewport, map.getCanvas().width / pixelRatio, map.getCanvas().height / pixelRatio)
      context.uniform1f(uniforms.pixelRatio, pixelRatio)
      context.bindVertexArray(vao)
      context.bindBuffer(context.ARRAY_BUFFER, buffer)
      // The buffer is made over only when the vertices outgrow it, as large as their array.
      if (bufferFloats < triangles.floats.length) {
        bufferFloats = triangles.floats.length
        context.bufferData(context.ARRAY_BUFFER, bufferFloats * 4, context.DYNAMIC_DRAW)
      }
      context.bufferSubData(context.ARRAY_BUFFER, 0, triangles.floats, 0, triangles.length)
      context.disable(context.DEPTH_TEST)
      context.disable(context.STENCIL_TEST)
      context.drawArrays(context.TRIANGLES, 0, triangles.length / vertexFloats)
      context.bindVertexArray(null)
    },

    show(shown) {
      const changed = !sameTrails(shown, trails)
      trails = shown
      // Each frame draws them where the cards are then: a new frame is needed only for new trails.
      if (changed) map?.triggerRepaint()
    },

    hover(gameId) {
      if (gameId === hovered) return
      hovered = gameId
      map?.triggerRepaint()
    },

    select(gameId) {
      if (gameId === selected) return
      selected = gameId
      map?.triggerRepaint()
    },

    drawn: () => onScreen(),
  }
}

/** Whether these trails are drawn just as those are: each field of each the same. */
export function sameTrails(these: readonly TrailOnGlobe[], those: readonly TrailOnGlobe[]): boolean {
  return these === those || (these.length === those.length && these.every((trail, i) => sameTrail(trail, those[i])))
}

const sameTrail = (a: TrailOnGlobe, b: TrailOnGlobe) =>
  trailFields.every((field) => (sameField[field] as (a: unknown, b: unknown) => boolean)(a[field], b[field]))

const same = (a: unknown, b: unknown) => a === b
const samePlace = (a: [number, number], b: [number, number]) => a[0] === b[0] && a[1] === b[1]
const sameOffset = (a: { dx: number; dy: number }, b: { dx: number; dy: number }) => a.dx === b.dx && a.dy === b.dy
// One for each field, so a field added to TrailOnGlobe needs one too.
const sameField: { [Field in keyof TrailOnGlobe]-?: (a: TrailOnGlobe[Field], b: TrailOnGlobe[Field]) => boolean } = {
  gameId: same,
  color: same,
  venue: samePlace,
  start: sameOffset,
  end: samePlace,
  dot: same,
  firstLeg: same,
  coming: (a, b) => a === b || (!!a && !!b && a.in === b.in && a.at === b.at),
  move: (a, b) => a === b || (!!a && !!b && a.at === b.at && sameOffset(a.from, b.from)),
}
const trailFields = Object.keys(sameField) as (keyof TrailOnGlobe)[]

// Each vertex: where it is on screen (2), where it is in its shape (2), its fill color (4, premultiplied),
// its stroke color (4, premultiplied), and its shape (4: kind, then the kind's sizes).
const attributes: [string, number][] = [
  ['a_pos', 2],
  ['a_local', 2],
  ['a_fill', 4],
  ['a_stroke', 4],
  ['a_shape', 4],
]
const vertexFloats = attributes.reduce((sum, [, size]) => sum + size, 0)

const lineKind = 0
const circleKind = 1

type Point = { x: number; y: number }
type Rgba = [number, number, number, number]

/** A line or a circle of a trail, as MapLibre would draw it in a line or circle layer. */
export type TrailShape =
  | { kind: 'line'; from: Point; to: Point; width: number; blur: number; color: string; opacity: number }
  | { kind: 'circle'; at: Point; radius: number; strokeWidth: number; blur: number; color: string; opacity: number; stroke: string; strokeOpacity: number }

/**
 * What's drawn of the trails, from the bottom up as the map's trail layers were stacked: every glow,
 * then every line, each in pieces along the trail's points (see trailPoints), then each venue's dot, its glow (while picked out) and ring beneath it, in the
 * theme's sizes and opacities, those of the games picked out (hovered or selected) from the hover settings.
 * A trail fading in or out with its card has every shape's opacity scaled by how far it's shown.
 */
export function trailShapes(
  screen: readonly TrailOnScreen[],
  colors: readonly string[],
  pickedOut: readonly (string | null)[],
  { trail, hover }: Pick<Theme, 'trail' | 'hover'> = defaultTheme,
): TrailShape[] {
  const shapes: TrailShape[] = []
  const isPickedOut = (i: number) => pickedOut.includes(screen[i].gameId)
  const shown = (i: number) => screen[i].opacity ?? 1
  // Each trail's pieces, from its card to its venue.
  const pieces = screen.map(({ from, to, firstLeg }) => {
    const points = trailPoints(from, to, firstLeg)
    return points.slice(1).map((point, k) => ({ from: points[k], to: point }))
  })
  pieces.forEach((trailPieces, i) => {
    for (const { from, to } of trailPieces)
      shapes.push({ kind: 'line', from, to, width: trail.glow.width, blur: trail.glow.blur, color: colors[i], opacity: trail.glow.opacity * shown(i) })
  })
  pieces.forEach((trailPieces, i) => {
    const look = isPickedOut(i) ? hover.trail : trail
    for (const { from, to } of trailPieces) shapes.push({ kind: 'line', from, to, width: look.width, blur: 0, color: colors[i], opacity: look.opacity * shown(i) })
  })
  const circle = (at: Point, radius: number, look: Partial<Extract<TrailShape, { kind: 'circle' }>>): TrailShape => ({
    kind: 'circle',
    at,
    radius,
    strokeWidth: 0,
    blur: 0,
    color: 'transparent',
    opacity: 1,
    stroke: 'transparent',
    strokeOpacity: 1,
    ...look,
  })
  screen.forEach(({ to, dot }, i) => {
    if (!dot) return
    const color = colors[i]
    const opacity = shown(i)
    if (isPickedOut(i)) shapes.push(circle(to, hover.venue.glow.radius, { color, blur: 1, opacity: hover.venue.glow.opacity * opacity }))
    shapes.push(
      circle(to, trail.venue.ring.radius, { strokeWidth: isPickedOut(i) ? hover.trail.width : trail.venue.ring.width, stroke: color, strokeOpacity: opacity }),
    )
    shapes.push(circle(to, isPickedOut(i) ? hover.venue.radius : trail.venue.radius, { color, opacity }))
  })
  return shapes
}

/**
 * The trail shader's vertices, written in place each frame into an array kept from frame to frame,
 * which grows when a frame needs more: a pan draws every frame, and building them afresh each time
 * was most of the layer's work.
 */
interface TrailVertices {
  floats: Float32Array
  /** How many of the floats this frame's vertices fill. */
  length: number
}

const trailVertices = (): TrailVertices => ({ floats: new Float32Array(0), length: 0 })

// Each shape is a quad of two triangles, six vertices.
const quadFloats = 6 * vertexFloats

/** Writes the triangles for these shapes, for the trail shader, over those of the frame before. */
function writeVertices(out: TrailVertices, shapes: readonly TrailShape[], pixelRatio: number): void {
  const most = shapes.length * quadFloats
  if (out.floats.length < most) out.floats = new Float32Array(Math.max(most, out.floats.length * 2))
  out.length = 0
  for (let i = 0; i < shapes.length; i++) {
    const shape = shapes[i]
    if (shape.kind === 'line') line(out, shape, pixelRatio)
    else circle(out, shape, pixelRatio)
  }
}

// The shape being written's fill color, stroke color and shape, the same for each of its vertices.
const shapeFloats = new Float32Array(vertexFloats - 4)

// The shape being written's corners, each where it is on screen then where it is in the shape (x, y, local x, local y).
const corners = new Float64Array(16)

function setCorner(corner: number, x: number, y: number, localX: number, localY: number): void {
  corners[corner * 4] = x
  corners[corner * 4 + 1] = y
  corners[corner * 4 + 2] = localX
  corners[corner * 4 + 3] = localY
}

// The quad of corners `a b c d` (`a b` along one side, `c d` the other) as two triangles, `a b c` and `c b d`.
const quadCorners = [0, 1, 2, 2, 1, 3]

/** Writes the shape being written, from its corners and shapeFloats, as two triangles. */
function quad(out: TrailVertices): void {
  const { floats } = out
  let at = out.length
  for (let v = 0; v < quadCorners.length; v++) {
    const corner = quadCorners[v] * 4
    for (let i = 0; i < 4; i++) floats[at + i] = corners[corner + i]
    for (let i = 0; i < shapeFloats.length; i++) floats[at + 4 + i] = shapeFloats[i]
    at += vertexFloats
  }
  out.length = at
}

/** Sets a color, premultiplied by `opacity`, into shapeFloats from `at`. */
function setPremultiplied(at: number, color: Rgba, opacity: number): void {
  const alpha = color[3] * opacity
  shapeFloats[at] = color[0] * alpha
  shapeFloats[at + 1] = color[1] * alpha
  shapeFloats[at + 2] = color[2] * alpha
  shapeFloats[at + 3] = alpha
}

/** Sets the shape, its kind then the kind's sizes, into shapeFloats. */
function setShape(kind: number, a: number, b: number, c: number): void {
  shapeFloats[8] = kind
  shapeFloats[9] = a
  shapeFloats[10] = b
  shapeFloats[11] = c
}

/** A line `width` pixels wide with butt ends, its edges blurred over `blur` pixels, as MapLibre draws a line layer's. */
function line(out: TrailVertices, { from, to, width, blur, color, opacity }: Extract<TrailShape, { kind: 'line' }>, pixelRatio: number): void {
  const halfWidth = width / 2
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  if (halfWidth === 0 || length === 0) return
  // MapLibre's line: half its width out each side, and a little more to smooth its edges.
  const outset = halfWidth + 1 / pixelRatio / 2
  const nx = (-(to.y - from.y) / length) * outset
  const ny = ((to.x - from.x) / length) * outset
  setPremultiplied(0, rgba(color), opacity)
  shapeFloats.fill(0, 4, 8)
  setShape(lineKind, outset, blur, 0)
  // Its corners: each end, out one side then the other.
  setCorner(0, from.x + nx, from.y + ny, 0, outset)
  setCorner(1, from.x - nx, from.y - ny, 0, -outset)
  setCorner(2, to.x + nx, to.y + ny, 0, outset)
  setCorner(3, to.x - nx, to.y - ny, 0, -outset)
  quad(out)
}

/**
 * A circle `radius` pixels across with a stroke `strokeWidth` wide outside it, blurred by `blur` (a
 * share of its radius), as MapLibre draws a circle layer's.
 */
function circle(out: TrailVertices, { at, radius, strokeWidth, blur, color, opacity, stroke, strokeOpacity }: Extract<TrailShape, { kind: 'circle' }>, pixelRatio: number): void {
  const reach = radius + strokeWidth
  if (reach <= 0) return
  setPremultiplied(0, rgba(color), opacity)
  setPremultiplied(4, rgba(stroke), strokeOpacity)
  // MapLibre's circle smooths its edge over a pixel, or blurs it further.
  const antialiasBlur = -Math.max(1 / pixelRatio / reach, blur)
  setShape(circleKind, radius / reach, antialiasBlur, strokeWidth)
  // Its corners: top left, top right, bottom left, bottom right.
  setCorner(0, at.x - reach, at.y - reach, -1, -1)
  setCorner(1, at.x + reach, at.y - reach, 1, -1)
  setCorner(2, at.x - reach, at.y + reach, -1, 1)
  setCorner(3, at.x + reach, at.y + reach, 1, 1)
  quad(out)
}

/** A CSS color as red, green, blue and alpha from 0 to 1, read back from a canvas, which knows every CSS color. */
function rgba(color: string): Rgba {
  const known = parsed.get(color)
  if (known) return known
  parsing ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
  let value: Rgba = [0, 0, 0, 0]
  if (parsing) {
    parsing.clearRect(0, 0, 1, 1)
    parsing.fillStyle = color
    parsing.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = parsing.getImageData(0, 0, 1, 1).data
    // Read back premultiplied by the canvas and rounded: undone, near enough for a trail.
    value = a === 0 ? [0, 0, 0, 0] : [r / a, g / a, b / a, a / 255]
  }
  parsed.set(color, value)
  return value
}
const parsed = new Map<string, Rgba>()
let parsing: OffscreenCanvasRenderingContext2D | null | undefined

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

// A line's edges and a circle's as MapLibre's own line and circle shaders work them out.
const fragmentShader = `#version 300 es
precision highp float;
in vec2 v_local;
in vec4 v_fill;
in vec4 v_stroke;
in vec4 v_shape;
uniform float u_pixel_ratio;
out vec4 fragColor;
void main() {
  if (v_shape.x < 0.5) {
    float outset = v_shape.y;
    float dist = abs(v_local.y);
    float blur2 = v_shape.z + 1.0 / u_pixel_ratio;
    float alpha = clamp(min(dist + blur2, outset - dist) / blur2, 0.0, 1.0);
    fragColor = v_fill * alpha;
  } else {
    float extrudeLength = length(v_local);
    float antialiasedBlur = v_shape.z;
    float opacityT = smoothstep(0.0, antialiasedBlur, extrudeLength - 1.0);
    float colorT = v_shape.w < 0.01 ? 0.0 : smoothstep(antialiasedBlur, 0.0, extrudeLength - v_shape.y);
    fragColor = opacityT * mix(v_fill, v_stroke, colorT);
  }
  if (fragColor.a < 0.5 / 255.0) discard;
}`

function linkProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const shader = (type: number, source: string) => {
    const made = gl.createShader(type)!
    gl.shaderSource(made, source)
    gl.compileShader(made)
    if (!gl.getShaderParameter(made, gl.COMPILE_STATUS)) throw new Error(`Trail shader: ${gl.getShaderInfoLog(made)}`)
    return made
  }
  const program = gl.createProgram()
  gl.attachShader(program, shader(gl.VERTEX_SHADER, vertexShader))
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragmentShader))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Trail program: ${gl.getProgramInfoLog(program)}`)
  return program
}
