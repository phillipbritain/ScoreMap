import { describe, expect, it } from 'vitest'
import {
  firstVisitSettings,
  isLeagueOn,
  withConference,
  withLeague,
  type ViewerSettings,
} from '../settings/viewerSettings'
import {
  canShowPicks,
  noPicks,
  picksFrom,
  progressFromSaved,
  settingsForChoice,
  settingsForPicks,
} from './welcomeTour'

const nfl = { name: 'NFL', sport: 'Football', conferences: [] }
const nba = { name: 'NBA', sport: 'Basketball', conferences: [] }
const mls = { name: 'MLS', sport: 'Soccer', conferences: [] }
const ncaaf = { name: 'NCAA Football', sport: 'Football', conferences: ['SEC', 'ACC', 'Big Ten'] }
const leagues = [nfl, nba, mls, ncaaf]

/** Settings a viewer might have before choosing: some leagues off, fewer score cards, globe view. */
const before: ViewerSettings = {
  ...firstVisitSettings,
  hiddenLeagues: ['NBA'],
  cardCount: 'fewer',
  view: 'globe',
}

describe('what each Pick Sports choice does to the viewer settings', () => {
  it('Top Events turns "Top Events" on', () => {
    expect(settingsForChoice(before, 'topEvents', leagues).topEventsOnly).toBe(true)
  })

  it('Everything turns "Top Events" off with every league on', () => {
    const after = settingsForChoice({ ...before, topEventsOnly: true }, 'everything', leagues)

    expect(after.topEventsOnly).toBe(false)
    expect(leagues.every((league) => isLeagueOn(after, league.name))).toBe(true)
  })

  it('My Leagues turns "Top Events" off with every league off, for its picker to switch on', () => {
    const after = settingsForChoice({ ...before, topEventsOnly: true }, 'myLeagues', leagues)

    expect(after.topEventsOnly).toBe(false)
    expect(leagues.some((league) => isLeagueOn(after, league.name))).toBe(false)
  })

  it.each(['topEvents', 'everything', 'myLeagues'] as const)(
    '%s leaves the Display settings as they were',
    (choice) => {
      const after = settingsForChoice(before, choice, leagues)

      expect(after.cardCount).toBe('fewer')
      expect(after.view).toBe('globe')
    },
  )

  it("Top Events leaves the league switches as they were, as the rail's does", () => {
    expect(settingsForChoice(before, 'topEvents', leagues).hiddenLeagues).toEqual(['NBA'])
  })
})

describe('submitting My Leagues picks', () => {
  const nothingOn = settingsForChoice(before, 'myLeagues', leagues)

  it("can't be pressed with nothing picked", () => {
    expect(canShowPicks(nothingOn, leagues)).toBe(false)
  })

  it('can be pressed once a league is picked', () => {
    expect(canShowPicks(withLeague(nothingOn, 'NBA', true), leagues)).toBe(true)
  })

  it("can't be pressed before the leagues have loaded", () => {
    expect(canShowPicks(firstVisitSettings, [])).toBe(false)
  })
})

describe("My Leagues' picks", () => {
  const change = (picks: typeof noPicks, edit: (settings: ViewerSettings) => ViewerSettings) =>
    picksFrom(edit(settingsForPicks(before, picks, leagues)), leagues)

  it('start with every league off, showing all their conferences', () => {
    const shown = settingsForPicks({ ...before, chosenConferences: { 'NCAA Football': ['ACC'] } }, noPicks, leagues)

    expect(leagues.some((league) => isLeagueOn(shown, league.name))).toBe(false)
    expect(shown.chosenConferences).toEqual({})
  })

  it('apply the leagues picked and the conferences chosen, as the rail saves them', () => {
    let picks = change(noPicks, (settings) => withLeague(settings, 'NCAA Football', true))
    picks = change(picks, (settings) => withConference(settings, 'NCAA Football', 'SEC', true))
    picks = change(picks, (settings) => withConference(settings, 'NCAA Football', 'Big Ten', true))
    const applied = settingsForPicks(before, picks, leagues)

    expect(applied.topEventsOnly).toBe(false)
    expect(isLeagueOn(applied, 'NCAA Football')).toBe(true)
    expect(isLeagueOn(applied, 'NFL')).toBe(false)
    expect(applied.chosenConferences).toEqual({ 'NCAA Football': ['SEC', 'Big Ten'] })
  })
})

describe('progressFromSaved', () => {
  it('keeps active and legacy in-progress steps active', () => {
    for (const saved of ['active', 'welcome', 'controls', 'scoreCard', 'eventPanel', 'panelTabs', 'panelWatch']) {
      expect(progressFromSaved(saved)).toBe('active')
    }
  })

  it('treats finished, legacy allSet, and unknown values as finished', () => {
    for (const saved of ['finished', 'allSet', 'unknown', null, 42]) {
      expect(progressFromSaved(saved)).toBe('finished')
    }
  })
})
