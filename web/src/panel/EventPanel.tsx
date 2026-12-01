import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'
import { boutLine, shownBout } from '../games/bouts'
import { entrantImage, positionText, type Game, type GameBout, type GameBoutSide, type GameEntrant, type GameField, type GameTeam } from '../games/game'
import { EscapeLayerParentContext, useEscapeLayer } from '../keyboard/useEscapeLayer'
import { mapsSearchUrl, venuePlace } from './venuePlace'
import { sidesTopFirst } from '../games/sides'
import { TeamLogoImage } from '../games/TeamLogoImage'
import { spotlightElapsed, type Scorer } from '../games/scorers'
import { useSwipeToClose } from './useSwipeToClose'
import { boutChip, chipSizers } from './panelLines'
import { GameDetailsPanel } from './GameDetailsPanel'
import { useGameDetails, type PastDay } from './useGameDetails'
import { panelClock } from './panelClock'
import { ShareEventButton } from './ShareEventButton'
import { RailIcon } from '../rail/railIcons'

/** How long a closed panel takes to go, in milliseconds: its way out is the CSS's (`.event-panel--leaving`). */
export const panelLeaveDuration = 160

interface EventPanelProps {
  game: Game
  linkedOutsideBoard?: boolean
  initialTab?: string
  onTabChange?: (tab: string) => void
  /** The side that last scored, lit up for a moment (see justHappened.ts); none since the last snapshot. */
  scorer?: Scorer
  /** The game's color (see gameColor), for the panel's top edge, glow and progress line. */
  color: string
  /** The color of text on the panel's accent color, readable on it. */
  textOnColor: string
  /** Whether to show the venue's photo (the viewer's "Venue photos" switch); off, the faint glow shows in its place. */
  venuePhotos: boolean
  /** Whether the last panel's details were left open, so this one opens them the same way (saved, see settingsStore). */
  detailsOpen: boolean
  /** The viewer opened the details (a tab) or minimized them. */
  onDetailsOpenChange: (open: boolean) => void
  /** Whether the game is a demo's, whose details come from the demo board. */
  demo?: boolean
  /** The day of Past events the game is one of, whose details are looked up among that day's rather than the board's. */
  pastDay?: PastDay
  /** Whether its tabs can't be used yet: the welcome tour, until its Event details step. */
  tabsLocked?: boolean
  /** Whether the welcome tour owns this panel as part of the same Escape layer. */
  inTour?: boolean
  /** The control that opened this panel, for returning focus on Escape. */
  opener?: () => HTMLElement | null
  onZoomToVenue?: () => void
  onClose: (options?: { restoreFocus?: boolean }) => void
  /**
   * Whether the panel is on its way out, closed (see .event-panel--leaving): it can't be used meanwhile.
   * It plays the default way out unless whatever closed it set the panel's data-leave to play its own.
   */
  leaving?: boolean
  /** The panel's element, so the globe can keep the selected pin clear of it. */
  ref?: Ref<HTMLElement>
}

/**
 * The selected game's score and venue above a collapsible details pane. Venue photos stay
 * anchored to the header; the details and any sport-specific band scroll on short screens.
 */
