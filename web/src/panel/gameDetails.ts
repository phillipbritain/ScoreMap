/** The selected game's details, separate from the small live scoreboard messages. */
export interface GameDetails {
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
  /** Hockey's Stars of the Game: the three skaters with the most points, goals counting double. */
  stars: GameStar[]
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
  periodScores: [], homeTotal: null, awayTotal: null, scoring: [], drives: [], stats: [], videos: [], broadcasts: [],
  leaders: [], stars: [], teamStats: [], playGroups: [], commentary: [], lineups: [], predictor: null, standings: [],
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

/** A star of a hockey game: their team (its abbreviation), name, position, headshot, goals and assists. */
export interface GameStar {
  team: string
  name: string
  position: string | null
  headshot: string | null
  goals: number
  assists: number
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
