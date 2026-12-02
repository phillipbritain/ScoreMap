import { describe, expect, it } from 'vitest'
import { notoSansRegular } from '../theme/globeFonts'
import { themeWith } from '../theme/testTheme'
import type { Theme } from '../theme/tokens'
import type { GameStatus } from '../games/game'
import { gatheringShapes, type GatheringOnScreen, type GatheringShape } from './gatheringLayer'
import { smallPinReach } from './panelClearance'

type Circle = Extract<GatheringShape, { kind: 'circle' }>

const cardCluster = (status: GameStatus, more: Partial<GatheringOnScreen & { kind: 'cardCluster' }> = {}): GatheringOnScreen => ({
  kind: 'cardCluster',
  gameIds: ['a', 'b', 'c'],
  lngLat: [0, 0],
  status,
  color: '#123456',
  hotIndicator: false,
  x: 100,
  y: 100,
  nearness: 1,
  ...more,
})

const smallPin = (status: GameStatus, more: Partial<GatheringOnScreen & { kind: 'smallPin' }> = {}): GatheringOnScreen => ({
  kind: 'smallPin',
  gameId: 'a',
  lngLat: [0, 0],
  status,
  color: '#123456',
  hotIndicator: false,
  selected: false,
  x: 100,
  y: 100,
  nearness: 1,
  ...more,
})

const circles = (shapes: GatheringShape[]) => shapes.filter((shape): shape is Circle => shape.kind === 'circle')

/** The built-in theme, with clusters in sizes of their own. */
function sizedTheme(): Theme {
  return themeWith((draft) => {
    draft.cluster.radius = 14
    draft.cluster.outlineWidth = 2
  })
}

describe('card clusters', () => {
  it('glow as small pins of their status do, as strongly as the theme says, or not at all', () => {
    const theme = themeWith((draft) => {
      draft.pin.live.glow.opacity = 0.8
      draft.pin.final.glow.opacity = 0
      draft.cluster.glowOpacity = 0.5
    })
    const glow = (status: GameStatus) => circles(gatheringShapes([cardCluster(status)], theme)).find(({ blur }) => blur === 1)
    expect(glow('Live')?.opacity).toBeCloseTo(0.4, 6)
    expect(glow('Final')?.opacity ?? 0).toBe(0)
  })

  it('fade their disc and outline as the status they show as says, keeping counts readable', () => {
    const theme = themeWith((draft) => {
      draft.cluster.live.opacity = 1
      draft.cluster.final.opacity = 0.4
    })
    const faded = (status: GameStatus) => {
      const shapes = gatheringShapes([cardCluster(status)], theme)
      const disc = circles(shapes).find(({ strokeWidth }) => strokeWidth > 0)!
      const count = shapes.find((shape) => shape.kind === 'count')!
      return [disc.opacity, disc.strokeOpacity, count.opacity]
    }
    expect(faded('Live')).toEqual([1, 1, 1])
    expect(faded('Final')).toEqual([0.4, 0.4, 1])
  })

  it("draw at the theme's size, the outline inside it, and the glow matching a pin's span", () => {
    const sized = sizedTheme()
    const { core, glow } = sized.pin.live
    const [halo, disc] = circles(gatheringShapes([cardCluster('Live')], sized))
    expect([disc.radius, disc.strokeWidth]).toEqual([14 - 2, 2])
    expect(halo.radius).toBe(glow.radius + 14 - core.radius - core.ring)
    expect(circles(gatheringShapes([cardCluster('Final')], sized)).map(({ radius }) => radius)).toEqual([0, 12])
  })

  it("write their count in the theme's font size and count color, or the cluster's color without one", () => {
    const theme = themeWith((draft) => {
      draft.cluster.count = { font: notoSansRegular, size: 16, color: '#00ff00' }
    })
    expect(gatheringShapes([cardCluster('Live')], theme).find((shape) => shape.kind === 'count')).toMatchObject({ text: '3', size: 16, color: '#00ff00' })
    const uncolored = themeWith((draft) => {
      draft.cluster.count.color = null
    })
    expect(gatheringShapes([cardCluster('Live')], uncolored).find((shape) => shape.kind === 'count')).toMatchObject({ color: '#123456' })
  })

  it("draw the hot indicator's halo for a hot game with no room, around the disc and faded as it is", () => {
    const theme = themeWith((draft) => {
      draft.cluster.final.opacity = 0.4
    })
    const [halo] = gatheringShapes([cardCluster('Final', { hotIndicator: true })], theme).filter((shape) => shape.kind === 'hotIndicator')
    expect(halo).toMatchObject({ reach: theme.cluster.radius, halo: theme.cluster.hotIndicator, opacity: 0.4 })
    expect(gatheringShapes([cardCluster('Final')], theme).some((shape) => shape.kind === 'hotIndicator')).toBe(false)
  })
})

