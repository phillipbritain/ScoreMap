import { describe, expect, it } from 'vitest'
import { globeFonts } from './globeFonts'
import { isHexColor } from './palette'
import { sports, statusKey, theme, zoomStops } from './tokens'

describe('tokens', () => {
  it('resolves every shared CSS token to a concrete value, not a var() alias', () => {
    expect(isHexColor(theme.palette.primary.light)).toBe(true)
    expect(isHexColor(theme.palette.secondary.main)).toBe(true)
    expect(isHexColor(theme.palette.secondary.contrastText)).toBe(true)
    expect(isHexColor(theme.palette.background.paper)).toBe(true)
    expect(isHexColor(theme.palette.accent)).toBe(true)
    expect(isHexColor(theme.scoreCard.fill)).toBe(true)
    expect(isHexColor(theme.scoreCard.text)).toBe(true)
    expect(isHexColor(theme.selection.color)).toBe(true)
    expect(theme.selection.width).toBeGreaterThan(0)
    expect(theme.scoreCard.frost).toBeGreaterThanOrEqual(0)
    expect(theme.scoreCard.frost).toBeLessThanOrEqual(1)
  })

  it('gives every sport a #rrggbb color', () => {
    for (const sport of sports) {
      expect(isHexColor(theme.palette.sports[sport]), sport).toBe(true)
    }
  })

  it('uses supported OpenFreeMap globe fonts everywhere', () => {
    for (const font of [
      theme.placeNames.city.font,
      theme.placeNames.state.font,
      theme.placeNames.country.font,
      theme.cluster.count.font,
    ]) {
      expect(globeFonts.get(font.name)).toEqual(font)
    }
  })

  it('sorts zoom stops furthest out first', () => {
    expect(zoomStops({ '11': 20, '4': 12, '7': 14 })).toEqual([
      [4, 12],
      [7, 14],
      [11, 20],
    ])
  })

  it('maps each game status to its lowercase key', () => {
    expect(statusKey('Live')).toBe('live')
    expect(statusKey('Upcoming')).toBe('upcoming')
    expect(statusKey('Final')).toBe('final')
  })
})
