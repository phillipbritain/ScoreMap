// PROTOTYPE (?globeProto=1): ScoreMap's own globe renderer, measured against MapLibre. Throwaway.
//
// The WebGL2 programs that draw the globe: the sea as a disc, fills and lines from static buffers
// made once (only the camera's matrix changes per frame), and circles and sprites (place names, icons)
// as quads in screen pixels, written each frame they're drawn. Blending is premultiplied alpha, as
// MapLibre's, so a custom layer (the trails) draws as it does there.

import type { FillMesh, LineMesh } from './meshes'
import type { GlobeView } from './projection'

type Rgba = readonly [number, number, number, number]

const header = '#version 300 es\nprecision highp float;\n'

const seaVertex = `${header}
in vec2 a_pos;
out vec2 v_pos;
uniform vec2 u_viewport;
void main() {
  v_pos = (a_pos * 0.5 + 0.5) * u_viewport;
  v_pos.y = u_viewport.y - v_pos.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`
const seaFragment = `${header}
in vec2 v_pos;
out vec4 color;
uniform vec2 u_viewport;
uniform float u_radius;
uniform float u_pixel;
uniform vec4 u_color;
void main() {
  float d = length(v_pos - u_viewport * 0.5);
  float a = clamp((u_radius - d) / u_pixel + 0.5, 0.0, 1.0);
  if (a <= 0.0) discard;
  color = u_color * a;
}`

const fillVertex = `${header}
in vec3 a_pos;
out float v_facing;
uniform mat4 u_matrix;
uniform vec3 u_camera;
void main() {
  v_facing = dot(a_pos, u_camera);
  gl_Position = u_matrix * vec4(a_pos, 1.0);
}`
const fillFragment = `${header}
in float v_facing;
out vec4 color;
uniform vec4 u_color;
void main() {
  if (v_facing < 1.0) discard;
  color = u_color;
}`

const lineVertex = `${header}
in vec2 a_corner;
in vec3 a_a;
in vec3 a_b;
in float a_along;
out vec2 v_local;
out float v_length;
out float v_facing;
out float v_along;
uniform mat4 u_matrix;
uniform vec2 u_viewport;
uniform float u_half;
uniform vec3 u_camera;
uniform float u_radius;
vec2 screen(vec3 p) {
  vec4 c = u_matrix * vec4(p, 1.0);
  vec2 n = c.xy / c.w;
  return vec2((n.x * 0.5 + 0.5) * u_viewport.x, (0.5 - n.y * 0.5) * u_viewport.y);
}
void main() {
  float fa = dot(a_a, u_camera);
  float fb = dot(a_b, u_camera);
  if (fa < 1.0 && fb < 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 sa = screen(a_a);
  vec2 sb = screen(a_b);
  vec2 d = sb - sa;
  float len = length(d);
  vec2 dir = len > 1e-4 ? d / len : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  float t = a_corner.x;
  vec2 pos = mix(sa, sb, t) + nrm * a_corner.y * u_half + dir * (t * 2.0 - 1.0) * u_half;
  v_local = vec2(mix(-u_half, len + u_half, t), a_corner.y * u_half);
  v_length = len;
  v_facing = mix(fa, fb, t);
  v_along = a_along * u_radius + v_local.x;
  gl_Position = vec4(pos.x / u_viewport.x * 2.0 - 1.0, 1.0 - pos.y / u_viewport.y * 2.0, 0.0, 1.0);
}`
const lineFragment = `${header}
in vec2 v_local;
in float v_length;
in float v_facing;
in float v_along;
out vec4 color;
uniform vec4 u_color;
uniform float u_width;
uniform float u_pixel;
uniform vec2 u_dash;
void main() {
  if (v_facing < 1.0) discard;
  float x = clamp(v_local.x, 0.0, v_length);
  float dist = length(vec2(v_local.x - x, v_local.y));
  // A line thinner than a pixel is drawn a pixel wide, fainter, as MapLibre does.
  float w = max(u_width, u_pixel);
  float a = clamp((w * 0.5 - dist) / u_pixel + 0.5, 0.0, 1.0) * min(1.0, u_width / u_pixel);
  if (u_dash.x > 0.0) {
    float period = (u_dash.x + u_dash.y) * w;
    if (mod(v_along, period) > u_dash.x * w) discard;
  }
  if (a <= 0.004) discard;
  color = u_color * a;
}`

