import { describe, expect, it } from 'vitest'
import { SpriteCache } from './spriteCache'

/** A cache over a clock the test moves, whose writes take `writeMs` each, at pixel ratio 2. */
function cache({ budgetMs = 2, writeMs = 0 } = {}) {
  let clock = 0
  const written: string[] = []
  const sprites = new SpriteCache<{ name: string; size: number }>({ pixelRatio: 2, budgetMs, now: () => clock })
  const write = (name: string) => (size: number) => {
    clock += writeMs
    written.push(`${name}@${size}`)
    return { name, size }
  }
  const draw = (name: string, shown: number) => sprites.sprite(name, shown, write(name))
  return { sprites, written, draw }
}

describe('SpriteCache', () => {
  it('writes a name at the size it is shown, to a quarter of a device pixel, and keeps it', () => {
    const { sprites, written, draw } = cache()
    sprites.beginFrame()
    expect(draw('Leeds', 12.3)).toEqual({ name: 'Leeds', size: 12.25 })
    expect(draw('Leeds', 12.2)).toEqual({ name: 'Leeds', size: 12.25 })
    expect(written).toEqual(['Leeds@12.25'])
  })

  it('once a frame has spent its time writing, draws a name from its nearest size, and writes it first next frame', () => {
    const { sprites, written, draw } = cache({ budgetMs: 2, writeMs: 1 })
    sprites.beginFrame()
    for (const name of ['Leeds', 'York', 'Hull']) draw(name, 12)
    expect(sprites.behind).toBe(false)

    // A zoom grows them all: two fit in the frame's time.
    written.length = 0
    sprites.beginFrame()
    expect(draw('Leeds', 13)).toEqual({ name: 'Leeds', size: 13 })
    expect(draw('York', 13)).toEqual({ name: 'York', size: 13 })
    expect(draw('Hull', 13)).toEqual({ name: 'Hull', size: 12 })
    expect(written).toEqual(['Leeds@13', 'York@13'])
    expect(sprites.behind).toBe(true)

    // Hull is written before the next frame's names, though they've grown again.
    written.length = 0
    sprites.beginFrame()
    expect(draw('Leeds', 13.5)).toEqual({ name: 'Leeds', size: 13.5 })
    expect(draw('York', 13.5)).toEqual({ name: 'York', size: 13 })
    expect(draw('Hull', 13.5)).toEqual({ name: 'Hull', size: 13 })
    expect(written).toEqual(['Hull@13', 'Leeds@13.5'])
  })

  it('keeps only the sprites drawn this frame or the last when told to make room, and writes the rest again when they are wanted', () => {
    const { sprites, written, draw } = cache()
    sprites.beginFrame()
    draw('Leeds', 12)
    draw('York', 12)
    sprites.beginFrame()
    draw('Leeds', 13)
    sprites.beginFrame()
    draw('Hull', 12)

    expect(sprites.keepRecent().map(({ name, size }) => `${name}@${size}`)).toEqual(['Leeds@13', 'Hull@12'])
    written.length = 0
    draw('Leeds', 13)
    draw('York', 12)
    expect(written).toEqual(['York@12'])
  })

  it('while the camera zooms, draws a name from a size within 2% of its own, written at its own once the camera stops', () => {
    const { sprites, written, draw } = cache()
    sprites.beginFrame()
    draw('Leeds', 12)

    written.length = 0
    sprites.beginFrame({ camera: 'zooming' })
    expect(draw('Leeds', 12.1)).toEqual({ name: 'Leeds', size: 12 })
    expect(draw('Leeds', 12.25)).toEqual({ name: 'Leeds', size: 12.25 })
    expect(sprites.behind).toBe(false)

    sprites.beginFrame()
    expect(draw('Leeds', 12.1)).toEqual({ name: 'Leeds', size: 12.125 })
    expect(written).toEqual(['Leeds@12.25', 'Leeds@12.125'])
  })

  it("while the camera pans, which changes a name's size only by its perspective, draws it from a size within 15% of its own", () => {
    const { sprites, written, draw } = cache()
    sprites.beginFrame()
    draw('Leeds', 12)

    written.length = 0
    sprites.beginFrame({ camera: 'panning' })
    expect(draw('Leeds', 10.5)).toEqual({ name: 'Leeds', size: 12 })
    expect(draw('Leeds', 10)).toEqual({ name: 'Leeds', size: 10 })
    expect(written).toEqual(['Leeds@10'])
  })

  it('always writes a name it has no sprite for, whatever the time spent', () => {
    const { sprites, written, draw } = cache({ budgetMs: 1, writeMs: 5 })
    sprites.beginFrame()
    draw('Leeds', 12)
    draw('York', 12)
    expect(written).toEqual(['Leeds@12', 'York@12'])
    expect(sprites.behind).toBe(false)
  })
})
