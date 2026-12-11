// PROTOTYPE (?globeProto=1): ScoreMap's own globe renderer, measured against MapLibre. Throwaway.
//
// Place names as sprites: each name is written once by the page's own Canvas 2D, in its own Open
// Sans, halo and all, into a texture atlas, then drawn each frame as a quad wherever it's placed.
// The browser does the shaping and kerning, so there's no glyph or signed-distance-field pipeline to
// build; a name is written again only at a new size step (see sizeStep), as the zoom changes its size.

/** A rectangle packer over a square texture, in shelves. */
export class Atlas {
  readonly texture: WebGLTexture
  readonly size: number
  private readonly gl: WebGL2RenderingContext
  private shelves: { y: number; height: number; x: number }[] = []
  private top = 0

  constructor(gl: WebGL2RenderingContext, size: number) {
    this.gl = gl
    this.size = size
    this.texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size, size)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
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

  upload(x: number, y: number, source: TexImageSource | { width: number; height: number; data: Uint8Array | Uint8ClampedArray }): void {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    if ('data' in source) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, source.width, source.height, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(source.data.buffer, source.data.byteOffset, source.data.byteLength))
    } else gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, source)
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

/** A written name's sprite, at the size step it was written at. */
export interface TextSprite {
  /** Its place in the atlas, 0 to 1. */
  uv: { u0: number; v0: number; u1: number; v1: number }
  /** The sprite's size in CSS pixels at the size it was written at, halo padding included. */
  width: number
  height: number
  /** The text's own box within it: padding each side. */
  pad: number
  /** The size it was written at, in CSS pixels. */
  size: number
}

// Names are written at sizes this far apart, in CSS pixels, and drawn scaled down a little to the size they're at.
const sizeStep = 0.5
const lineHeight = 1.2

/** Writes names into an atlas as they're needed, and keeps them until it's full. */
export class TextSprites {
  readonly atlas: Atlas
  private readonly sprites = new Map<string, TextSprite>()
  private readonly canvas = document.createElement('canvas')
  private readonly context = this.canvas.getContext('2d')!
  private readonly pixelRatio: number
  /** Names written since asked (see takeWritten), to count the work. */
  written = 0

  constructor(gl: WebGL2RenderingContext, pixelRatio: number) {
    this.atlas = new Atlas(gl, 2048)
    this.pixelRatio = pixelRatio
  }

  /** The sprite for this text in this look, at the size step at or above `size`; null if the atlas is full this frame. */
  sprite(text: string, look: TextLook, size: number): TextSprite | null {
    const step = Math.ceil(size / sizeStep - 1e-6) * sizeStep
    const key = `${text}|${look.family}|${look.weight}|${step}|${look.color}|${look.haloColor}|${look.haloWidth}|${look.letterSpacing}|${look.maxWidth}|${look.justify}`
    const known = this.sprites.get(key)
    if (known) return known
    const made = this.write(text, look, step)
    if (made) this.sprites.set(key, made)
    return made
  }

  /** Lets go of every sprite: the atlas filled up. */
  clear(): void {
    this.sprites.clear()
    this.atlas.reset()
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
    const at = this.atlas.allocate(pw, ph)
    if (!at) return null
    this.canvas.width = pw
    this.canvas.height = ph
    c.scale(ratio, ratio)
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
    this.atlas.upload(at.x, at.y, this.canvas)
    this.written++
    const s = this.atlas.size
    return { uv: { u0: at.x / s, v0: at.y / s, u1: (at.x + pw) / s, v1: (at.y + ph) / s }, width: pw / ratio, height: ph / ratio, pad, size }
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
