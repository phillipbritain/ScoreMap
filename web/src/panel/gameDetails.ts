/** A kind of tab in the event panel's details (see GLOSSARY.md, "Event details"). */
export type DetailTabKind =
  | 'Gamecast' | 'Summary' | 'BoxScore' | 'Drives' | 'PeriodPlays' | 'HalfInnings'
  | 'TeamStats' | 'Commentary' | 'Lineups' | 'Table'
  | 'Score' | 'Scoring' | 'Stats' | 'Watch'

/** One tab of an event's details, decided on the server: its kind (which renderer draws it) and its label on the tab bar. */
export interface GameDetailTab {
  kind: DetailTabKind
  label: string
}

export const watchTab: GameDetailTab = { kind: 'Watch', label: 'Watch' }

/** The selected game's details, separate from the small live scoreboard messages. */
export interface GameDetails {
  /** The tabs the event panel shows, in order, decided on the server. */
  tabs: GameDetailTab[]
  /** How many periods make up regulation for the line score; null where the event has no line score. */
  regulation: number | null
  periodScores: { label: string; home: string | null; away: string | null }[]
  homeTotal: string | null
  awayTotal: string | null
  scoring: GameScoringPlay[]
  drives: GameDrive[]
  stats: GameStatTeam[]
  videos: GameVideo[]
  broadcasts: string[]
  // The tabs for football, basketball, hockey, baseball, soccer and rugby (see EventTabs).
  /** Game Leaders: a stat category a row, each side's leader in it. */
  leaders: GameLeaderCategory[]
  /** Hockey's goalies in net, a side each. */
  goalies: GameGoalie[]
  /** A Live baseball event's batter and pitcher, assembled on the server. */
  atBat: GameAtBatLine[]
  /** Team Stats: a stat a row, each side's value (rugby's in groups). */
  teamStats: GameTeamStat[]
  /** Play-by-Play for basketball, hockey and baseball: a group a period (a half-inning in baseball), first to last. */
  playGroups: GamePlayGroup[]
  /** Soccer's commentary, first to last. */
  commentary: GameCommentary[]
  /** Rugby's lineups. */
  lineups: GameLineup[]
  /** Each side's chance of winning, in percent, before the game starts; none where the feed gives none. */
  predictor: { away: number; home: number } | null
  /** Rugby's table. */
  standings: GameStandings[]
}

/** Details with nothing in them, as a base to build on. */
export const emptyGameDetails: GameDetails = {
  tabs: [], regulation: null,
  periodScores: [], homeTotal: null, awayTotal: null, scoring: [], drives: [], stats: [], videos: [], broadcasts: [],
  leaders: [], goalies: [], atBat: [], teamStats: [], playGroups: [], commentary: [], lineups: [], predictor: null, standings: [],
}

/** A stat category ("Passing Yards") and each side's leader in it, none where a side has none. */
export interface GameLeaderCategory {
  name: string
  away: GameLeader | null
  home: GameLeader | null
}

/** A leader's short name, position, headshot, main stat ("253" "YDS") and the rest of their line ("23/40, 1 TD"). */
export interface GameLeader {
  name: string
  position: string | null
  headshot: string | null
  value: string
  label: string | null
  summary: string | null
}

/** A team stat: its group (rugby's), its name, each side's value, and whether it's part of the stat above it. */
export interface GameTeamStat {
  group: string | null
  label: string
  away: string | null
  home: string | null
  indent: boolean
}

/** A period of plays ("1st", "Top 3rd"): the side batting in a half-inning, a note ("X pitching for LAD"), and its plays. */
export interface GamePlayGroup {
  label: string
  team: string | null
  note: string | null
  plays: GamePeriodPlay[]
}

/** A play: its clock (none in baseball), what happened, its side, the score after it, whether it scored, and its kind ("Shot", "Penalty"). */
export interface GamePeriodPlay {
  when: string | null
  text: string
  team: string | null
  awayScore: number | null
  homeScore: number | null
  scoring: boolean
  kind: string | null
}

/** A line of commentary: its minute, what it says, and its kind where it's a key event ("Goal", "Card", "Substitution"). */
export interface GameCommentary {
  when: string | null
  text: string
  kind: string | null
}

export interface GameLineup {
  team: string
  players: { jersey: string | null; name: string; position: string | null; starter: boolean }[]
}

export interface GameStandings {
  title: string
  columns: string[]
  rows: { team: string; values: string[] }[]
}

export interface GameScoringPlay {
  team: string
  text: string
  when: string | null
  homeScore: number | null
  awayScore: number | null
  /** Hockey's goal scorer and those who assisted, where the feed names them. */
  scorer?: GameScorer | null
}

/** Who scored a hockey goal, their headshot and goals this season with this one, and who assisted. */
export interface GameScorer {
  name: string
  headshot: string | null
  seasonGoals: number | null
  assists: { name: string; seasonAssists: number | null }[]
}

/**
 * A hockey side's goalie in net, else the last to play for it: their team (its abbreviation), name, headshot,
 * saves, shots against and save percentage (".912"), as the feed writes them.
 */
export interface GameGoalie {
  team: string
  name: string
  headshot: string | null
  saves: string | null
  shotsAgainst: string | null
  savePercentage: string | null
}

/** One figure on an at-bat player's line, as a stadium's board labels it ("AVG", ".285"). */
export interface GameAtBatStat {
  label: string
  value: string
}

/** A Live baseball event's batter ("At bat") or pitcher ("Pitching") with their figures for Gamecast. */
export interface GameAtBatLine {
  role: string
  name: string
  team: string | null
  position: string | null
  headshot: string | null
  stats: GameAtBatStat[]
}

export interface GameDrive {
  team: string
  outcome: string | null
  scored: boolean
  plays: number | null
  yards: number | null
  duration: string | null
  start: string | null
  end: string | null
  /** Where the drive started, in yards from the driving team's own goal line (0-100). */
  startYard?: number | null
  /** Where the drive currently stands or ended, in yards from the driving team's own goal line (0-100). */
  endYard?: number | null
  /** The line to gain on an active drive, in yards from the driving team's own goal line. */
  lineToGain?: number | null
  /** Its plays, first to last. */
  playByPlay: GameDrivePlay[]
}

/** One play of a drive: what happened, when ("Q1 12:58"), the down and distance before it (none for a kickoff), the yards it gained, and whether it scored or turned the ball over. */
export interface GameDrivePlay {
  text: string
  when: string | null
  down: string | null
  yards: number | null
  scored: boolean
  turnover: boolean
}

export interface GameStatTeam {
  team: string
  sections: GameStatSection[]
}

/** A table of a team's players' stats ("Passing", "Starters"), with the team's totals where the feed gives them. */
export interface GameStatSection {
  name: string
  columns: string[]
  players: GameStatPlayer[]
  totals?: string[] | null
}

/** A player's line, their position, and why they didn't play ("DNP-COACH'S DECISION"). */
export interface GameStatPlayer {
  name: string
  values: string[]
  position?: string | null
  note?: string | null
}

export interface GameVideo {
  title: string
  url: string
  duration: number | null
  thumbnailUrl?: string | null
  publishedAt?: string | null
  playback?: VideoPlayback | null
}

export interface VideoPlayback {
  kind: 'mp4' | 'hls'
  url: string
}
