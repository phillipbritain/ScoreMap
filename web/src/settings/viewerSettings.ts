/** What a viewer has chosen to see. Saved in the browser by the settings store. */
export interface ViewerSettings {
  /**
   * Leagues the viewer switched off, by name. Stored as the ones switched off (not on) so a
   * league added to the server's configuration later shows up switched on.
   */
  hiddenLeagues: readonly string[]
  /**
   * "Top Events" in Leagues: shows only the games ESPN lists in its Top Events, in every league,
   * whichever leagues are switched off. Off, the league switches decide ("My Leagues").
   */
  topEventsOnly: boolean
  /**
   * Whether only Live games show: "Show upcoming and recently finished events" in Settings' Display
   * section switched off (it's on unless the viewer switches it off, so this is false). No Upcoming game
   * shows then, neither those starting within 30 minutes nor those filling a globe with few games on
   * (ADR-0029), and no Final game either.
   */
  onlyLiveEvents: boolean
  /** What the globe is drawn as (see MapType): the plain map unless the viewer switched to satellite. */
  mapType: MapType
  /**
   * The conferences the viewer narrowed a league's games to, by league name: the league shows only its games
   * with a team in one of them. A league not listed shows all its games, as does every league on Top Events.
   */
  chosenConferences: Readonly<Record<string, readonly string[]>>
  /** How many score cards the globe shows at once where it's busy (see CardCount): Default unless the viewer picked another in Settings' Display section. */
  cardCount: CardCount
  /** What to prioritize when laying out score cards as the globe moves. */
  cardPositionPriority: CardPositionPriority
  /** Whether hot games show their indicator (a holographic rainbow sheen), on their score cards, small pins and clusters: on unless the viewer switched them off in Settings' Display section. */
  hotEventIndicator: boolean
  /** How much a score card shows (see ScoreCardDetail): Compact unless the viewer picked Detailed in Settings' Display section. */
  scoreCardDetail: ScoreCardDetail
  /** Split view or globe view (see View): globe view on a first visit, then the one the viewer last used. */
  view: View
}

/**
 * The two ways the screen is laid out: split view, the globe beside or above the events list, and globe
 * view, the globe alone across the whole screen. The view button, Show List view or Show Globe view, switches between them.
 */
export const views = ['split', 'globe'] as const

export type View = (typeof views)[number]

export function isView(value: unknown): value is View {
  return views.includes(value as View)
}

/**
 * How many score cards the globe shows at once where it's busy, the rest counted in card clusters (see
 * mostCards): Fewer for the fewest, and the fewest trails, More for the most.
 */
export const cardCounts = ['fewer', 'default', 'more'] as const

export type CardCount = (typeof cardCounts)[number]

export function isCardCount(value: unknown): value is CardCount {
  return cardCounts.includes(value as CardCount)
}

/** Each card count's name, as Settings' Display section lists it. */
export const cardCountNames: Record<CardCount, string> = { fewer: 'Fewer', default: 'Default', more: 'More' }

/**
 * How much a score card shows: Compact, its sides, scores and clock line, or Detailed, which adds a Live
 * football or baseball game's Situation under its clock line (see ScoreCard.situation).
 */
export const scoreCardDetails = ['compact', 'detailed'] as const

export type ScoreCardDetail = (typeof scoreCardDetails)[number]

export function isScoreCardDetail(value: unknown): value is ScoreCardDetail {
  return scoreCardDetails.includes(value as ScoreCardDetail)
}

/** Each score card detail's name, as Settings' Display section lists it. */
export const scoreCardDetailNames: Record<ScoreCardDetail, string> = { compact: 'Compact', detailed: 'Detailed' }

export type CardPositionPriority = 'venue' | 'fewer-adjustments'

export function isCardPositionPriority(value: unknown): value is CardPositionPriority {
  return value === 'venue' || value === 'fewer-adjustments'
}

/**
 * The globe's map types: the plain map of borders and place names in the theme's colors, or
 * satellite imagery under the same borders and names (ADR-0022).
 */
export const mapTypes = ['plain', 'satellite'] as const

export type MapType = (typeof mapTypes)[number]

export function isMapType(value: unknown): value is MapType {
  return mapTypes.includes(value as MapType)
}

/** Every league on with all its conferences, Top Events off, upcoming and recently finished events shown, the plain map, Default card count, the hot games indicator on and globe view. */
export const firstVisitSettings: ViewerSettings = {
  hiddenLeagues: [],
  topEventsOnly: false,
  onlyLiveEvents: false,
  mapType: 'plain',
  chosenConferences: {},
  cardCount: 'default',
  cardPositionPriority: 'venue',
  hotEventIndicator: true,
  scoreCardDetail: 'compact',
  view: 'globe',
}

