import { describe, expect, it } from 'vitest'
import {
  nextMarkerInDirection,
  panOffsetForArrow,
  pickTabStop,
  recoverFocusTarget,
  type GlobeMarker,
} from './markerNavigation'

const card = (gameId: string, x: number, y: number): GlobeMarker => ({
  id: `card:${gameId}`,
  kind: 'card',
  x,
  y,
  gameIds: [gameId],
})

const pin = (gameId: string, x: number, y: number): GlobeMarker => ({
  id: `pin:${gameId}`,
  kind: 'smallPin',
  x,
  y,
  gameIds: [gameId],
})

const cluster = (gameIds: string[], x: number, y: number, id = `cluster:${[...gameIds].sort().join(',')}`): GlobeMarker => ({
  id,
  kind: 'cardCluster',
  x,
  y,
  gameIds,
})

describe('markerNavigation', () => {
  describe('pickTabStop', () => {
    const screen = { width: 800, height: 600 }

    it('returns null when no marker is on screen so the bare globe holds the single Tab stop', () => {
      expect(pickTabStop([], null, screen)).toBeNull()
      expect(pickTabStop([], 'card:A', screen)).toBeNull()
    })

    it('picks the last focused marker when it is still on screen', () => {
      const markers = [card('center', 400, 300), card('corner', 50, 50)]
      expect(pickTabStop(markers, 'card:corner', screen)).toBe('card:corner')
    })

    it('picks the marker nearest the middle of the screen when no last focused marker is on screen', () => {
      const markers = [card('left', 100, 300), cluster(['B', 'C'], 420, 290), pin('D', 700, 500)]
      expect(pickTabStop(markers, null, screen)).toBe(markers[1].id)
      expect(pickTabStop(markers, 'card:gone', screen)).toBe(markers[1].id)
    })
  })

  describe('nextMarkerInDirection', () => {
    it('moves to the nearest marker in each arrow direction across cards, clusters and small pins', () => {
      const center = card('C', 200, 200)
      const rightNear = pin('R1', 300, 210)
      const rightFar = card('R2', 450, 200)
      const left = cluster(['L1', 'L2'], 80, 195)
      const up = card('U', 205, 90)
      const down = card('D', 195, 340)
      const markers = [center, rightNear, rightFar, left, up, down]

      expect(nextMarkerInDirection(markers, center.id, 'ArrowRight')).toBe(rightNear)
      expect(nextMarkerInDirection(markers, rightNear.id, 'ArrowRight')).toBe(rightFar)
      expect(nextMarkerInDirection(markers, center.id, 'ArrowLeft')).toBe(left)
      expect(nextMarkerInDirection(markers, center.id, 'ArrowUp')).toBe(up)
      expect(nextMarkerInDirection(markers, center.id, 'ArrowDown')).toBe(down)
    })

    it('returns null at the edge when no marker lies in that direction so the globe pans instead', () => {
      const top = card('T', 200, 100)
      const belowSlightlyRight = card('B', 210, 280)
      expect(nextMarkerInDirection([top, belowSlightlyRight], top.id, 'ArrowRight')).toBeNull()
      expect(nextMarkerInDirection([top, belowSlightlyRight], top.id, 'ArrowUp')).toBeNull()
      expect(nextMarkerInDirection([top, belowSlightlyRight], top.id, 'ArrowDown')).toBe(belowSlightlyRight)
    })

    it('prefers an aligned marker ahead over a closer marker far off axis', () => {
      const start = card('S', 100, 200)
      const aligned = card('A', 220, 200)
      const diagonal = card('D', 170, 290)
      expect(nextMarkerInDirection([start, aligned, diagonal], start.id, 'ArrowRight')).toBe(aligned)
    })
  })

  describe('recoverFocusTarget', () => {
    it('moves focus to the card cluster when a focused score card joins it', () => {
      const departed = card('A', 200, 200)
      const joined = cluster(['A', 'B'], 260, 210)
      const nearby = card('C', 210, 200)
      expect(recoverFocusTarget([nearby, joined], departed)).toBe(joined)
    })

    it('moves focus to its score card when a focused small pin is revealed', () => {
      const departed = pin('A', 200, 200)
      const revealed = card('A', 240, 180)
      const nearby = card('B', 205, 200)
      expect(recoverFocusTarget([nearby, revealed], departed)).toBe(revealed)
    })

    it('moves focus to a revealed score card when a focused card cluster splits', () => {
      const departed = cluster(['A', 'B'], 200, 200)
      const cardA = card('A', 180, 180)
      const cardB = card('B', 250, 220)
      const unrelated = card('C', 202, 200)
      expect(recoverFocusTarget([unrelated, cardA, cardB], departed)).toBe(cardA)
    })

    it('moves focus to the marker nearest where a departed off-screen marker was', () => {
      const departed = card('A', 20, 200)
      const near = pin('B', 110, 210)
      const far = card('C', 600, 200)
      expect(recoverFocusTarget([far, near], departed)).toBe(near)
    })

    it('returns null when no markers remain on screen so focus moves to the bare globe', () => {
      expect(recoverFocusTarget([], card('A', 200, 200))).toBeNull()
    })
  })

  describe('panOffsetForArrow', () => {
    it('returns screen pan offsets in the pressed arrow direction', () => {
      expect(panOffsetForArrow('ArrowRight', 100)).toEqual([100, 0])
      expect(panOffsetForArrow('ArrowLeft', 100)).toEqual([-100, 0])
      expect(panOffsetForArrow('ArrowDown', 100)).toEqual([0, 100])
      expect(panOffsetForArrow('ArrowUp', 100)).toEqual([0, -100])
    })
  })
})