const circleVertex = `${header}
in vec2 a_pos;
in vec2 a_local;
in vec3 a_shape;
in vec4 a_fill;
in vec4 a_stroke;
out vec2 v_local;
out vec3 v_shape;
out vec4 v_fill;
out vec4 v_stroke;
uniform vec2 u_viewport;
void main() {
  v_local = a_local;
  v_shape = a_shape;
  v_fill = a_fill;
  v_stroke = a_stroke;
  gl_Position = vec4(a_pos.x / u_viewport.x * 2.0 - 1.0, 1.0 - a_pos.y / u_viewport.y * 2.0, 0.0, 1.0);
}`
// MapLibre's circle shader: radius, stroke outside it, blur as a share of the whole.
const circleFragment = `${header}
in vec2 v_local;
in vec3 v_shape;
in vec4 v_fill;
in vec4 v_stroke;
out vec4 color;
uniform float u_pixel;
void main() {
  float radius = v_shape.x;
  float stroke = v_shape.y;
  float blur = v_shape.z;
  float outer = radius + stroke;
  float dist = length(v_local) / outer;
  float aa = -max(u_pixel / outer, blur);
  float opacity = smoothstep(0.0, aa, dist - 1.0);
  float colorT = stroke < 0.01 ? 0.0 : smoothstep(aa, 0.0, dist - radius / outer);
  color = opacity * mix(v_fill, v_stroke, colorT);
}`

const spriteVertex = `${header}
in vec2 a_pos;
in vec2 a_uv;
in vec4 a_fill;
in vec4 a_halo;
in vec3 a_sdf;
out vec2 v_uv;
out vec4 v_fill;
out vec4 v_halo;
out vec3 v_sdf;
uniform vec2 u_viewport;
void main() {
  v_uv = a_uv;
  v_fill = a_fill;
  v_halo = a_halo;
  v_sdf = a_sdf;
  gl_Position = vec4(a_pos.x / u_viewport.x * 2.0 - 1.0, 1.0 - a_pos.y / u_viewport.y * 2.0, 0.0, 1.0);
}`
// A plain sprite is its texture times the fill's alpha; a signed distance field (v_sdf.x 1) is
// colored with the fill inside and a halo v_sdf.z pixels wide around it, v_sdf.y screen pixels to an image pixel.
const spriteFragment = `${header}
in vec2 v_uv;
in vec4 v_fill;
in vec4 v_halo;
in vec3 v_sdf;
out vec4 color;
uniform sampler2D u_texture;
uniform float u_pixel;
void main() {
  vec4 t = texture(u_texture, v_uv);
  if (v_sdf.x < 0.5) { color = t * v_fill.a; return; }
  float outside = (0.75 - t.a) * 8.0 * v_sdf.y;
  float fill = clamp(0.5 - outside / u_pixel, 0.0, 1.0);
  float halo = clamp(0.5 - (outside - v_sdf.z) / u_pixel, 0.0, 1.0);
  color = mix(v_halo * halo, v_fill, fill);
}`

function compile(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  const shader = (type: number, source: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, source)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`globeProto shader: ${gl.getShaderInfoLog(s)}`)
    return s
  }
  const program = gl.createProgram()
  gl.attachShader(program, shader(gl.VERTEX_SHADER, vertex))
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`globeProto program: ${gl.getProgramInfoLog(program)}`)
  return program
}

interface Program {
  program: WebGLProgram
  uniform: (name: string) => WebGLUniformLocation | null
  attribute: (name: string) => number
}

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const p = compile(gl, vertex, fragment)
  const uniforms = new Map<string, WebGLUniformLocation | null>()
  return {
    program: p,
    uniform: (name) => {
      if (!uniforms.has(name)) uniforms.set(name, gl.getUniformLocation(p, name))
      return uniforms.get(name)!
    },
    attribute: (name) => gl.getAttribLocation(p, name),
  }
}