export function EventPanel({ game, scorer, color, textOnColor, venuePhotos, detailsOpen, onDetailsOpenChange, demo = false, pastDay, tabsLocked = false, inTour = false, opener, onZoomToVenue, onClose, leaving = false, ref, initialTab, onTabChange, linkedOutsideBoard = false }: EventPanelProps) {
  const watchButton = useRef<() => void>(null)
  const panelElement = useRef<HTMLElement | null>(null)
  const [fallbackOpener] = useState<HTMLElement | null>(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null))
  const setPanelRef = useCallback((node: HTMLElement | null) => {
    panelElement.current = node
    if (typeof ref === 'function') ref(node)
    else if (ref) ref.current = node
  }, [ref])
  const layerId = useEscapeLayer({
    open: !leaving && !inTour,
    close: () => onClose({ restoreFocus: false }),
    opener: () => (opener ? opener() : fallbackOpener),
    container: () => panelElement.current,
  })
  // Its details open as the last panel's were left.
  const [shown, setShown] = useState({ gameId: game.id, details: detailsOpen })
  const [watchGame, setWatchGame] = useState<string | null>(null)
  const onVideosVisibility = useCallback((visible: boolean) => setWatchGame(visible ? game.id : null), [game.id])
  if (shown.gameId !== game.id) setShown({ gameId: game.id, details: detailsOpen })
  const showingDetails = !leaving && shown.gameId === game.id && shown.details
  const { data: details, failed } = useGameDetails(game, showingDetails, demo, watchGame === game.id, pastDay, linkedOutsideBoard)
  const { venue } = game
  const place = venuePlace(venue)
  // A tennis match's venue is its tournament, which its note already names, so it shows the court and city on one line.
  const tennis = game.sport === 'Tennis'
  const venueName = (tennis ? [venue.court, place].filter(Boolean).join(' · ') : venue.name) || 'Unknown venue'
  // The place under the venue's name; in tennis, already on the venue's line.
  const placeLine = tennis ? '' : place
  const { contest } = game
  // A photo that fails to load is left out rather than shown broken. Its credit isn't shown (ADR-0025).
  const [brokenPhotoUrl, setBrokenPhotoUrl] = useState<string | null>(null)
  const photo = venuePhotos && venue.photo && venue.photo.url !== brokenPhotoUrl ? venue.photo : null
  // Lit in the game's color, as its score card is.
  const colorStyle = { '--game-color': color, '--text-on-game-color': textOnColor } as CSSProperties
  // On a phone, swiped down to close (see useSwipeToClose).
  const swipe = useSwipeToClose(game.id, onClose)

  return (
    <aside
      ref={setPanelRef}
      className={leaving ? 'event-panel event-panel--leaving' : 'event-panel'}
      style={colorStyle}
      aria-label="Event panel"
      aria-hidden={leaving || undefined}
      inert={leaving}
      {...swipe}>
      <EscapeLayerParentContext.Provider value={inTour ? undefined : layerId}>
      {/* Everything in the panel, clipped to its corners, the close button in its top right corner. */}
      <div className="event-panel__body">
        <div className="event-panel__main">
          <div className="event-panel__score">
            <div className="event-panel__score-heading">
              <div className="event-panel__league" data-tooltip={game.league} data-tooltip-when-clipped>
                {game.league}
              </div>
              {!inTour && (
                <div className="event-panel__actions">
                  <button type="button" className="event-panel__action" aria-label="Where to watch" data-tooltip="Where to watch"
                    onClick={() => watchButton.current?.()}>
                    <RailIcon className="event-panel__action-icon"><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8m-4-4v4" /></RailIcon>
                  </button>
                  <ShareEventButton key={game.id} game={game} demo={demo} />
                </div>
              )}
            </div>
            {contest.kind === 'sides' && sidesTopFirst(game.sport, contest).map((team, i, teams) => (
                <TeamRow key={i} team={team} scores={teams.map(teamScore)} scoredAt={scorer && contest[scorer.side] === team ? scorer.at : null} />
              ))}
            {contest.kind === 'field' && <FieldRows field={contest} name={game.note} />}
            {contest.kind === 'bouts' && <BoutRows bout={shownBout(contest)} />}
          </div>

          {/* The clock and venue over the venue's photo, or a faint glow when there's no photo or the viewer switched photos off. */}
          <div className="event-panel__details">
            {photo && (
              <img className="event-panel__photo" src={photo.url} alt={venue.name ?? 'The venue'} onError={() => setBrokenPhotoUrl(photo.url)} />
            )}
            <Clock game={game} />
            <div className="event-panel__venue">
              <div className="event-panel__value" data-tooltip={venueName} data-tooltip-when-clipped>
                {venue.name ? <MapsLink query={[venue.name, place].filter(Boolean).join(', ')}>{venueName}</MapsLink> : venueName}
              </div>
              {/* Its line held when there's none, so the panel keeps its height. */}
              <div className="event-panel__muted event-panel__place" data-tooltip={placeLine || undefined} data-tooltip-when-clipped>
                {placeLine && <MapsLink query={placeLine}>{placeLine}</MapsLink>}
              </div>
              {onZoomToVenue && venue.latitude !== null && venue.longitude !== null && (
                <button type="button" className="event-panel__venue-zoom-prototype" onClick={onZoomToVenue}>
                  Zoom to venue
                </button>
              )}
            </div>
          </div>
        </div>

        <GameBand game={game} />
        <GameDetailsPanel key={game.id} game={game} details={details} failed={failed} open={detailsOpen} locked={tabsLocked}
          initialTab={initialTab} onTabChange={onTabChange} watchButton={watchButton}
          onVideosVisibility={onVideosVisibility}
          onToggle={(details) => {
            setShown((current) => ({ ...current, details }))
            onDetailsOpenChange(details)
          }} />

        <button type="button" className="event-panel__close" onClick={(event) => onClose({ restoreFocus: event.detail === 0 })} aria-label="Close event panel">
          ×
        </button>
      </div>
      </EscapeLayerParentContext.Provider>
    </aside>
  )
}

