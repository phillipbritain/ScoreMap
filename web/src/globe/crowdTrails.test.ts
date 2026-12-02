import { describe, expect, it } from 'vitest'
import { routeTrails, type PlacedBox } from './crowdTrails'

// A card moved up and left of its venue. Leaving where it faces its venue, at (20, 8), its trail runs
// across to (68, 8) and then at 45° to the venue, or at 45° to (52, 40) and then across: as long either
// way, so it goes straight first unless that way crosses something the other doesn't.
const moved: PlacedBox = { gameId: 'moved', moved: true, x: 0, y: 0, width: 40, height: 20, venueX: 100, venueY: 40 }

// A card that isn't moved, centered at (x, y), with its venue at (venueX, venueY).
const card = (gameId: string, x: number, y: number, width: number, height: number, venueX: number, venueY: number): PlacedBox => ({
  gameId,
  moved: false,
  x,
  y,
  width,
  height,
  venueX,
  venueY,
})

const firstLeg = (cards: PlacedBox[], gameId = 'moved') =>
  routeTrails(cards.map((card) => ({ ...card, end: { x: card.venueX, y: card.venueY } }))).get(gameId)!.firstLeg

describe('routeTrails', () => {
  describe('round another card', () => {
    // A card above the trail's first leg, whose bottom, with the 2 px kept clear of cards, is the leg itself at y = 1 + 5 + 2.
    it('takes a trail running just clear of a card', () => {
      expect(firstLeg([moved, card('above', 35, 1, 6, 10, 35, -30)])).toBe('straight')
    })

    it('takes another way round a card the trail runs into, by half a pixel', () => {
      expect(firstLeg([moved, card('above', 35, 1.5, 6, 10, 35, -30)])).toBe('diagonal')
    })

    // A card below the trail's 45° leg, whose top right corner, with the 2 px kept clear, is on the leg at (80, 20).
    it('takes a trail passing just clear of a card’s corner', () => {
      expect(firstLeg([moved, card('below', 75, 25, 6, 6, 75, 60)])).toBe('straight')
    })

    it('takes another way round a card whose corner the trail cuts, by half a pixel', () => {
      expect(firstLeg([moved, card('below', 75, 24.5, 6, 6, 75, 60)])).toBe('diagonal')
    })
  })

  describe('round trails routed already', () => {
    // A card above the first leg, its trail straight down to a venue on the leg at (40, 8).
    it('takes a trail that another trail only ends on', () => {
      expect(firstLeg([card('above', 40, -20, 10, 10, 40, 8), moved])).toBe('straight')
    })

    it('takes another way round a trail it would cross, by half a pixel', () => {
      expect(firstLeg([card('above', 40, -20, 10, 10, 40, 8.5), moved])).toBe('diagonal')
    })

    // Leaving at (4, 10), its trail runs down to (4, 64) and at 45° to its venue, or at 45° to (40, 46)
    // and then down. Down first, it runs along the other card's trail, from (4, 75) up to its venue at (4, 40).
    it('takes a trail running along another, which doesn’t cross it', () => {
      const below: PlacedBox = { ...moved, venueX: 40, venueY: 100 }
      expect(firstLeg([card('below', 4, 80, 10, 10, 4, 40), below])).toBe('straight')
    })
  })
})
