import { expect, it } from 'vitest'
import { nearestWithin } from './markerReach'

it('picks the marker nearest the point', () => {
  const markers = [{ x: 10, y: 0, id: 'a' }, { x: 0, y: 6, id: 'b' }, { x: -12, y: 0, id: 'c' }]
  expect(nearestWithin({ x: 0, y: 0 }, markers, 14)?.id).toBe('b')
})

it('picks nothing out of reach', () => {
  expect(nearestWithin({ x: 0, y: 0 }, [{ x: 15, y: 0 }], 14)).toBeUndefined()
  expect(nearestWithin({ x: 0, y: 0 }, [{ x: 14, y: 0 }], 14)).toEqual({ x: 14, y: 0 })
})
