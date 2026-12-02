import { describe, expect, it } from 'vitest'
import { countQuads, glyphAtlas, type Glyph } from './countGlyphs'

/** A digit's glyph `width` wide (its field 6 px wider, for the font server's border), advancing `advance`. */
const glyph = (width: number, advance: number): Glyph => ({
  bitmap: { width: width + 6, height: 23, data: new Uint8Array((width + 6) * 23).fill(width) },
  metrics: { width, height: 17, left: 1, top: -4, advance },
})

const atlas = glyphAtlas(new Map([['1', glyph(6, 10)], ['2', glyph(10, 14)]]))

describe('glyphAtlas', () => {
  it('packs the glyphs side by side, each with a clear pixel all round', () => {
    expect([...atlas.rects]).toEqual([
      ['1', { x: 0, y: 0, w: 14, h: 25 }],
      ['2', { x: 14, y: 0, w: 18, h: 25 }],
    ])
    expect([atlas.data[0], atlas.data[atlas.width + 1], atlas.data[atlas.width + 15]]).toEqual([0, 6, 10])
  })
})

describe('countQuads', () => {
  it("lays a count out as MapLibre does a centered label: glyph after glyph by advance, the line centered, each field from its glyph's left and top", () => {
    expect(countQuads('12', atlas).map(({ x, y, w, h }) => [x, y, w, h])).toEqual([
      // 24 across: the first starts 12 left of the anchor, its field 4 further (border and padding) and 1 right (its left).
      [-12 + 1 - 4, -17 + 4 - 4, 14, 25],
      [-2 + 1 - 4, -17 + 4 - 4, 18, 25],
    ])
  })

  it('leaves out a digit the font has no glyph for', () => {
    expect(countQuads('3', atlas)).toEqual([])
  })
})
