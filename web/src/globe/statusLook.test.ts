import { describe, expect, it } from 'vitest'
import { themeWith } from '../theme/testTheme'
import type { Theme } from '../theme/tokens'
import {
  groupStatus,
  selectedStacking,
  smallPinWidth,
  stacking,
  statusLook,
  statusProminence,
} from './statusLook'

/** A theme whose status looks are each unlike the built-in theme's, and unlike each other's. */
function testTheme(): Theme {
  return themeWith((draft) => {
    const looks = {
      live: [4, 20],
      upcoming: [3, 12],
      final: [2, 6],
    } as const
    for (const [status, [coreRadius, glowRadius]] of Object.entries(looks) as [keyof typeof looks, (typeof looks)[keyof typeof looks]][]) {
      draft.pin[status] = {
        core: { color: '#ffffff', radius: coreRadius, opacity: 0.9, ring: 1 },
        glow: { radius: glowRadius, opacity: 0.5 },
        dim: 0,
      }
      draft.cluster[status].opacity = coreRadius / 4
    }
  })
}

const theme = testTheme()

describe('the status a group of games shows as', () => {
  it('is the most prominent among them', () => {
    expect(groupStatus(['Final', 'Live', 'Upcoming'])).toBe('Live')
    expect(groupStatus(['Final', 'Upcoming'])).toBe('Upcoming')
  })

  it('is Final only when all its games are', () => {
    expect(groupStatus(['Final', 'Final'])).toBe('Final')
  })
})

describe('the status look', () => {
  it("is each status's look, gathered from the pin and cluster tokens", () => {
    expect(statusLook(theme, 'Live')).toMatchObject({ glow: { radius: 20 }, clusterOpacity: 1 })
    expect(statusLook(theme, 'Upcoming')).toMatchObject({ core: { radius: 3 } })
    expect(statusLook(theme, 'Final')).toMatchObject({ clusterOpacity: 0.5, glow: { radius: 6 } })
  })

  it('draws Live on top, then Upcoming, then Final', () => {
    expect(stacking.Live).toBeGreaterThan(stacking.Upcoming)
    expect(stacking.Upcoming).toBeGreaterThan(stacking.Final)
  })

  it('draws the selected card above every other', () => {
    for (const status of statusProminence) expect(selectedStacking).toBeGreaterThan(stacking[status])
  })

  it("measures a small pin by the widest glow in the theme, of which the inner part shows", () => {
    expect(smallPinWidth(theme)).toBe(Math.round(2 * 0.6 * 20))
    const wideFinal = themeWith((draft) => {
      draft.pin.final.glow.radius = 30
    })
    expect(smallPinWidth(wideFinal)).toBe(36)
  })
})
