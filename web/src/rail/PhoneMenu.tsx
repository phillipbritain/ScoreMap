import { ChevronRightIcon, FeedIcon, HomeIcon, RailIcon, SettingsIcon } from './railIcons'
import type { PhoneSubPanel } from './railControls'
import { TopEventsChoice } from './TopEventsChoice'

interface PhoneMenuProps {
  /** Whether the welcome tour shows: Home, Feed (what shows) and the Top Events / My Leagues slider are disabled, leaving Settings, with only Extra's entries in reach. */
  touring: boolean
  canHome: boolean
  leaguesFiltered: boolean
  /** Whether Orbit is on: with events filtered, a dot on Settings, where Orbit is started and ended. */
  orbitOn: boolean
  /** Top Events or My Leagues: whether Top Events show, and picking one. */
  topEvents: { on: boolean; set: (on: boolean) => void }
  /** Feed: the day of Past events the globe shows, or null live, and whether they can be picked yet (not under the loading screen). */
  pastEvents?: { day: string | null; ready: boolean }
  onHome: () => void
  onOpen: (panel: PhoneSubPanel, fromKeyboard: boolean) => void
}

/**
 * The phone rail's Menu list: Home, Settings (with a dot while events are filtered or Orbit is on), what shows ("Live" by Live's icon, or the day of
 * Past events lit in the on gradient by Past events' icon, opening the When choices) and the Top Events / My Leagues slider (see TopEventsChoice).
 * Extra's entries are at the foot of Settings, as on desktop and tablets. During the welcome tour the full list shows, with only
 * Settings enabled.
 */
export function PhoneMenu({
  touring,
  canHome,
  leaguesFiltered,
  orbitOn,
  topEvents,
  pastEvents,
  onHome,
  onOpen,
}: PhoneMenuProps) {
  const settingsNote = [leaguesFiltered && 'events filtered', orbitOn && 'Orbit on'].filter(Boolean).join(', ')
  const settingsLabel = settingsNote ? `Settings (${settingsNote})` : undefined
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
          onClick={(event) => onOpen('settings', event.detail === 0)}
        >
          <RailIcon className="phone-menu__icon"><SettingsIcon /></RailIcon>
          <span className="phone-menu__label">Settings</span>
          {settingsNote && <span className="phone-menu__dot" aria-hidden="true" />}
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
            <RailIcon className="phone-menu__icon"><FeedIcon past={pastEvents.day !== null} /></RailIcon>
            {/* What shows: "Live" (the icon's dot blinking), or the day of Past events, lit in the on gradient. */}
            <span className="phone-menu__label phone-menu__label--when">
              {pastEvents.day ? <span className="phone-menu__past-day">{pastEvents.day}</span> : 'Live'}
            </span>
            <RailIcon className="phone-menu__chevron"><ChevronRightIcon /></RailIcon>
          </button>
        </li>
      )}
      <li className="phone-menu__row">
        <TopEventsChoice look="menu" topEvents={topEvents.on} disabled={touring} onChange={topEvents.set} />
      </li>
    </ul>
  )
}
