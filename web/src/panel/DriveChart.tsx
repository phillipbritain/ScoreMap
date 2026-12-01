import type { GameSides, GameTeam } from '../games/game'
import { TeamLogoImage } from '../games/TeamLogoImage'
import type { GameDrive, GameDriveChart } from './gameDetails'
import './driveChart.css'

const yardLines = Array.from({ length: 11 }, (_, i) => i * 10)
const hashMarks = yardLines.slice(1).map((yard) => yard - 5)

// The far sideline is shorter and shifted right. Depth runs from the far sideline to the near one.
const x = (yard: number, depth = 0.5) => 70 + yard * 3.8 + (depth - 0.5) * ((yard - 50) * 0.65 - 16)
const y = (depth: number) => 34 + depth * 76
const point = (yard: number, depth: number) => `${x(yard, depth)},${y(depth)}`
const strip = (start: number, end: number) => [point(start, 0), point(end, 0), point(end, 1), point(start, 1)].join(' ')
const centerY = y(0.5)

function driveTotals({ plays, yards, duration }: GameDrive) {
  return [plays === null ? null : `${plays} ${plays === 1 ? 'play' : 'plays'}`,
    yards === null ? null : `${yards} ${yards === 1 ? 'yard' : 'yards'}`, duration].filter(Boolean).join(', ')
}

export function DriveChart({ contest, chart }: { contest: GameSides; chart: GameDriveChart }) {
  const { away, home } = contest
  const offense = chart.drive.team === away.abbreviation ? away : home
  const labels: [number, string][] = [[-5, away.abbreviation], [20, '20'], [50, '50'], [80, '20'], [105, home.abbreviation]]
  const result = chart.drive.outcome

  return (
    <section className="drive-chart" aria-label="Drive chart">
      <header className="drive-chart__header">
        <div className="drive-chart__offense">
          <TeamLogoImage team={offense} className="game-details-logo" markClassName="game-details-logo--mark" />
          <div>
            <strong>{result ? 'Last drive' : 'Current drive'}</strong>
            <span className="drive-chart__totals">{offense.abbreviation} · {driveTotals(chart.drive) || '—'}</span>
          </div>
        </div>
        <dl className="drive-chart__situation">
          <div><dt>{result ? 'Result' : 'Down'}</dt><dd>{result ?? chart.down ?? '—'}</dd></div>
          <div><dt>Ball on</dt><dd>{chart.ballOn}</dd></div>
        </dl>
      </header>
      <svg className="drive-chart__field" viewBox="0 24 520 108" aria-hidden="true">
        <polygon className="drive-chart__turf" points={strip(-10, 110)} />
        {yardLines.slice(0, -1).map((yard, i) => i % 2 === 0 && (
          <polygon key={yard} className="drive-chart__stripe" points={strip(yard, yard + 10)} />
        ))}
        <EndZone team={away} side="away" color={chart.awayColor} />
        <EndZone team={home} side="home" color={chart.homeColor} />
        <g className="drive-chart__marks">
          <polygon points={strip(-10, 110)} fill="none" />
          {yardLines.map((yard) => <path key={yard} d={`M${point(yard, 0)} L${point(yard, 1)}`} />)}
          {hashMarks.map((yard) => (
            <path key={yard} d={`M${point(yard, 0.28)} L${point(yard, 0.36)} M${point(yard, 0.64)} L${point(yard, 0.72)}`} />
          ))}
        </g>
        <DriveTrail key={chart.id} chart={chart} />
        <g className="drive-chart__yard-labels">
          {labels.map(([yard, label]) => (
            <text key={yard} x={x(yard, 1)} y={125} textAnchor="middle">{label}</text>
          ))}
        </g>
      </svg>
    </section>
  )
}

function EndZone({ team, side, color }: { team: GameTeam; side: 'away' | 'home'; color: string | null }) {
  const away = side === 'away'
  const yard = away ? -5 : 105
  const name = team.fullName
  return (
    <g>
      <polygon className={`drive-chart__end-zone drive-chart__end-zone--${side}`}
        points={away ? strip(-10, 0) : strip(100, 110)} style={{ fill: color ?? undefined }} />
      <text className="drive-chart__team-name" transform={`translate(${x(yard)}, ${centerY + 1}) rotate(${away ? -67 : 75})`}
        textAnchor="middle" dominantBaseline="central" textLength={name.length > 11 ? 68 : undefined}
        lengthAdjust="spacingAndGlyphs">{name}</text>
      <path className="drive-chart__goalpost" transform={`translate(${x(away ? -10 : 110, 0.46)}, ${y(0.46)})`}
        d="M0 0v-18m-8-10v10h16v-10" />
    </g>
  )
}

function DriveTrail({ chart }: { chart: GameDriveChart }) {
  const start = x(chart.startYard)
  const ball = x(chart.ballYard)
  const play = chart.lastPlay
  const arc = play ? playArc(x(play.startYard), x(play.endYard)) : null
  return (
    <g>
      <circle className="drive-chart__trail" cx={start} cy={centerY} r={2.5} />
      <rect className="drive-chart__trail drive-chart__motion" y={centerY - 1.6} width={1} height={3.2}
        style={{ transform: `translateX(${start}px) scaleX(${ball - start})` }} />
      {arc && <path key={arc} className="drive-chart__arc" d={arc} />}
      <g className="drive-chart__ball drive-chart__motion" style={{ transform: `translateX(${ball}px)` }}>
        <ellipse cy={centerY} rx={6} ry={4} />
        <path className="drive-chart__laces" d={`M-2,${centerY}h4`} />
      </g>
    </g>
  )
}

function playArc(start: number, end: number) {
  // A play that gains no yards still traces an arc back to the ball.
  return start === end
    ? `M${start},${centerY} C${start - 10},${centerY - 20} ${start + 10},${centerY - 20} ${end},${centerY}`
    : `M${start},${centerY} Q${(start + end) / 2},${centerY - 29} ${end},${centerY}`
}
