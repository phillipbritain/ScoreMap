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
  sections: {
    name: string
    columns: string[]
    players: { name: string; values: string[] }[]
  }[]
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
