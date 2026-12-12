// Place names as sprites: each name is written by the page's own Canvas 2D, in its own Open Sans,
// halo and all, into a texture atlas, then drawn each frame as a quad wherever it's placed. The
// browser does the shaping and kerning, so there's no glyph or signed-distance-field pipeline to
// build. A name is written at the size it's shown and drawn as written, so it stays sharp; as a zoom
// changes its size it's written again, within a frame's budget (see SpriteCache). A frame's names are
// written side by side on one canvas, copied to the GPU together, then each to its place in the
// atlas: a copy from a canvas costs much the same however much it copies.

import { SpriteCache, type CameraMotion } from './spriteCache'

/** A rectangle packer over a square texture, in shelves. */
export class Atlas {
  texture: WebGLTexture
  readonly size: number
  private readonly gl: WebGL2RenderingContext
  private shelves: { y: number; height: number; x: number }[] = []
  private top = 0

  constructor(gl: WebGL2RenderingContext, size: number) {
    this.gl = gl
    this.size = size
    this.texture = this.makeTexture()
  }

  private makeTexture(): WebGLTexture {
    const gl = this.gl
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, this.size, this.size)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return texture
  }

  /** A rectangle's place in the texture, 0 to 1. */
  uvOf({ x, y, width, height }: { x: number; y: number; width: number; height: number }): { u0: number; v0: number; u1: number; v1: number } {
    const s = this.size
    return { u0: x / s, v0: y / s, u1: (x + width) / s, v1: (y + height) / s }
  }

  /** How much of the texture's height its shelves take, 0 to 1. */
  get filled(): number {
    return this.top / this.size
  }

  /** Room for a width by height image, a pixel apart from its neighbors, or null when full. */
  allocate(width: number, height: number): { x: number; y: number } | null {
    const w = width + 1
    const h = height + 1
    for (const shelf of this.shelves) {
      if (h <= shelf.height && h > shelf.height * 0.7 && shelf.x + w <= this.size) {
        const at = { x: shelf.x, y: shelf.y }
        shelf.x += w
        return at
      }
    }
    if (this.top + h > this.size || w > this.size) return null
    const shelf = { y: this.top, height: h, x: w }
    this.shelves.push(shelf)
    this.top += h
    return { x: 0, y: shelf.y }
  }

  reset(): void {
    this.shelves = []
    this.top = 0
  }

  /**
   * Moves these rectangles into a fresh texture, packed anew, copying them on the GPU, and lets go of
   * everything else: their new places, in the same order, or null (and an empty atlas) if they don't fit.
   */
  repack(rects: readonly { x: number; y: number; width: number; height: number }[]): { x: number; y: number }[] | null {
    const gl = this.gl
    const old = this.texture
    this.texture = this.makeTexture()
    this.reset()
    const order = rects.map((_, i) => i).sort((a, b) => rects[b].height - rects[a].height)
    const placed: { x: number; y: number }[] = []
    for (const i of order) {
      const at = this.allocate(rects[i].width, rects[i].height)
      if (!at) {
        this.reset()
        gl.deleteTexture(old)
        return null
      }
      placed[i] = at
    }
    this.copy(old, rects.map((rect, i) => ({ ...rect, to: placed[i] })))
    gl.deleteTexture(old)
    return placed
  }

  /** Copies rectangles of another texture into this one, on the GPU. */
  copy(from: WebGLTexture, rects: readonly { x: number; y: number; width: number; height: number; to: { x: number; y: number } }[]): void {
    const gl = this.gl
    const read = gl.createFramebuffer()
    const draw = gl.createFramebuffer()
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read)
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, from, 0)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw)
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0)
    for (const { x, y, width, height, to } of rects) gl.blitFramebuffer(x, y, x + width, y + height, to.x, to.y, to.x + width, to.y + height, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
    gl.deleteFramebuffer(read)
    gl.deleteFramebuffer(draw)
  }

  destroy(): void {
    this.gl.deleteTexture(this.texture)
  }

  /** Copies an image, or the top left width by height of a canvas, to x, y (see TextSprites.copyWritten). */
  upload(x: number, y: number, source: { width: number; height: number; data: Uint8Array | Uint8ClampedArray } | { width: number; height: number; canvas: HTMLCanvasElement }): void {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    if ('data' in source) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, source.width, source.height, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(source.data.buffer, source.data.byteOffset, source.data.byteLength))
    } else gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, source.width, source.height, gl.RGBA, gl.UNSIGNED_BYTE, source.canvas)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  }
}