export interface GpuFill {
  vao: WebGLVertexArrayObject
  count: number
  buffers: WebGLBuffer[]
}

export interface GpuLine {
  vao: WebGLVertexArrayObject
  count: number
  buffers: WebGLBuffer[]
}

/** Circles' and sprites' vertices, written each frame (see Renderer.circles and Renderer.sprites). */
export class QuadBatch {
  floats: Float32Array
  length = 0
  readonly stride: number
  constructor(stride: number) {
    this.stride = stride
    this.floats = new Float32Array(stride * 6 * 64)
  }
  clear(): void {
    this.length = 0
  }
  /** Room for one more quad's six vertices. */
  reserve(): void {
    const need = this.length + this.stride * 6
    if (need <= this.floats.length) return
    const grown = new Float32Array(Math.max(need, this.floats.length * 2))
    grown.set(this.floats.subarray(0, this.length))
    this.floats = grown
  }
  vertex(values: readonly number[]): void {
    this.floats.set(values, this.length)
    this.length += values.length
  }
}

export const circleStride = 2 + 2 + 3 + 4 + 4
export const spriteStride = 2 + 2 + 4 + 4 + 3

export class Renderer {
  readonly gl: WebGL2RenderingContext
  private readonly sea: Program
  private readonly fill: Program
  private readonly line: Program
  private readonly circle: Program
  private readonly sprite: Program
  private readonly quad: WebGLBuffer
  private readonly seaVao: WebGLVertexArrayObject
  private readonly corners: WebGLBuffer
  private readonly circleVao: WebGLVertexArrayObject
  private readonly circleBuffer: WebGLBuffer
  private readonly spriteVao: WebGLVertexArrayObject
  private readonly spriteBuffer: WebGLBuffer
  private view: GlobeView | null = null
  private matrix: Float32Array = new Float32Array(16)
  private camera: [number, number, number] = [0, 0, 1]
  private pixel = 1
  private stencilRef = 0

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl
    this.sea = program(gl, seaVertex, seaFragment)
    this.fill = program(gl, fillVertex, fillFragment)
    this.line = program(gl, lineVertex, lineFragment)
    this.circle = program(gl, circleVertex, circleFragment)
    this.sprite = program(gl, spriteVertex, spriteFragment)

    this.quad = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    this.seaVao = gl.createVertexArray()
    gl.bindVertexArray(this.seaVao)
    gl.enableVertexAttribArray(this.sea.attribute('a_pos'))
    gl.vertexAttribPointer(this.sea.attribute('a_pos'), 2, gl.FLOAT, false, 0, 0)

