import { describe, expect, it } from 'vitest'
import { themeWith } from '../theme/testTheme'
import { sameTrails, trailShapes, type TrailOnGlobe, type TrailOnScreen, type TrailShape } from './trailLayer'

const theme = themeWith((draft) => {
  draft.trail = {
    width: 1.5,
    opacity: 0.8,
    glow: { width: 5, blur: 2, opacity: 0.3 },
    venue: { radius: 3, ring: { radius: 6, width: 1.5 } },
  }
  draft.hover.trail = { width: 3, opacity: 0.95 }
  draft.hover.venue = { radius: 4, glow: { radius: 14, opacity: 0.7 } }
})

// a ends at a dot of its own; b at a venue cluster. Both run straight, one down and one at 45°, so neither bends.
const a: TrailOnScreen = { gameId: 'a', from: { x: 100, y: 150 }, to: { x: 100, y: 200 }, dot: true }
const b: TrailOnScreen = { gameId: 'b', from: { x: 300, y: 150 }, to: { x: 350, y: 200 }, dot: false }
const shapesOf = (...pickedOut: (string | null)[]) => trailShapes([a, b], ['#aaaaaa', '#bbbbbb'], pickedOut, theme)

describe('trailShapes', () => {
  it("draws each trail from its card to its venue in its game's color, in a glow, at the theme's widths and opacities", () => {
    const lines = shapesOf().filter((shape) => shape.kind === 'line')
    expect(lines).toEqual([
      { kind: 'line', from: a.from, to: a.to, width: 5, blur: 2, color: '#aaaaaa', opacity: 0.3 },
      { kind: 'line', from: b.from, to: b.to, width: 5, blur: 2, color: '#bbbbbb', opacity: 0.3 },
      { kind: 'line', from: a.from, to: a.to, width: 1.5, blur: 0, color: '#aaaaaa', opacity: 0.8 },
      { kind: 'line', from: b.from, to: b.to, width: 1.5, blur: 0, color: '#bbbbbb', opacity: 0.8 },
    ])
  })

  it("rings a trail's own venue, with a dot on it, at the theme's sizes, but not a venue cluster's", () => {
    const circles = shapesOf().filter((shape) => shape.kind === 'circle')
    expect(circles).toEqual([
      { kind: 'circle', at: a.to, radius: 6, strokeWidth: 1.5, blur: 0, color: 'transparent', opacity: 1, stroke: '#aaaaaa', strokeOpacity: 1 },
      { kind: 'circle', at: a.to, radius: 3, strokeWidth: 0, blur: 0, color: '#aaaaaa', opacity: 1, stroke: 'transparent', strokeOpacity: 1 },
    ])
  })

  it("draws a hovered card's trail and venue dot from the hover settings, the dot lit in a glow beneath its ring", () => {
    const shapes = shapesOf('a')
    const lines = shapes.filter((shape): shape is Extract<TrailShape, { kind: 'line' }> => shape.kind === 'line' && shape.blur === 0)
    expect(lines.map(({ width, opacity }) => [width, opacity])).toEqual([
      [3, 0.95],
      [1.5, 0.8],
    ])
    expect(shapes.filter((shape) => shape.kind === 'circle')).toEqual([
      { kind: 'circle', at: a.to, radius: 14, strokeWidth: 0, blur: 1, color: '#aaaaaa', opacity: 0.7, stroke: 'transparent', strokeOpacity: 1 },
      { kind: 'circle', at: a.to, radius: 6, strokeWidth: 3, blur: 0, color: 'transparent', opacity: 1, stroke: '#aaaaaa', strokeOpacity: 1 },
      { kind: 'circle', at: a.to, radius: 4, strokeWidth: 0, blur: 0, color: '#aaaaaa', opacity: 1, stroke: 'transparent', strokeOpacity: 1 },
    ])
  })

  it("draws a selected card's trail as a hovered one's, alongside another game's under the pointer", () => {
    const boldLines = (shapes: TrailShape[]) =>
      shapes.filter((shape): shape is Extract<TrailShape, { kind: 'line' }> => shape.kind === 'line' && shape.blur === 0).map(({ width }) => width)
    // Hovered a, selected b: both bold. Nothing hovered, b selected: only b.
    expect(boldLines(shapesOf('a', 'b'))).toEqual([3, 3])
    expect(boldLines(shapesOf(null, 'b'))).toEqual([1.5, 3])
    expect(boldLines(shapesOf(null, null))).toEqual([1.5, 1.5])
  })

  it('draws a trail that bends in pieces, end to end, from its card to its venue, whichever way it goes first', () => {
    for (const firstLeg of ['straight', 'diagonal'] as const) {
      const bending: TrailOnScreen = { gameId: 'c', from: { x: 100, y: 100 }, to: { x: 200, y: 140 }, dot: true, firstLeg }
      const lines = trailShapes([bending], ['#aaaaaa'], [], theme).filter(
        (shape): shape is Extract<TrailShape, { kind: 'line' }> => shape.kind === 'line' && shape.blur === 0,
      )
      expect(lines.length).toBeGreaterThan(1)
      expect(lines[0].from).toEqual(bending.from)
      expect(lines.at(-1)!.to).toEqual(bending.to)
      for (let i = 1; i < lines.length; i++) expect(lines[i].from).toEqual(lines[i - 1].to)
    }
  })

  it('fades a trail and its venue dot with its card as it comes in or goes out', () => {
    const halfway = trailShapes([{ ...a, opacity: 0.5 }], ['#aaaaaa'], [], theme)
    expect(halfway.map((shape) => (shape.kind === 'line' ? shape.opacity : [shape.opacity, shape.strokeOpacity]))).toEqual([0.15, 0.4, [1, 0.5], [0.5, 1]])
  })
})

describe('sameTrails', () => {
  const trail: TrailOnGlobe = { gameId: 'a', color: '#aaaaaa', venue: [10, 20], start: { dx: 30, dy: -40 }, end: [10, 20], dot: true }
  const copy = (changed: Partial<TrailOnGlobe> = {}): TrailOnGlobe => ({ ...structuredClone(trail), ...changed })

  it('takes trails given afresh with every field the same as the same, needing no new frame', () => {
    expect(sameTrails([copy()], [trail])).toBe(true)
    const animated = { coming: { in: true, at: 5 }, move: { from: { dx: 1, dy: 2 }, at: 6 }, firstLeg: 'diagonal' as const }
    expect(sameTrails([copy(structuredClone(animated))], [copy(animated)])).toBe(true)
  })

  it('takes trails differing in any field, or in how many there are, as new', () => {
    for (const changed of [
      { gameId: 'b' },
      { color: '#bbbbbb' },
      { venue: [10, 21] as [number, number] },
      { start: { dx: 30, dy: -41 } },
      { end: [11, 20] as [number, number] },
      { dot: false },
      { firstLeg: 'diagonal' as const },
      { coming: { in: true, at: 5 } },
      { move: { from: { dx: 1, dy: 2 }, at: 6 } },
    ])
      expect(sameTrails([copy(changed)], [trail]), JSON.stringify(changed)).toBe(false)
    expect(sameTrails([copy({ coming: { in: true, at: 5 } })], [copy({ coming: { in: false, at: 5 } })])).toBe(false)
    expect(sameTrails([copy({ move: { from: { dx: 1, dy: 2 }, at: 6 } })], [copy({ move: { from: { dx: 1, dy: 3 }, at: 6 } })])).toBe(false)
    expect(sameTrails([trail, trail], [trail])).toBe(false)
  })
})
