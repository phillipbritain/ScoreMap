import { expect, it } from 'vitest'
import { clusterZoom } from './clusterZoom'

it('centers on the middle of the venues', () => {
  const { middle } = clusterZoom([{ x: 100, y: 200 }, { x: 120, y: 220 }, { x: 110, y: 180 }], 4, 18)
  expect(middle).toEqual({ x: 110, y: 200 })
})

it('zooms in until the nearest two venues are 48 px apart', () => {
  // 12 px apart: two doublings make 48.
  expect(clusterZoom([{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 0, y: 40 }], 4, 18).zoom).toBeCloseTo(6)
})

it('zooms in at least one level', () => {
  expect(clusterZoom([{ x: 0, y: 0 }, { x: 100, y: 0 }], 4, 18).zoom).toBe(5)
})

it('zooms in all the way for venues at the same spot, but no further than the map can', () => {
  expect(clusterZoom([{ x: 50, y: 50 }, { x: 50, y: 50 }], 4, 18).zoom).toBe(18)
  expect(clusterZoom([{ x: 0, y: 0 }, { x: 1, y: 0 }], 17.5, 18).zoom).toBe(18)
})