/** Each map type's name, as Settings' Display section lists it. */
export const mapTypeNames: Record<MapType, string> = { plain: 'Plain', satellite: 'Satellite' }

/** The settings with the globe drawn as this map type, picked in Settings' Display section. */
export function withMapType(settings: ViewerSettings, mapType: MapType): ViewerSettings {
  return { ...settings, mapType }
}

export function isLeagueOn(settings: ViewerSettings, league: string): boolean {
  return !settings.hiddenLeagues.includes(league)
}

/** The settings with one league's switch set. */
export function withLeague(settings: ViewerSettings, league: string, on: boolean): ViewerSettings {
  return withLeagues(settings, [league], on)
}

/** The whole-sport switch: on when all its leagues are on, off when none are, otherwise mixed. */
export function sportSwitch(settings: ViewerSettings, group: SportGroup): 'on' | 'off' | 'mixed' {
  const on = group.leagues.filter((league) => isLeagueOn(settings, league.name)).length
  if (on === group.leagues.length) return 'on'
  return on === 0 ? 'off' : 'mixed'
}

/** The settings with every league in a sport switched on or off. */
export function withSport(settings: ViewerSettings, group: SportGroup, on: boolean): ViewerSettings {
  return withLeagues(
    settings,
    group.leagues.map((league) => league.name),
    on,
  )
}

/** The settings with every league switched on or off at once. */
export function withAllLeagues(settings: ViewerSettings, leagues: readonly League[], on: boolean): ViewerSettings {
  return withLeagues(
    settings,
    leagues.map((league) => league.name),
    on,
  )
}

/** The conferences chosen in a league; empty when it shows all of them. */
export function chosenConferences(settings: ViewerSettings, league: string): readonly string[] {
  return settings.chosenConferences[league] ?? []
}

/** The settings with one conference in a league chosen, or unchosen. With none left chosen, the league shows all of them. */
export function withConference(settings: ViewerSettings, league: string, conference: string, chosen: boolean): ViewerSettings {
  const others = chosenConferences(settings, league).filter((other) => other !== conference)
  return withChosenConferences(settings, league, chosen ? [...others, conference] : others)
}

/** "All conferences": the settings with a league showing all of its conferences again. */
export function withAllConferences(settings: ViewerSettings, league: string): ViewerSettings {
  return withChosenConferences(settings, league, [])
}

function withChosenConferences(settings: ViewerSettings, league: string, conferences: readonly string[]): ViewerSettings {
  const { [league]: _cleared, ...others } = settings.chosenConferences
  return { ...settings, chosenConferences: conferences.length === 0 ? others : { ...others, [league]: conferences } }
}

/**
 * Whether the viewer's league choices keep games of these leagues off the globe, so the Settings button
 * on the rail marks it: a league switched off, or a league that's on narrowed to some conferences, while
 * Top Events is off (on, it has its own lit button, and the league choices don't apply). A league no
 * longer in the list doesn't count. Showing only Live events doesn't either: it's in Settings' Display section,
 * not Leagues, where the viewer would look for it.
 */
export function leaguesFilterGames(settings: ViewerSettings, leagues: readonly League[]): boolean {
  if (settings.topEventsOnly) return false
  return leagues.some((league) => !isLeagueOn(settings, league.name) || chosenConferences(settings, league.name).length > 0)
}

function withLeagues(settings: ViewerSettings, leagues: readonly string[], on: boolean): ViewerSettings {
  const others = settings.hiddenLeagues.filter((hidden) => !leagues.includes(hidden))
  return { ...settings, hiddenLeagues: on ? others : [...others, ...leagues] }
}

/** A league as the server configures it (GET /api/leagues). */
export interface League {
  name: string
  sport: string
  /** The conferences its games can be narrowed to (college leagues), by name in order; empty for a league without them. */
  conferences: readonly string[]
}

export interface SportGroup {
  sport: string
  leagues: League[]
}

/** Groups leagues under their sport for the rail's Leagues, keeping the configured order. */
export function leaguesBySport(leagues: readonly League[]): SportGroup[] {
  const groups = new Map<string, League[]>()
  for (const league of leagues) {
    const group = groups.get(league.sport)
    if (group) group.push(league)
    else groups.set(league.sport, [league])
  }
  return [...groups].map(([sport, leagues]) => ({ sport, leagues }))
}
