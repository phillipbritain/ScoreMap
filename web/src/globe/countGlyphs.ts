import type { Map as MapLibreMap } from 'maplibre-gl'

/**
 * A digit's glyph as the map's font server gives it (see ADR-0006): a signed distance field, and how
 * it sits on the line, in the font server's 24 px em.
 */
export interface Glyph {
  bitmap: { width: number; height: number; data: Uint8Array }
  metrics: { width: number; height: number; left: number; top: number; advance: number; isDoubleResolution?: boolean }
}

/** The digits' glyphs packed side by side, each a pixel clear of the next, for a texture. */
export interface GlyphAtlas {
  width: number
  height: number
  data: Uint8Array
  /** Where each digit's glyph is in the atlas, with a pixel's clear border all round. */
  rects: ReadonlyMap<string, { x: number; y: number; w: number; h: number }>
  glyphs: ReadonlyMap<string, Glyph>
}

/** A glyph of a count where it's drawn, in pixels from the count's anchor at a 24 px em, and where in the atlas. */
export interface GlyphQuad {
  x: number
  y: number
  w: number
  h: number
  tex: { x: number; y: number; w: number; h: number }
}

const digits = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']

// MapLibre's shaping: the em it lays text out at, how far above the line glyphs are drawn from, and
// the border the font server leaves round each glyph's field (see its shaping.ts and quads.ts).
const oneEm = 24
const lineOffset = -17
const glyphBorder = 3

/**
 * The digits of a font from the map's font server, as MapLibre asks for them for its own text: null
 * once it's clear there are none (a style with no glyphs, as the tests' is).
 */
export async function countGlyphs(map: MapLibreMap, font: string): Promise<GlyphAtlas | null> {
  try {
    const glyphs = (await map.style.glyphManager.getGlyphs({ [font]: { default: digits } }))[font]?.default ?? {}
    const found = new Map(digits.flatMap((digit): [string, Glyph][] => (glyphs[digit] ? [[digit, glyphs[digit]]] : [])))
    return found.size === digits.length ? glyphAtlas(found) : null
  } catch {
    return null
  }
}

/** The glyphs packed side by side, as MapLibre's glyph atlas packs them, a pixel apart. */
export function glyphAtlas(glyphs: ReadonlyMap<string, Glyph>): GlyphAtlas {
  const padding = 1
  const rects = new Map<string, { x: number; y: number; w: number; h: number }>()
  let width = 0
  let height = 0
  for (const [digit, { bitmap }] of glyphs) {
    rects.set(digit, { x: width, y: 0, w: bitmap.width + 2 * padding, h: bitmap.height + 2 * padding })
    width += bitmap.width + 2 * padding
    height = Math.max(height, bitmap.height + 2 * padding)
  }
  const data = new Uint8Array(Math.max(1, width) * Math.max(1, height))
  for (const [digit, { bitmap }] of glyphs) {
    const rect = rects.get(digit)!
    for (let row = 0; row < bitmap.height; row++)
      data.set(bitmap.data.subarray(row * bitmap.width, (row + 1) * bitmap.width), (rect.y + padding + row) * width + rect.x + padding)
  }
  return { width, height, data, rects, glyphs }
}

/**
 * Where each of a count's glyphs is drawn, as MapLibre lays out a one-line label anchored at its
 * middle (`text-anchor: center`): the glyphs one after another by their advance, the line centered on
 * the anchor, each glyph's field drawn from its left and top, at a 24 px em. Scaled to the text's size
 * on screen by size / 24.
 */
export function countQuads(text: string, atlas: GlyphAtlas): GlyphQuad[] {
  const placed = [...text].flatMap((digit) => {
    const glyph = atlas.glyphs.get(digit)
    const tex = atlas.rects.get(digit)
    return glyph && tex ? [{ glyph, tex }] : []
  })
  const advance = placed.reduce((sum, { glyph }) => sum + glyph.metrics.advance, 0)
  let x = -advance / 2
  return placed.map(({ glyph: { metrics }, tex }) => {
    // The field's rect has the atlas's pixel round it, on top of the font server's border.
    const rectBuffer = glyphBorder + 1
    const textureScale = metrics.isDoubleResolution ? 2 : 1
    const quad = { x: x + metrics.left - rectBuffer, y: lineOffset - metrics.top - rectBuffer, w: tex.w / textureScale, h: tex.h / textureScale, tex }
    x += metrics.advance
    return quad
  })
}

export const countEm = oneEm