    this.corners = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW)

    this.circleBuffer = gl.createBuffer()
    this.circleVao = gl.createVertexArray()
    gl.bindVertexArray(this.circleVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.circleBuffer)
    this.attributes(this.circle, [['a_pos', 2], ['a_local', 2], ['a_shape', 3], ['a_fill', 4], ['a_stroke', 4]])

    this.spriteBuffer = gl.createBuffer()
    this.spriteVao = gl.createVertexArray()
    gl.bindVertexArray(this.spriteVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer)
    this.attributes(this.sprite, [['a_pos', 2], ['a_uv', 2], ['a_fill', 4], ['a_halo', 4], ['a_sdf', 3]])
    gl.bindVertexArray(null)
  }

  private attributes(p: Program, list: [string, number][]): void {
    const gl = this.gl
    const stride = list.reduce((sum, [, size]) => sum + size, 0) * 4
    let offset = 0
    for (const [name, size] of list) {
      const location = p.attribute(name)
      if (location >= 0) {
        gl.enableVertexAttribArray(location)
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset)
      }
      offset += size * 4
    }
  }

  uploadFill(mesh: FillMesh): GpuFill {
    const gl = this.gl
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    const positions = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, positions)
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(this.fill.attribute('a_pos'))
    gl.vertexAttribPointer(this.fill.attribute('a_pos'), 3, gl.FLOAT, false, 0, 0)
    const indices = gl.createBuffer()
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW)
    gl.bindVertexArray(null)
    return { vao, count: mesh.indices.length, buffers: [positions, indices] }
  }

  uploadLine(mesh: LineMesh): GpuLine {
    const gl = this.gl
    const vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners)
    const corner = this.line.attribute('a_corner')
    gl.enableVertexAttribArray(corner)
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
    const segments = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, segments)
    gl.bufferData(gl.ARRAY_BUFFER, mesh.segments, gl.STATIC_DRAW)
    for (const [name, size, offset] of [['a_a', 3, 0], ['a_b', 3, 3], ['a_along', 1, 6]] as const) {
      const location = this.line.attribute(name)
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 7 * 4, offset * 4)
      gl.vertexAttribDivisor(location, 1)
    }
    gl.bindVertexArray(null)
    return { vao, count: mesh.count, buffers: [segments] }
  }

  release(item: GpuFill | GpuLine): void {
    this.gl.deleteVertexArray(item.vao)
    for (const buffer of item.buffers) this.gl.deleteBuffer(buffer)
  }

  /** Starts a frame for this camera: clears the canvas and sets the state every draw shares. */
  begin(view: GlobeView, pixelRatio: number): void {
    const gl = this.gl
    this.view = view
    this.matrix = view.matrix()
    this.camera = [view.c[0] * view.distance, view.c[1] * view.distance, view.c[2] * view.distance]
    this.pixel = 1 / pixelRatio
    this.stencilRef = 0
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.clearColor(0, 0, 0, 0)
    gl.clearStencil(0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT)
    this.restoreState()
  }

  /** The state the globe's draws expect, after a custom layer may have changed it. */
  restoreState(): void {
    const gl = this.gl
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.STENCIL_TEST)
    gl.disable(gl.CULL_FACE)
    gl.depthMask(false)
  }

  /** The sea: the globe's disc, its edge where the camera's lines touch the sphere. */
  drawSea(color: Rgba): void {
    const gl = this.gl
    const view = this.view!
    const p = this.sea
    gl.useProgram(p.program)
    gl.uniform2f(p.uniform('u_viewport'), view.width, view.height)
    gl.uniform1f(p.uniform('u_radius'), view.cameraHeight / Math.sqrt(view.distance * view.distance - 1))
    gl.uniform1f(p.uniform('u_pixel'), this.pixel)
    gl.uniform4fv(p.uniform('u_color'), premultiplied(color))
    gl.bindVertexArray(this.seaVao)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  drawFill(fill: GpuFill, color: Rgba): void {
    const gl = this.gl
    const p = this.fill
    gl.useProgram(p.program)
    gl.uniformMatrix4fv(p.uniform('u_matrix'), false, this.matrix)
    gl.uniform3fv(p.uniform('u_camera'), this.camera)
    gl.uniform4fv(p.uniform('u_color'), premultiplied(color))
    gl.enable(gl.CULL_FACE)
    gl.cullFace(gl.BACK)
    gl.frontFace(gl.CCW)
    gl.bindVertexArray(fill.vao)
    gl.drawElements(gl.TRIANGLES, fill.count, gl.UNSIGNED_INT, 0)
    gl.disable(gl.CULL_FACE)
  }

  /** A line layer, each pixel drawn once (a stencil per layer), so a see-through line doesn't darken where its segments meet. */
  drawLine(line: GpuLine, color: Rgba, width: number, dash: readonly [number, number] | null): void {
    const gl = this.gl
    const view = this.view!
    const p = this.line
    gl.useProgram(p.program)
    gl.uniformMatrix4fv(p.uniform('u_matrix'), false, this.matrix)
    gl.uniform3fv(p.uniform('u_camera'), this.camera)
    gl.uniform2f(p.uniform('u_viewport'), view.width, view.height)
    gl.uniform1f(p.uniform('u_half'), Math.max(width, this.pixel) / 2 + this.pixel)
    gl.uniform1f(p.uniform('u_width'), width)
    gl.uniform1f(p.uniform('u_pixel'), this.pixel)
    gl.uniform1f(p.uniform('u_radius'), view.radius)
    gl.uniform2f(p.uniform('u_dash'), dash?.[0] ?? 0, dash?.[1] ?? 0)
    gl.uniform4fv(p.uniform('u_color'), premultiplied(color))
    this.stencilRef = (this.stencilRef % 255) + 1
    if (this.stencilRef === 1) gl.clear(gl.STENCIL_BUFFER_BIT)
    gl.enable(gl.STENCIL_TEST)
    gl.stencilFunc(gl.NOTEQUAL, this.stencilRef, 0xff)
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE)
    gl.bindVertexArray(line.vao)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, line.count)
    gl.disable(gl.STENCIL_TEST)
  }

  drawCircles(batch: QuadBatch): void {
    if (batch.length === 0) return
    const gl = this.gl
    const view = this.view!
    const p = this.circle
    gl.useProgram(p.program)
    gl.uniform2f(p.uniform('u_viewport'), view.width, view.height)
    gl.uniform1f(p.uniform('u_pixel'), this.pixel)
    gl.bindVertexArray(this.circleVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.circleBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, batch.floats.subarray(0, batch.length), gl.STREAM_DRAW)
    gl.drawArrays(gl.TRIANGLES, 0, batch.length / batch.stride)
  }

  drawSprites(batch: QuadBatch, texture: WebGLTexture): void {
    if (batch.length === 0) return
    const gl = this.gl
    const view = this.view!
    const p = this.sprite
    gl.useProgram(p.program)
    gl.uniform2f(p.uniform('u_viewport'), view.width, view.height)
    gl.uniform1f(p.uniform('u_pixel'), this.pixel)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform1i(p.uniform('u_texture'), 0)
    gl.bindVertexArray(this.spriteVao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, batch.floats.subarray(0, batch.length), gl.STREAM_DRAW)
    gl.drawArrays(gl.TRIANGLES, 0, batch.length / batch.stride)
  }
}