/** How a name is written: its font and look, as a symbol layer gives them. */
export interface TextLook {
  /** CSS font family, weight and style, without the size. */
  family: string
  weight: number
  color: string
  haloColor: string
  haloWidth: number
  /** Letter spacing in ems. */
  letterSpacing: number
  /** Widest line in ems before it wraps. */
  maxWidth: number
  justify: 'left' | 'center' | 'right'
}

/** A written name's sprite, at the size it was written at. */
export interface TextSprite {
  /** Its place in the atlas, 0 to 1. */
  uv: { u0: number; v0: number; u1: number; v1: number }
  /** Its place in the atlas, in the atlas's pixels. */
  at: { x: number; y: number; width: number; height: number }
  /** The sprite's size in CSS pixels at the size it was written at, halo padding included. */
  width: number
  height: number
  /** The text's own box within it: padding each side. */
  pad: number
  /** The size it was written at, in CSS pixels. */
  size: number
}

const lineHeight = 1.2

// How long a frame may spend writing names again at a new size, in milliseconds (see SpriteCache).
const writeBudgetMs = 2
// The canvas a frame's names are written on, in device pixels: room for many, and the widest.
const stagingSize = 1024

/** Writes names into an atlas as they're needed, and keeps those still drawn when it fills. */
export class TextSprites {
  readonly atlas: Atlas
  private readonly cache: SpriteCache<TextSprite>
  /** The names written this frame, side by side in shelves, to be copied to the atlas (see copyWritten). */
  private readonly canvas = document.createElement('canvas')
  private readonly context = this.canvas.getContext('2d')!
  private readonly staging: Atlas
  private stagedTo: { x: number; y: number; width: number; height: number; to: { x: number; y: number } }[] = []
  private readonly pixelRatio: number
  /** The atlas ran out of room this frame: make some before the next. */
  private full = false
  /** Names written since last reset (see RendererStyle.draw), to count the work. */
  written = 0

  constructor(gl: WebGL2RenderingContext, pixelRatio: number) {
    this.atlas = new Atlas(gl, 2048)
    this.staging = new Atlas(gl, stagingSize)
    this.canvas.width = stagingSize
    this.canvas.height = stagingSize
    this.pixelRatio = pixelRatio
    this.cache = new SpriteCache({ pixelRatio, budgetMs: writeBudgetMs })
  }

  /** Whether a name was drawn at another size than its own, or not at all: another frame is owed. */
  get behind(): boolean {
    return this.full || this.cache.behind
  }

  /** Starts a frame, as the camera does this: makes room in the atlas if it's nearly full, and writes names owed from the last. */
  beginFrame(camera: CameraMotion): void {
    if (this.full || this.atlas.filled > 0.75) this.makeRoom()
    this.full = false
    this.cache.beginFrame({ camera })
  }

  /** The sprite for this text in this look shown at `shown` CSS pixels; null if there's no room for it this frame. */
  sprite(text: string, look: TextLook, shown: number): TextSprite | null {
    const name = `${text}|${look.family}|${look.weight}|${look.color}|${look.haloColor}|${look.haloWidth}|${look.letterSpacing}|${look.maxWidth}|${look.justify}`
    return this.cache.sprite(name, shown, (size) => this.write(text, look, size))
  }

  /** The size a name shown this big is written at: drawn at it, it's drawn as written. */
  sizeFor(shown: number): number {
    return this.cache.sizeFor(shown)
  }

  /** Puts the names written since the last call in the atlas, ready to be drawn. */
  copyWritten(): void {
    if (this.stagedTo.length === 0) return
    const height = Math.max(...this.stagedTo.map(({ y, height }) => y + height))
    this.staging.upload(0, 0, { width: stagingSize, height, canvas: this.canvas })
    this.atlas.copy(this.staging.texture, this.stagedTo)
    this.context.setTransform(1, 0, 0, 1, 0, 0)
    this.context.clearRect(0, 0, stagingSize, height)
    this.staging.reset()
    this.stagedTo = []
  }

  destroy(): void {
    this.atlas.destroy()
    this.staging.destroy()
  }

  /** Keeps the names drawn this frame or the last, packed afresh, and lets go of the rest. */
  private makeRoom(): void {
    const kept = this.cache.keepRecent()
    const placed = this.atlas.repack(kept.map((sprite) => sprite.at))
    // Those drawn so recently fill much of it still: start afresh, rather than make room every frame.
    if (!placed || this.atlas.filled > 0.5) {
      this.atlas.reset()
      this.cache.clear()
      return
    }
    kept.forEach((sprite, i) => {
      sprite.at = { ...sprite.at, ...placed[i] }
      sprite.uv = this.atlas.uvOf(sprite.at)
    })
  }

