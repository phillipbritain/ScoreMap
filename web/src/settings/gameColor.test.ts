import { describe, expect, it } from 'vitest'
import { themeWith } from '../theme/testTheme'
import { accentColor, gameColor } from './gameColor'

/** A theme whose statuses and sports each have a color of their own. */
const theme = themeWith((draft) => {
  draft.palette.live.main = '#ff0000'
  draft.palette.upcoming.main = '#00ff00'
  draft.palette.final.main = '#0000ff'
  draft.palette.sports.Football = '#123456'
  draft.palette.sports.Basketball = '#abcdef'
})

describe('gameColor', () => {
  it("is the theme's color for the game's sport", () => {
    expect(gameColor({ sport: 'Football' }, theme)).toBe('#123456')
    expect(gameColor({ sport: 'Basketball' }, theme)).toBe('#abcdef')
  })

  it('is the same whatever the league or status', () => {
    const colors = (['Live', 'Upcoming', 'Final'] as const).map((status) => gameColor({ sport: 'Football', league: 'NCAA Football', status } as never, theme))

    expect(new Set(colors)).toEqual(new Set(['#123456']))
  })

  it("is the theme's accent for a sport the theme has no color for", () => {
    expect(gameColor({ sport: 'Curling' }, theme)).toBe(accentColor(theme))
    expect(accentColor(theme)).toBe('#ff0000')
  })
})
