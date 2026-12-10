import type { ReactNode } from 'react'
import {
  ChevronRightIcon,
  FeedbackIcon,
  HomeIcon,
  InstallIcon,
  OrbitIcon,
  PastEventsIcon,
  RailIcon,
  SettingsIcon,
  WelcomeTourIcon,
} from './railIcons'
import type { PhoneSubPanel } from './railControls'
import { TopEventsChoice } from './TopEventsChoice'

interface PhoneMenuProps {
  /** Whether the welcome tour shows: Home, Settings, Feed (what shows), the Top Events / My leagues slider and Orbit are disabled. */
  touring: boolean
  canHome: boolean
  leaguesFiltered: boolean
  /** Top Events or My leagues: whether Top Events show, and picking one. */
  topEvents: { on: boolean; set: (on: boolean) => void }
  /** Feed: the day of Past events the globe shows, or null live, and whether they can be picked yet (not under the loading screen). */
  pastEvents?: { day: string | null; ready: boolean; icon?: { svg?: ReactNode; words?: ReactNode; liveDot?: boolean } }
  orbit?: { active: boolean; toggle: (fromKeyboard: boolean) => void }
  onHome: () => void
  onOpen: (panel: PhoneSubPanel, fromKeyboard: boolean) => void
  onInstall?: () => void
  onTourAgain: () => void
}

/**
 * The phone rail's Menu list: Home, Settings (with its leagues' filter dot), what shows ("● Live", or the day of
 * Past events lit in the on gradient, opening the When choices), the Top Events / My leagues slider (see TopEventsChoice), then a divider, then Extra's entries (Orbit, Send feedback, Install app when offered,
 * Welcome tour). During the welcome tour the full list shows, with only Send feedback, Install app
 * and Welcome tour enabled.
 */
export function PhoneMenu({
  touring,
  canHome,
  leaguesFiltered,
  topEvents,
  pastEvents,
  orbit,
  onHome,
  onOpen,
  onInstall,
  onTourAgain,
}: PhoneMenuProps) {
  const settingsLabel = leaguesFiltered ? 'Settings (events filtered)' : undefined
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
          data-phone-entry="settings"
          aria-label={settingsLabel}
          aria-haspopup="dialog"
          disabled={touring}
          onClick={(event) => onOpen('settings', event.detail === 0)}
        >
          <RailIcon className="phone-menu__icon"><SettingsIcon /></RailIcon>
          <span className="phone-menu__label">Settings</span>
          {leaguesFiltered && <span className="phone-menu__dot" aria-hidden="true" />}
          <RailIcon className="phone-menu__chevron"><ChevronRightIcon /></RailIcon>
        </button>
      </li>
      {pastEvents && (
        <li>
          <button
            type="button"
            className="phone-menu__item"
            data-phone-entry="past"
            aria-label={`${pastEvents.day ?? 'Live'}: pick live or a day of Past events`}
            aria-haspopup="dialog"
            disabled={touring || !pastEvents.ready}
            onClick={(event) => onOpen('past', event.detail === 0)}
          >
            {pastEvents.icon?.words ?? <RailIcon className="phone-menu__icon">{pastEvents.icon?.svg ?? <PastEventsIcon />}</RailIcon>}
            {/* What shows: "● Live", or the day of Past events, lit in the on gradient. */}
            <span className="phone-menu__label phone-menu__label--when">
              {pastEvents.day ? <span className="phone-menu__past-day">{pastEvents.day}</span> : (
                <>
                  {!pastEvents.icon?.liveDot && <span className="live-dot" aria-hidden="true" />}
                  Live
                </>
              )}
            </span>
            <RailIcon className="phone-menu__chevron"><ChevronRightIcon /></RailIcon>
          </button>
        </li>
      )}
      <li className="phone-menu__row">
        <TopEventsChoice look="menu" topEvents={topEvents.on} disabled={touring} onChange={topEvents.set} />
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
