import {
  ChevronRightIcon,
  DisplaySettingsIcon,
  FeedbackIcon,
  GamesIcon,
  HomeIcon,
  InstallIcon,
  LeaguesIcon,
  OrbitIcon,
  PastEventsIcon,
  RailIcon,
  WelcomeTourIcon,
} from './railIcons'
import type { PhoneSubPanel } from './railControls'

interface PhoneMenuProps {
  /** Whether the welcome tour shows: Home, Leagues, Events, Past events, Display Settings and Orbit are disabled. */
  touring: boolean
  canHome: boolean
  leaguesFiltered: boolean
  gamesReady: boolean
  gamesCount: number
  orbit?: { active: boolean; toggle: (fromKeyboard: boolean) => void }
  /** Past events: whether the globe shows them, and going to them or back to live, as the rail's button does. */
  pastEvents?: { showing: boolean; toggle: (fromKeyboard: boolean) => void }
  onHome: () => void
  onOpen: (panel: PhoneSubPanel, fromKeyboard: boolean) => void
  onInstall?: () => void
  onTourAgain: () => void
}

/**
 * The phone rail's Menu list: Home, Leagues (with its filter dot), Events (with its count), Past
 * events (pressed, with a dot, while the globe shows them), Display Settings, then a divider, then More's entries (Orbit, Send feedback, Install app when offered,
 * Welcome tour). During the welcome tour the full list shows, with only Send feedback, Install app
 * and Welcome tour enabled.
 */
export function PhoneMenu({
  touring,
  canHome,
  leaguesFiltered,
  gamesReady,
  gamesCount,
  orbit,
  pastEvents,
  onHome,
  onOpen,
  onInstall,
  onTourAgain,
}: PhoneMenuProps) {
  const leaguesLabel = leaguesFiltered ? 'Leagues (events filtered)' : undefined
  const eventsLabel = gamesReady ? `Events (${gamesCount})` : undefined
  return (
    <ul className="phone-menu">
      <li>
        <button type="button" className="phone-menu__item" disabled={touring || !canHome} onClick={onHome}>
          <RailIcon className="phone-menu__icon"><HomeIcon /></RailIcon>
          <span className="phone-menu__label">Home</span>
        </button>
      </li>
      <li>
        <button
          type="button"
          className="phone-menu__item"
          data-phone-entry="leagues"
          aria-label={leaguesLabel}
          aria-haspopup="dialog"
          disabled={touring}
          onClick={(event) => onOpen('leagues', event.detail === 0)}
        >
          <RailIcon className="phone-menu__icon"><LeaguesIcon /></RailIcon>
          <span className="phone-menu__label">Leagues</span>
          {leaguesFiltered && <span className="phone-menu__dot" aria-hidden="true" />}
          <RailIcon className="phone-menu__chevron"><ChevronRightIcon /></RailIcon>
        </button>
      </li>
      <li>
        <button
          type="button"
          className="phone-menu__item"
          data-phone-entry="games"
          aria-label={eventsLabel}
          aria-haspopup="dialog"
          disabled={touring || !gamesReady}
          onClick={(event) => onOpen('games', event.detail === 0)}
        >
          <RailIcon className="phone-menu__icon"><GamesIcon /></RailIcon>
          <span className="phone-menu__label">Events</span>
          {gamesReady && <span className="phone-menu__badge" aria-hidden="true">{gamesCount}</span>}
          <RailIcon className="phone-menu__chevron"><ChevronRightIcon /></RailIcon>
        </button>
      </li>
      {pastEvents && (
        <li>
          <button
            type="button"
            className="phone-menu__item"
            aria-pressed={pastEvents.showing}
            disabled={touring || !gamesReady}
            onClick={(event) => pastEvents.toggle(event.detail === 0)}
          >
            <RailIcon className="phone-menu__icon"><PastEventsIcon /></RailIcon>
            <span className="phone-menu__label">Past events</span>
            {pastEvents.showing && <span className="phone-menu__dot" aria-hidden="true" />}
          </button>
        </li>
      )}
      <li>
        <button
          type="button"
          className="phone-menu__item"
          data-phone-entry="display"
          aria-haspopup="dialog"
          disabled={touring}
          onClick={(event) => onOpen('display', event.detail === 0)}
        >
          <RailIcon className="phone-menu__icon"><DisplaySettingsIcon /></RailIcon>
          <span className="phone-menu__label">Display Settings</span>
          <RailIcon className="phone-menu__chevron"><ChevronRightIcon /></RailIcon>
        </button>
      </li>
      <li className="phone-menu__divider" role="separator" />
      {orbit && (
        <li>
          <button
            type="button"
            className="phone-menu__item"
            disabled={touring || !canHome}
            onClick={(event) => orbit.toggle(event.detail === 0)}
          >
            <RailIcon className="phone-menu__icon"><OrbitIcon /></RailIcon>
            <span className="phone-menu__label">{orbit.active ? 'End Orbit mode' : 'Start Orbit mode'}</span>
            {orbit.active && <span className="phone-menu__dot" aria-hidden="true" />}
          </button>
        </li>
      )}
      <li>
        <button
          type="button"
          className="phone-menu__item"
          data-phone-entry="feedback"
          aria-haspopup="dialog"
          onClick={(event) => onOpen('feedback', event.detail === 0)}
        >
          <RailIcon className="phone-menu__icon"><FeedbackIcon /></RailIcon>
          <span className="phone-menu__label">Send feedback</span>
          <RailIcon className="phone-menu__chevron"><ChevronRightIcon /></RailIcon>
        </button>
      </li>
      {onInstall && (
        <li>
          <button type="button" className="phone-menu__item" onClick={onInstall}>
            <RailIcon className="phone-menu__icon"><InstallIcon /></RailIcon>
            <span className="phone-menu__label">Install app</span>
          </button>
        </li>
      )}
      <li>
        <button type="button" className="phone-menu__item" onClick={onTourAgain}>
          <RailIcon className="phone-menu__icon"><WelcomeTourIcon /></RailIcon>
          <span className="phone-menu__label">Welcome tour</span>
        </button>
      </li>
    </ul>
  )
}
