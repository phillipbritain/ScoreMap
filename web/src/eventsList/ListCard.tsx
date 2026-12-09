import { possessionOf } from '../games/possession'
import { memo, type CSSProperties } from 'react'
import type { Game } from '../games/game'
import type { Scorer } from '../games/scorers'
import { ScorePlusTag } from '../games/ScorePlusTag'
import { TeamLogoImage } from '../games/TeamLogoImage'
import { ExternalLinkIcon, RailIcon } from '../rail/railIcons'
import { listCardRows, situationLine, statusLine } from './listCardLines'

interface ListCardProps {
  game: Game
  /** Its sport's color (see gameColor): a Live card glows in it. */
  color: string
  pinned: boolean
  selected: boolean
  /** The event's last score, shown as +N beside its side's score for a moment; none since the last snapshot. */
  scorer: Scorer | undefined
  /** The board's time now, for an Upcoming event's day (see statusLine). */
  now: number
  onSelect: (gameId: string) => void
  onPin: (gameId: string) => void
}

/**
 * An event in the events list: its league, and its clock, its start time or Final (its section says Live);
 * each side's logo, name and score (a field's top three, a fight card's bout on now), the losing side
 * faded once Final, and a side's last score as +N beside its score for a moment; a Live event's situation
 * in one line; and a footer with its venue's city, its TV networks, a Details link to ESPN and its pin
 * button. Selecting it, anywhere but the link or the pin button, opens the event's panel.
 */
export const ListCard = memo(function ListCard({ game, color, pinned, selected, scorer, now, onSelect, onPin }: ListCardProps) {
  const rows = listCardRows(game)
  const situation = situationLine(game)
  const status = statusLine(game, now)
  const live = game.status === 'Live'
  const possession = possessionOf(game)
  const names = `${game.league}: ${rows.map((row) => row.name).join(' and ')}`
  // A click ending a drag over its text selects the text, not the event.
  const select = () => {
    if (!window.getSelection()?.isCollapsed) return
    onSelect(game.id)
  }
  return (
    <article
      className={['list-card', `list-card--${game.status.toLowerCase()}`, selected && 'list-card--selected'].filter(Boolean).join(' ')}
      style={{ '--sport': color } as CSSProperties}
    >
      {/* A button in role, not in tag: a browser selects no text in a <button>, and its names and scores are
          there to copy. */}
      <div
        role="button"
        tabIndex={0}
        className="list-card__main"
        data-game-id={game.id}
        aria-label={names}
        onClick={select}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          onSelect(game.id)
        }}
      >
        <span className="list-card__top">
          <span className="list-card__league" data-tooltip={game.league} data-tooltip-when-clipped data-tooltip-no-tap>{game.league}</span>
          {status && <span className={live ? 'list-card__status list-card__clock' : 'list-card__status'}>{status}</span>}
        </span>
        {game.note && <span className="list-card__note" data-tooltip={game.note} data-tooltip-when-clipped data-tooltip-no-tap>{game.note}</span>}
        <span className="list-card__rows">
          {rows.map((row) => (
            <span key={row.key} className={row.lost ? 'list-card__row list-card__row--lost' : 'list-card__row'}>
              {row.team ? (
                <TeamLogoImage team={row.team} className="list-card__logo" markClassName="list-card__logo--mark" />
              ) : row.logoUrl ? (
                <img className="list-card__logo" src={row.logoUrl} alt="" />
              ) : (
                <span className="list-card__logo list-card__logo--mark" aria-hidden="true" />
              )}
              <span className="list-card__name">
                <span className="list-card__name-text" data-tooltip={row.name} data-tooltip-when-clipped data-tooltip-no-tap>
                  {row.rank && <span className="list-card__rank">{row.rank}</span>}
                  {row.name}
                </span>
                {possession !== null && row.team?.abbreviation === possession && <span className="possession-dot" aria-hidden="true" />}
              </span>
              {game.status !== 'Upcoming' && (
                <span className="list-card__score">
                  {row.score}
                  {scorer && row.team && game.contest.kind === 'sides' && game.contest[scorer.side] === row.team && (
                    <ScorePlusTag key={scorer.at} scorer={scorer} />
                  )}
                </span>
              )}
            </span>
          ))}
        </span>
        {situation && <span className="list-card__situation" data-tooltip={situation} data-tooltip-when-clipped data-tooltip-no-tap>{situation}</span>}
      </div>
      {/* The footer's bare parts select the card too, so the whole card does; its link and pin button keep
          their own clicks, and its main button is the keyboard's way in. */}
      <footer
        className="list-card__foot"
        onClick={(event) => {
          if (!(event.target as Element).closest('a, button')) select()
        }}
      >
        <span className="list-card__place" data-tooltip={game.venue.name ?? undefined}>
          <RailIcon className="list-card__foot-icon">
            <path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0" />
            <circle cx="12" cy="10" r="3" />
          </RailIcon>
          <span className="list-card__foot-text">{game.venue.city ?? game.venue.name ?? ''}</span>
        </span>
        {game.tv && (
          <span className="list-card__tv" aria-label={`On ${game.tv}`} data-tooltip={game.tv} data-tooltip-when-clipped=".list-card__foot-text">
            <RailIcon className="list-card__foot-icon">
              <rect x="2" y="7" width="20" height="15" rx="2" />
              <path d="m17 2-5 5-5-5" />
            </RailIcon>
            <span className="list-card__foot-text">{game.tv}</span>
          </span>
        )}
        {game.espnUrl && (
          <a className="list-card__details" href={game.espnUrl} target="_blank" rel="noreferrer">
            Details
            <RailIcon className="list-card__foot-icon"><ExternalLinkIcon /></RailIcon>
          </a>
        )}
        <button
          type="button"
          className="list-card__pin"
          data-pin-game-id={game.id}
          aria-pressed={pinned}
          aria-label={`Pin ${names}`}
          data-tooltip={pinned ? 'Unpin event' : 'Pin event'}
          onClick={() => onPin(game.id)}
        >
          <RailIcon className="list-card__pin-icon">
            <path d="M8 4h8l-1 7 3 4v1H6v-1l3-4L8 4ZM12 16v5" />
          </RailIcon>
        </button>
      </footer>
    </article>
  )
})