  private write(text: string, look: TextLook, size: number): TextSprite | null {
    const ratio = this.pixelRatio
    const c = this.context
    const font = `${look.weight} ${size}px "${look.family}", sans-serif`
    c.font = font
    c.letterSpacing = `${look.letterSpacing * size}px`
    const lines = wrap(text, look.maxWidth * size, (line) => c.measureText(line).width)
    const widths = lines.map((line) => c.measureText(line).width)
    const textWidth = Math.max(...widths)
    const pad = look.haloWidth + 1
    const width = textWidth + 2 * pad
    const height = lines.length * lineHeight * size + 2 * pad
    const pw = Math.ceil(width * ratio)
    const ph = Math.ceil(height * ratio)
    // Too big for the atlas even empty (at a very high browser zoom): not drawn, rather than make
    // room for it every frame.
    if (pw >= this.atlas.size || ph >= this.atlas.size) return null
    const at = this.atlas.allocate(pw, ph)
    if (!at) {
      this.full = true
      return null
    }
    const draw = (c: CanvasRenderingContext2D, x0: number, y0: number) => {
      c.setTransform(ratio, 0, 0, ratio, x0, y0)
      c.font = font
      c.letterSpacing = `${look.letterSpacing * size}px`
      c.textBaseline = 'middle'
      c.lineJoin = 'round'
      c.lineWidth = look.haloWidth * 2
      c.strokeStyle = look.haloColor
      c.fillStyle = look.color
      lines.forEach((line, i) => {
        const x = look.justify === 'left' ? pad : look.justify === 'right' ? pad + textWidth - widths[i] : pad + (textWidth - widths[i]) / 2
        const y = pad + (i + 0.5) * lineHeight * size
        if (look.haloWidth > 0) c.strokeText(line, x, y)
        c.fillText(line, x, y)
      })
    }
    let staged = this.staging.allocate(pw, ph)
    if (!staged) {
      this.copyWritten()
      staged = this.staging.allocate(pw, ph)
    }
    if (staged) {
      draw(c, staged.x, staged.y)
      this.stagedTo.push({ x: staged.x, y: staged.y, width: pw, height: ph, to: at })
    } else {
      // Wider or taller than the staging canvas: written on a canvas of its own and copied alone.
      const own = document.createElement('canvas')
      own.width = pw
      own.height = ph
      draw(own.getContext('2d')!, 0, 0)
      this.atlas.upload(at.x, at.y, { width: pw, height: ph, canvas: own })
    }
    this.written++
    const sprite = { at: { x: at.x, y: at.y, width: pw, height: ph }, width: pw / ratio, height: ph / ratio, pad, size }
    return { ...sprite, uv: this.atlas.uvOf(sprite.at) }
  }
}

/** Breaks a name into lines no wider than `max`, at spaces, as evenly as it can (MapLibre balances its lines too). */
function wrap(text: string, max: number, measure: (line: string) => number): string[] {
  if (measure(text) <= max) return [text]
  const words = text.split(' ')
  if (words.length === 1) return [text]
  const lineCount = Math.ceil(measure(text) / max)
  const target = measure(text) / lineCount
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (line && measure(next) > target * 1.15 && lines.length < lineCount - 1) {
      lines.push(line)
      line = word
    } else line = next
  }
  lines.push(line)
  return lines
}

/** Boxes on screen already taken by placed names and footprints, in a grid for quick lookups. */
export class CollisionIndex {
  private readonly cell = 64
  private grid = new Map<number, number[]>()
  private boxes: number[] = []

  clear(): void {
    this.grid = new Map()
    this.boxes = []
  }

  private keys(x0: number, y0: number, x1: number, y1: number, each: (key: number) => void): void {
    const c = this.cell
    for (let gx = Math.floor(x0 / c); gx <= Math.floor(x1 / c); gx++)
      for (let gy = Math.floor(y0 / c); gy <= Math.floor(y1 / c); gy++) each(gx * 100003 + gy)
  }

  collides(x0: number, y0: number, x1: number, y1: number): boolean {
    let hit = false
    this.keys(x0, y0, x1, y1, (key) => {
      if (hit) return
      for (const i of this.grid.get(key) ?? []) {
        const b = this.boxes
        if (x0 < b[i + 2] && x1 > b[i] && y0 < b[i + 3] && y1 > b[i + 1]) {
          hit = true
          return
        }
      }
    })
    return hit
  }

  insert(x0: number, y0: number, x1: number, y1: number): void {
    const i = this.boxes.length
    this.boxes.push(x0, y0, x1, y1)
    this.keys(x0, y0, x1, y1, (key) => {
      const list = this.grid.get(key)
      if (list) list.push(i)
      else this.grid.set(key, [i])
    })
  }
}