/** A color with its alpha multiplied in, as the blending wants. */
export function premultiplied([r, g, b, a]: Rgba, opacity = 1): [number, number, number, number] {
  const alpha = a * opacity
  return [r * alpha, g * alpha, b * alpha, alpha]
}

/** Writes one circle's quad: centered at x, y on screen (see the circle shader). */
export function circleQuad(batch: QuadBatch, x: number, y: number, radius: number, stroke: number, blur: number, fill: readonly number[], strokeColor: readonly number[]): void {
  const extent = radius + stroke + 1
  batch.reserve()
  const corner = (sx: number, sy: number) =>
    batch.vertex([x + sx * extent, y + sy * extent, sx * extent, sy * extent, radius, stroke, blur, ...fill, ...strokeColor])
  corner(-1, -1)
  corner(1, -1)
  corner(-1, 1)
  corner(-1, 1)
  corner(1, -1)
  corner(1, 1)
}

/** Writes one sprite's quad: the box on screen and its place in its texture (0 to 1). */
export function spriteQuad(
  batch: QuadBatch,
  box: { x0: number; y0: number; x1: number; y1: number },
  uv: { u0: number; v0: number; u1: number; v1: number },
  fill: readonly number[],
  halo: readonly number[] = [0, 0, 0, 0],
  sdf: readonly [number, number, number] = [0, 0, 0],
): void {
  batch.reserve()
  const corner = (x: number, y: number, u: number, v: number) => batch.vertex([x, y, u, v, ...fill, ...halo, ...sdf])
  corner(box.x0, box.y0, uv.u0, uv.v0)
  corner(box.x1, box.y0, uv.u1, uv.v0)
  corner(box.x0, box.y1, uv.u0, uv.v1)
  corner(box.x0, box.y1, uv.u0, uv.v1)
  corner(box.x1, box.y0, uv.u1, uv.v0)
  corner(box.x1, box.y1, uv.u1, uv.v1)
}
