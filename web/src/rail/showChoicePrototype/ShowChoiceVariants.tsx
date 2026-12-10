// PROTOTYPE, throwaway: the phone Menu's Top Events / My leagues choice, B..E (see showChoiceVariant).
import { useId, type CSSProperties, type ReactNode } from 'react'
import { MyLeaguesIcon, RailIcon, TopEventsIcon } from '../railIcons'
import type { ShowChoiceVariant } from './showChoiceVariant'

interface Props {
  variant: Exclude<ShowChoiceVariant, 'A'>
  topEvents: boolean
  disabled?: boolean
  onChange: (topEvents: boolean) => void
}

const modes = [
  { topEvents: true, key: 'top-events', name: 'Top Events', hint: 'The biggest events, every sport', icon: <TopEventsIcon /> },
  { topEvents: false, key: 'my-leagues', name: 'My leagues', hint: 'The leagues you picked', icon: <MyLeaguesIcon /> },
] as const

function CheckIcon() {
  return <path d="M20 6 9 17l-5-5" />
}

function Caption({ children }: { children: ReactNode }) {
  return <div className="show-proto__caption">{children}</div>
}

/**
 * The rail's gradients for the icon of the mode showing: Top Events' flame in fire's colors, My leagues'
 * bookmark in the on gradient (see TopEventsChoice's RailChoice), as --show-proto-fire and --show-proto-on.
 */
function IconGradients({ id }: { id: string }) {
  return (
    <svg className="top-events-split__gradients" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-fire`} x1="0" y1="1" x2="0.3" y2="0">
          <stop offset="0%" className="top-events-split__fire-base" />
          <stop offset="50%" className="top-events-split__fire-middle" />
          <stop offset="100%" className="top-events-split__fire-tip" />
        </linearGradient>
        <linearGradient id={`${id}-on`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" className="top-events-split__on-start" />
          <stop offset="42%" className="top-events-split__on-middle" />
          <stop offset="100%" className="top-events-split__on-end" />
        </linearGradient>
      </defs>
    </svg>
  )
}

export function ShowChoiceVariants({ variant, topEvents, disabled, onChange }: Props) {
  const gradients = useId()
  const pick = (next: boolean) => {
    if (next !== topEvents) onChange(next)
  }
  const gradientStyle = { '--show-proto-fire': `url("#${gradients}-fire")`, '--show-proto-on': `url("#${gradients}-on")` } as CSSProperties

  if (variant === 'B' || variant === 'B2') {
    // Today's slider, headed "Show", each half with its icon, the track outlined; the icon of the one
    // showing lit as the rail lights it. B2's thumb is glass rather than the on gradient.
    return (
      <div className={`show-proto show-proto--b top-events-split${variant === 'B2' ? ' show-proto--b2' : ''}`} style={gradientStyle}>
        <IconGradients id={gradients} />
        <Caption>Show</Caption>
        <div className="top-events-choice top-events-choice--menu show-proto__track" role="group" aria-label="Show" data-top-events={topEvents}>
          <span className="top-events-choice__thumb" aria-hidden="true" />
          {modes.map((mode) => (
            <button
              key={mode.key}
              type="button"
              className={`top-events-choice__option show-proto__segment show-proto--${mode.key}`}
              aria-pressed={topEvents === mode.topEvents}
              disabled={disabled}
              onClick={() => pick(mode.topEvents)}
            >
              <RailIcon className="show-proto__segment-icon show-proto__mode-icon">{mode.icon}</RailIcon>
              {mode.name}
            </button>
          ))}
        </div>
      </div>
    )
  }

  if (variant === 'C') {
    // Two rows like the Menu's others, headed "Show", the one showing checked.
    return (
      <div className="show-proto show-proto--c top-events-split" role="radiogroup" aria-label="Show" style={gradientStyle}>
        <IconGradients id={gradients} />
        <Caption>Show</Caption>
        {modes.map((mode) => {
          const on = topEvents === mode.topEvents
          return (
            <button
              key={mode.key}
              type="button"
              role="radio"
              aria-checked={on}
              aria-pressed={on}
              className={`phone-menu__item show-proto__row show-proto--${mode.key}${on ? ' show-proto__row--on' : ''}`}
              disabled={disabled}
              onClick={() => pick(mode.topEvents)}
            >
              <RailIcon className="phone-menu__icon show-proto__mode-icon">{mode.icon}</RailIcon>
              <span className="phone-menu__label">{mode.name}</span>
              {on && <RailIcon className="show-proto__check"><CheckIcon /></RailIcon>}
            </button>
          )
        })}
      </div>
    )
  }

  if (variant === 'D') {
    // Two tiles side by side, each with its icon, name and a few words, a radio in its corner; the one
    // showing ringed in the on gradient.
    return (
      <div className="show-proto show-proto--d">
        <Caption>Show</Caption>
        <div className="show-proto__tiles" role="radiogroup" aria-label="Show">
          {modes.map((mode) => {
            const on = topEvents === mode.topEvents
            return (
              <button
                key={mode.key}
                type="button"
                role="radio"
                aria-checked={on}
                className={`show-proto__tile${on ? ' show-proto__tile--on' : ''}`}
                disabled={disabled}
                onClick={() => pick(mode.topEvents)}
              >
                <span className={`show-proto__radio${on ? ' show-proto__radio--on' : ''}`} aria-hidden="true" />
                <RailIcon className="show-proto__tile-icon">{mode.icon}</RailIcon>
                <span className="show-proto__tile-name">{mode.name}</span>
                <span className="show-proto__tile-hint">{mode.hint}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  // E: one row, "Top Events" with a switch, on for Top Events and off for My leagues, saying under it
  // which shows.
  return (
    <button
      type="button"
      role="switch"
      aria-checked={topEvents}
      className="phone-menu__item show-proto--e"
      disabled={disabled}
      onClick={() => onChange(!topEvents)}
    >
      <RailIcon className="phone-menu__icon">{topEvents ? <TopEventsIcon /> : <MyLeaguesIcon />}</RailIcon>
      <span className="phone-menu__label show-proto__e-label">
        Top Events only
        <span className="show-proto__e-sub">{topEvents ? 'Showing Top Events' : 'Showing My leagues'}</span>
      </span>
      <span className={`show-proto__switch${topEvents ? ' show-proto__switch--on' : ''}`} aria-hidden="true" />
    </button>
  )
}
