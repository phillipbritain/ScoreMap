import { describe, expect, it } from 'vitest'
import { LngLat, LngLatBounds, mercatorCoordinate, Point } from './geometry'

describe('LngLat', () => {
  it('wraps a longitude into -180 to 180, as MapLibre does', () => {
    expect(new LngLat(190, 10).wrap().toArray()).toEqual([-170, 10])
    expect(new LngLat(-190, 10).wrap().toArray()).toEqual([170, 10])
    expect(new LngLat(540, 0).wrap().lng).toBe(180)
    expect(new LngLat(-180, 0).wrap().lng).toBe(180)
  })

  it('takes a place in any of the shapes the app gives one', () => {
    expect(LngLat.convert([1, 2]).toArray()).toEqual([1, 2])
    expect(LngLat.convert({ lng: 3, lat: 4 }).toArray()).toEqual([3, 4])
    const place = new LngLat(5, 6)
    expect(LngLat.convert(place)).toBe(place)
  })

  it('refuses a latitude off the globe', () => {
    expect(() => new LngLat(0, 91)).toThrow()
  })
})

describe('Point', () => {
  it('adds, subtracts, scales and measures as MapLibre’s', () => {
    const a = new Point(3, 4)
    expect(a.add({ x: 1, y: 1 })).toEqual(new Point(4, 5))
    expect(a.sub({ x: 1, y: 1 })).toEqual(new Point(2, 3))
    expect(a.mult(2)).toEqual(new Point(6, 8))
    expect(a.div(2)).toEqual(new Point(1.5, 2))
    expect(a.dist({ x: 0, y: 0 })).toBe(5)
    expect(Point.convert([3, 4]).equals(a)).toBe(true)
  })
})

describe('LngLatBounds', () => {
  it('grows to hold each place, and gives its corners as MapLibre takes them', () => {
    const bounds = new LngLatBounds([0, 0], [0, 0]).extend([10, -5]).extend({ lng: -3, lat: 8 })
    expect(bounds.toArray()).toEqual([
      [-3, -5],
      [10, 8],
    ])
    expect(bounds.getCenter().toArray()).toEqual([3.5, 1.5])
  })
})

describe('mercatorCoordinate', () => {
  it('puts a place on the Web Mercator square from its top left, as MapLibre’s MercatorCoordinate', () => {
    expect(mercatorCoordinate({ lng: 0, lat: 0 })).toEqual({ x: 0.5, y: 0.5 })
    expect(mercatorCoordinate({ lng: 180, lat: 0 }).x).toBe(1)
    expect(mercatorCoordinate({ lng: -180, lat: 0 }).x).toBe(0)
    // The square's top and bottom edges, at Web Mercator's latitude limit.
    expect(mercatorCoordinate({ lng: 0, lat: 85.051128779807 }).y).toBeCloseTo(0, 9)
    expect(mercatorCoordinate({ lng: 0, lat: -85.051128779807 }).y).toBeCloseTo(1, 9)
  })
})
