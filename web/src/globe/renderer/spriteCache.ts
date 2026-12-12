// Which written sprite a name is drawn from (see TextSprites). A name is written at the size it's
// shown, so it's drawn as written, pixel for pixel, and stays sharp: through a zoom, that's a new
// sprite for each name every few frames. A frame spends no more than its budget writing them; a name
// left over is drawn from its nearest size, a little scaled, and written first in the next frame.
// While the camera moves, a name is drawn from a size near enough its own, not written again for each
// small change: within a few percent through a zoom, and much further through a pan, which changes
// names' sizes only as their perspective changes, slowly, and costs main-thread time a pan can't
// spare. Once it stops, each is written at its own.

/** Names are written at sizes this many to a device pixel. */
const stepsPerPixel = 4

/** What the camera is doing, as a frame is drawn. */
export type CameraMotion = 'still' | 'panning' | 'zooming'

/** How much bigger or smaller than its own size a name may be drawn from, as the camera does this. */
const tolerance: Record<CameraMotion, number> = { still: 0, zooming: 0.02, panning: 0.15 }

export interface CachedSprite {
  /** The size it was written at, in CSS pixels. */
  size: number
}

export interface SpriteCacheOptions {
  pixelRatio: number
  /** How long a frame may spend writing names again at new sizes, in milliseconds. */
  budgetMs: number
  now?: () => number
}

interface Owed<S> {
  size: number
  write: (size: number) => S | null
}

export class SpriteCache<S extends CachedSprite> {
  private readonly sprites = new Map<string, S>()
  /** Each name's sprites, at every size it has been written. */
  private readonly sizes = new Map<string, S[]>()
  /** Names drawn from another size last frame, to write at their own first in the next. */
  private owed = new Map<string, Owed<S>>()
  private readonly pixelRatio: number
  private readonly budgetMs: number
  private readonly now: () => number
  private spentMs = 0
  private camera: CameraMotion = 'still'
  private frame = 0
  /** The frame each sprite was last drawn in. */
  private readonly drawnIn = new Map<S, number>()

  constructor({ pixelRatio, budgetMs, now = () => performance.now() }: SpriteCacheOptions) {
    this.pixelRatio = pixelRatio
    this.budgetMs = budgetMs
    this.now = now
  }

  /** Whether a name was drawn this frame from a size other than its own: another frame is owed. */
  get behind(): boolean {
    return this.owed.size > 0
  }

  /** Starts a frame, as the camera does this: writes the names left over from the last, within the frame's budget. */
  beginFrame({ camera = 'still' }: { camera?: CameraMotion } = {}): void {
    this.spentMs = 0
    this.camera = camera
    this.frame++
    const owed = this.owed
    this.owed = new Map()
    for (const [name, { size, write }] of owed) {
      if (this.spentMs >= this.budgetMs) {
        this.owed.set(name, { size, write })
        continue
      }
      if (!this.sprites.has(`${name}|${size}`)) this.write(name, size, write)
    }
  }

  /** The sprite to draw a name from at this size, written by `write` at the size given it if need be. */
  sprite(name: string, shown: number, write: (size: number) => S | null): S | null {
    const size = this.sizeFor(shown)
    const known = this.sprites.get(`${name}|${size}`)
    if (known) {
      this.owed.delete(name)
      return this.drawn(known)
    }
    const nearest = this.nearest(name, size)
    if (nearest && Math.abs(nearest.size - shown) <= shown * tolerance[this.camera]) {
      this.owed.delete(name)
      return this.drawn(nearest)
    }
    if (nearest && this.spentMs >= this.budgetMs) {
      this.owed.set(name, { size, write })
      return this.drawn(nearest)
    }
    const made = this.write(name, size, write)
    if (made) return this.drawn(made)
    if (nearest) this.owed.set(name, { size, write })
    return nearest && this.drawn(nearest)
  }

  /**
   * Forgets every sprite but those drawn this frame or the last, to make room for more, and gives the
   * ones kept, to be moved into the room left (see TextSprites.makeRoom).
   */
  keepRecent(): S[] {
    const kept: S[] = []
    for (const [key, sprite] of this.sprites) {
      if ((this.drawnIn.get(sprite) ?? -1) >= this.frame - 1) kept.push(sprite)
      else {
        this.sprites.delete(key)
        this.drawnIn.delete(sprite)
      }
    }
    for (const [name, sizes] of this.sizes) {
      const left = sizes.filter((sprite) => this.drawnIn.has(sprite))
      if (left.length > 0) this.sizes.set(name, left)
      else this.sizes.delete(name)
    }
    return kept
  }

  /** Forgets every sprite. */
  clear(): void {
    this.sprites.clear()
    this.sizes.clear()
    this.drawnIn.clear()
    this.owed.clear()
  }

  private drawn(sprite: S): S {
    this.drawnIn.set(sprite, this.frame)
    return sprite
  }

  /** The size a name shown this big is written at. */
  sizeFor(shown: number): number {
    const steps = this.pixelRatio * stepsPerPixel
    return Math.max(1, Math.round(shown * steps)) / steps
  }

  private write(name: string, size: number, write: (size: number) => S | null): S | null {
    const started = this.now()
    const made = write(size)
    this.spentMs += this.now() - started
    if (!made) return null
    this.drawnIn.set(made, this.frame)
    this.sprites.set(`${name}|${size}`, made)
    const sizes = this.sizes.get(name)
    if (sizes) sizes.push(made)
    else this.sizes.set(name, [made])
    return made
  }

  private nearest(name: string, size: number): S | null {
    let best: S | null = null
    for (const sprite of this.sizes.get(name) ?? []) if (!best || Math.abs(sprite.size - size) < Math.abs(best.size - size)) best = sprite
    return best
  }
}