describe('small pins', () => {
  it('light their glow and ring in their color', () => {
    const [glow, core] = circles(gatheringShapes([smallPin('Upcoming')], sizedTheme()))
    expect([glow.color, core.stroke]).toEqual(['#123456', '#123456'])
  })

  it("light their core in their color, or in a fixed core color when set", () => {
    const theme = themeWith((draft) => {
      draft.pin.live.core.color = '#ffcccc'
      draft.pin.upcoming.core.color = null
    })
    const core = (status: GameStatus) => circles(gatheringShapes([smallPin(status)], theme)).at(-1)!.color
    expect(core('Live')).toBe('#ffcccc')
    expect(core('Upcoming')).toBe('#123456')
  })

  it('draw Live cores over others, all over every glow', () => {
    const pins = [smallPin('Live', { gameId: 'live' }), smallPin('Final', { gameId: 'final', color: '#654321' })]
    const shapes = circles(gatheringShapes(pins, sizedTheme()))
    expect(shapes.map(({ blur, stroke }) => (blur === 1 ? 'glow' : stroke))).toEqual(['glow', 'glow', '#654321', '#123456'])
  })

  it("ring the selected game's pin in the theme's selection color and width, out to as far as a small pin reaches", () => {
    const theme = themeWith((draft) => {
      draft.selection = { color: '#00ff00', width: 4 }
    })
    const ring = circles(gatheringShapes([smallPin('Live', { selected: true })], theme)).at(-1)
    expect(ring).toMatchObject({ radius: smallPinReach - 4, strokeWidth: 4, stroke: '#00ff00', color: 'transparent' })
    expect(circles(gatheringShapes([smallPin('Live')], theme)).some(({ stroke }) => stroke === '#00ff00')).toBe(false)
  })
})

describe('venue clusters', () => {
  it("draw a ring around a dot, in their color, at the trail's venue dot sizes", () => {
    const theme = themeWith((draft) => {
      draft.trail.venue = { radius: 3, ring: { radius: 6, width: 1.5 } }
    })
    const venue: GatheringOnScreen = { kind: 'venueCluster', lngLat: [0, 0], color: '#123456', x: 10, y: 20, nearness: 1 }
    expect(circles(gatheringShapes([venue], theme)).map(({ radius, strokeWidth, color, stroke }) => [radius, strokeWidth, color, stroke])).toEqual([
      [6, 1.5, 'transparent', '#123456'],
      [3, 0, '#123456', 'transparent'],
    ])
  })
})

describe('further from the camera', () => {
  it('shrinks circles in proportion, and halos and counts half as much, as MapLibre does', () => {
    const shapes = gatheringShapes([cardCluster('Live', { hotIndicator: true, nearness: 0.6 })], sizedTheme())
    expect(shapes.map(({ kind, scale }) => [kind, scale])).toEqual([
      ['circle', 0.6],
      ['hotIndicator', 0.8],
      ['circle', 0.6],
      ['count', 0.8],
    ])
  })
})