/** The game clock over the venue's photo (see panelClock): its label, lit by a dot while it runs, over its time. */
function Clock({ game }: { game: Game }) {
  const { label, main, live } = panelClock(game)
  return (
    <div className="event-panel__clock" data-status={game.status}>
      {label && (
        <span className="event-panel__clock-label">
          {live && <span className="event-panel__clock-dot" aria-hidden="true" />}
          {label}
        </span>
      )}
      <span className="event-panel__clock-time">{main}</span>
    </div>
  )
}

/** A link to a place (the venue, or its city) in Google Maps, in a new tab. */
function MapsLink({ query, children }: { query: string; children: ReactNode }) {
  return (
    <a className="event-panel__maps-link" href={mapsSearchUrl(query)} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  )
}

/**
 * A team: its logo, its poll ranking if it has one, its name, its record and its score. Lit up for a
 * moment when it scores (scoredAt, the clock's time), as its score card's row is.
 */
function TeamRow({ team, scores, scoredAt }: { team: GameTeam; scores: string[]; scoredAt: number | null }) {
  const name = team.rank !== null ? `#${team.rank} ${team.fullName}` : team.fullName
  const row = useRef<HTMLDivElement>(null)
  // Set on the element rather than rendered, so each score starts the glow afresh and a panel opened
  // partway through one carries on from there (see spotlightElapsed).
  useLayoutEffect(() => {
    const element = row.current
    if (!element) return
    element.classList.remove('event-panel__team--scored')
    const elapsed = spotlightElapsed(scoredAt === null ? undefined : { side: 'home', at: scoredAt }, performance.now())
    if (elapsed === null) return
    // Reading layout between removing and adding the class restarts a glow already playing.
    void element.offsetWidth
    element.style.setProperty('--scorer-spotlight-delay', `${-elapsed}ms`)
    element.classList.add('event-panel__team--scored')
  }, [scoredAt])
  return (
    <div ref={row} className="event-panel__team">
      <TeamLogoImage team={team} markClassName="event-panel__logo event-panel__logo--mark" />
      <span className="event-panel__team-name" data-tooltip={team.record ? `${name} (${team.record})` : name} data-tooltip-when-clipped>
        {team.rank !== null && <span className="event-panel__rank">#{team.rank} </span>}
        {team.fullName}
      </span>
      {team.record && <span className="event-panel__record">{team.record}</span>}
      <ScoreChip score={teamScore(team)} scores={scores} />
    </div>
  )
}

const teamScore = (team: GameTeam): string => team.score ?? '–'

/**
 * A row's score on its slanted chip, as wide as the widest of its rows' scores (scores) so every row's chip
 * is the same width and the scores line up: each of them laid unseen under its own, which sets its width.
 */
function ScoreChip({ score, scores }: { score: string; scores: string[] }) {
  return (
    <span className="event-panel__team-score">
      <span>{score}</span>
      {scores.map((other, i) => (
        <span key={i} className="event-panel__team-score-sizer" aria-hidden="true">
          {other}
        </span>
      ))}
    </span>
  )
}

/**
 * A field's whole leaderboard, a line each, in the score block: as tall as two lines, its top two as its
 * score card shows them, scrolling to the last. Before its field is listed, the game's name.
 */
function FieldRows({ field, name }: { field: GameField; name: string | null }) {
  if (field.entries.length === 0) return (
      <div className="event-panel__team">
        <span className="event-panel__logo" />
        <span className="event-panel__team-name" data-tooltip={name ?? ''} data-tooltip-when-clipped>
          {name}
        </span>
      </div>
    )
  const sizers = chipSizers(field)
  return (
    <ol className="event-panel__field-lines" data-panel-scroll aria-label="Leaderboard">
      {field.entries.map((entrant) => (
        <li key={entrant.name}>
          <FieldLine entrant={entrant} field={field} sizers={sizers} />
        </li>
      ))}
    </ol>
  )
}

/**
 * One of a field on their own line: their flag, position ("T2" when tied) and name, and in golf their score
 * to par on its chip, as wide as every other line's in the field (sizers, see chipSizers).
 */
function FieldLine({ entrant, field, sizers }: { entrant: GameEntrant; field: GameField; sizers: string[] }) {
  const position = positionText(entrant, field)
  return (
    <div className="event-panel__team">
      {entrantImage(entrant) ? <img src={entrantImage(entrant)!} alt="" /> : <span className="event-panel__logo" />}
      <span className="event-panel__team-name" data-tooltip={`${position} ${entrant.name}`} data-tooltip-when-clipped>
        <span className="event-panel__rank">{position} </span>
        {entrant.name}
      </span>
      {entrant.score !== null && <ScoreChip score={entrant.score} scores={sizers} />}
    </div>
  )
}

/**
 * A fight card's bout on now, else its main event, as its score card shows it: each side's flag, name and
 * record, the winner marked "W".
 */
function BoutRows({ bout }: { bout: GameBout }) {
  return [bout.first, bout.second].map((side) => (
    <div key={side.name} className="event-panel__team">
      {side.flagUrl ? <img src={side.flagUrl} alt="" /> : <span className="event-panel__logo" />}
      <span className="event-panel__team-name" data-tooltip={sideWithRecord(side)} data-tooltip-when-clipped>
        {side.name}
      </span>
      {side.record && <span className="event-panel__record">{side.record}</span>}
      <BoutChip side={side} />
    </div>
  ))
}

/** A side's score chip: "W" for the winner, else none, as a fight card has no score to show (see boutChip). */
function BoutChip({ side }: { side: GameBoutSide }) {
  const chip = boutChip(side)
  return chip && <ScoreChip score={chip} scores={[chip]} />
}

const sideWithRecord = ({ name, record }: GameBoutSide): string => (record ? `${name} (${record})` : name)

/**
 * The band under the strip: a fight card's bouts, each with its label. None for any other game (a
 * field's leaderboard is in the score block, and a tennis match's sets are in its Score tab).
 */
function GameBand({ game }: { game: Game }) {
  const { contest } = game
  const bouts = contest.kind === 'bouts' ? contest.bouts : []
  if (bouts.length === 0) return null
  return (
    <div className="event-panel__band event-panel__band--expanded">
      <BandCell label="Fight card" wide>
        <ol className="event-panel__bouts">
          {bouts.map((bout) => (
            <Bout key={bout.id} bout={bout} />
          ))}
        </ol>
      </BandCell>
    </div>
  )
}

/**
 * A bout on the fight card: its sides' short names, the winner's in bold, then how it stands (see boutLine),
 * or its weight class before it starts; in full on hover.
 */
function Bout({ bout }: { bout: GameBout }) {
  const line = boutLine(bout) || bout.weightClass
  const tooltip = [`${sideWithRecord(bout.first)} v ${sideWithRecord(bout.second)}`, bout.weightClass, boutLine(bout)]
    .filter(Boolean)
    .join(' · ')
  const side = ({ shortName, winner }: GameBoutSide) => (winner ? <span className="event-panel__strong">{shortName}</span> : shortName)
  return (
    <li className="event-panel__bout" data-tooltip={tooltip}>
      {side(bout.first)} v {side(bout.second)}
      {line && <span className="event-panel__muted"> · {line}</span>}
    </li>
  )
}

/** A cell of the band, with its label above it when it has one. */
function BandCell({ label, wide = false, children }: { label?: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'event-panel__cell event-panel__cell--wide' : 'event-panel__cell'}>
      {label && <div className="event-panel__label">{label}</div>}
      {children}
    </div>
  )
}
