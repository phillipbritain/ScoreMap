import type { Game, GameTeam } from '../games/game'
import { TeamLogoImage } from '../games/TeamLogoImage'
import type { GameDetails } from './gameDetails'
import { currentDrive, downAfter, situationParts, toGo, yardsFromOwnGoal } from './situationParts'
import './currentDrive.css'

const pct = (yards: number) => `${Math.min(100, Math.max(0, yards))}%`

/**
 * A Live football game's drive under way, on Gamecast after the board, as ESPN's Current Drive card has it:
 * the team, its plays, yards and time, the field with the drive's arrow, the ball and the line to gain, and
 * the last play. None between drives.
 */
export function CurrentDrive({ game, details }: { game: Game; details: GameDetails | null }) {
  const drive = currentDrive(game, details)
  if (!drive || game.contest.kind !== 'sides') return null
  const { away, home } = game.contest
  const team: GameTeam = drive.team === home.abbreviation ? home : away
  const other: GameTeam = team === home ? away : home
  const situation = situationParts(game)
  const last = drive.playByPlay.at(-1)
  const start = yardsFromOwnGoal(drive.start, team.abbreviation)
  const ball = yardsFromOwnGoal(drive.end, team.abbreviation)
  // The game's down and spot when they're the drive's; else the drive's own, read from its last play.
  const matches = situation?.kind === 'football' && situation.team?.abbreviation === team.abbreviation && situation.spot === drive.end
  const down = matches ? situation.down : downAfter(last?.down ?? null, last?.yards ?? null, ball)
  const go = down ? toGo(down) : null
  const line = ball !== null && go !== null ? ball + go : null
  const summary = [
    drive.plays !== null && `${drive.plays} play${drive.plays === 1 ? '' : 's'}`,
    drive.yards !== null && `${drive.yards} yard${drive.yards === 1 ? '' : 's'}`,
    drive.duration,
  ].filter(Boolean).join(', ')
  return (
    <section className="drive-card" aria-label="Current drive">
      <header className="drive-head">
        <TeamLogoImage team={team} className="drive-logo" markClassName="drive-logo drive-logo--mark" />
        <span className="drive-title">
          <span className="drive-title-text">Current drive</span>
          {summary && <span className="drive-summary">{summary}</span>}
        </span>
      </header>
      <div className="drive-field" role="img"
        aria-label={`${team.abbreviation} driving${ball !== null ? `, ${100 - ball} yards from the end zone` : ''}`}>
        <span className="drive-endzone drive-endzone--own">{team.abbreviation}</span>
        <span className="drive-turf">
          <span className="drive-redzone" />
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className="drive-yardline" style={{ left: `${(i + 1) * 10}%` }} data-mid={i === 4 || undefined} />
          ))}
          {line !== null && line < 100 && <span className="drive-to-gain" style={{ left: pct(line) }} />}
          {start !== null && ball !== null && ball > start && (
            <span className="drive-arrow" style={{ left: pct(start), width: `calc(${pct(ball - start)} - 6px)` }} />
          )}
          {ball !== null && (
            <span className="drive-ball" style={{ left: pct(ball) }}>
              <TeamLogoImage team={team} className="drive-ball-logo" markClassName="drive-ball-logo drive-logo--mark" />
            </span>
          )}
        </span>
        <span className="drive-endzone drive-endzone--theirs">{other.abbreviation}</span>
      </div>
      <div className="drive-marks" aria-hidden="true">
        <span>{team.abbreviation}</span>
        {[10, 20, 30, 40, 50, 40, 30, 20, 10].map((n, i) => <span key={i}>{n}</span>)}
        <span />
        <span>{other.abbreviation}</span>
      </div>
      {last && (
        <div className="drive-last">
          <div className="drive-last-head">
            <span className="drive-last-label">Last play</span>
            <span className="drive-last-when">{[last.when, last.down].filter(Boolean).join(' · ')}</span>
          </div>
          <p className="drive-last-text">{last.text}</p>
        </div>
      )}
    </section>
  )
}
