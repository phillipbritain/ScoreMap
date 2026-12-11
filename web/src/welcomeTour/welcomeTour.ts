import { isLeagueOn, withAllLeagues, withLeague, type League, type ViewerSettings } from '../settings/viewerSettings'

/**
 * The welcome tour (see GLOSSARY.md): active until the viewer finishes or closes it, after which
 * it comes back only when the viewer asks for it again from Extra in Settings on the rail.
 */
export type TourProgress = 'active' | 'finished'

/** What the viewer chooses to see first on the tour's Pick Sports slide. */
export type TourChoice = 'topEvents' | 'everything' | 'myLeagues'

/** Saved progress from the earlier multi-step tour that should still resume the tour. */
const legacyActiveSteps = new Set(['welcome', 'controls', 'scoreCard', 'eventPanel', 'panelTabs', 'panelWatch'])

/** Whether a saved value is a current TourProgress. */
export function isTourProgress(value: unknown): value is TourProgress {
  return value === 'active' || value === 'finished'
}

/**
 * Interprets saved tour progress across reloads and upgrades from the earlier multi-step tour:
 * finished (or the earlier tour's final All set step) stays finished; active (or an earlier
 * in-progress step) opens the tour. Anything unreadable counts as finished.
 */
export function progressFromSaved(value: unknown): TourProgress {
  if (value === 'active') return 'active'
  if (typeof value === 'string' && legacyActiveSteps.has(value)) return 'active'
  return 'finished'
}

/**
 * The viewer settings after a choice on Pick Sports, as Leagues on the rail would set them:
 * Top Events turns "Top Events" on; Everything turns it off with every league on; My Leagues
 * turns it off with every league off, for its picker (the rail's own LeaguePicker) to switch on
 * (see settingsForPicks). Settings' Display section is left as it was.
 */
export function settingsForChoice(settings: ViewerSettings, choice: TourChoice, leagues: readonly League[]): ViewerSettings {
  if (choice === 'topEvents') return { ...settings, topEventsOnly: true }
  return { ...withAllLeagues(settings, leagues, choice === 'everything'), topEventsOnly: false }
}

/** Whether My Leagues' submit button can be pressed: only once a league is on, so the globe isn't left empty. */
export function canShowPicks(settings: ViewerSettings, leagues: readonly League[]): boolean {
  return leagues.some((league) => isLeagueOn(settings, league.name))
}

/**
 * What My Leagues' picker holds until applied: the leagues switched on, by name, and the
 * conferences chosen in each league, as ViewerSettings.chosenConferences holds them. It starts
 * with none (noPicks), every league off and showing all its conferences.
 */
export interface TourPicks {
  leagues: readonly string[]
  conferences: ViewerSettings['chosenConferences']
}

export const noPicks: TourPicks = { leagues: [], conferences: {} }

/**
 * The viewer settings My Leagues' picker shows and applies: My Leagues (settingsForChoice),
 * with only the picked leagues on and the picked conferences chosen, in place of any chosen before,
 * so they're saved just as conferences chosen in Leagues on the rail are.
 */
export function settingsForPicks(settings: ViewerSettings, picks: TourPicks, leagues: readonly League[]): ViewerSettings {
  const picked = picks.leagues.reduce(
    (current, league) => withLeague(current, league, true),
    settingsForChoice(settings, 'myLeagues', leagues),
  )
  return { ...picked, chosenConferences: picks.conferences }
}

/** The picks a change in My Leagues' picker leaves, read back from the settings it changed. */
export function picksFrom(settings: ViewerSettings, leagues: readonly League[]): TourPicks {
  return {
    leagues: leagues.filter((league) => isLeagueOn(settings, league.name)).map((league) => league.name),
    conferences: settings.chosenConferences,
  }
}

/**
 * Whether the viewer uses touch: true when the screen's main pointer is coarse (a finger),
 * as on a phone or tablet, whatever its size. A laptop with a touchscreen and a trackpad counts as a mouse.
 */
export const touchPointer = '(pointer: coarse)'
