import { useId, useState, type CSSProperties } from 'react'
import { CheckIcon, MyLeaguesIcon, RailIcon, TopEventsIcon } from './railIcons'

const modes = [
  { topEvents: true, key: 'top-events', name: 'Top Events', icon: <TopEventsIcon /> },
  { topEvents: false, key: 'my-leagues', name: 'My Leagues', icon: <MyLeaguesIcon /> },
] as const

/**
 * What the globe shows, Top Events or My Leagues. On the rail, one button in Settings' group, cut corner
 * to corner: Top Events' flame in its top left, My Leagues' bookmark in its bottom right, each half
 * picking its own, the one showing lit (see RailChoice). In the phone Menu, two rows under a Show
 * heading, the one showing tinted and checked, its icon lit as the rail's (see MenuChoice).
 */
export function TopEventsChoice({
  look,
  topEvents,
  disabled,
  onChange,
}: {
  look: 'rail' | 'menu'
  topEvents: boolean
  disabled?: boolean
  onChange: (topEvents: boolean) => void
}) {
  if (look === 'rail') return <RailChoice topEvents={topEvents} disabled={disabled} onChange={onChange} />
  return <MenuChoice topEvents={topEvents} disabled={disabled} onChange={onChange} />
}

/**
 * The mode showing, lit at once when picked, and picking it: the globe changes after the pick has
 * painted, as Top Events takes the globe a moment to refilter.
 */
function usePick(topEvents: boolean, onChange: (topEvents: boolean) => void) {
  const [picked, setPicked] = useState<boolean | null>(null)
  if (picked !== null && picked === topEvents) setPicked(null)
  const showing = picked ?? topEvents
  const pick = (next: boolean) => {
    if (showing === next) return
    setPicked(next)
    requestAnimationFrame(() => setTimeout(() => onChange(next)))
  }
  return { showing, pick }
}

/**
 * The rail's colors for the icon of the mode showing, as `--top-events-split-fire` and
 * `--top-events-split-on` on its element: Top Events' flame in fire's colors, My Leagues' bookmark in the
 * on gradient.
 */
function useModeGradients() {
  const id = useId()
  const style = { '--top-events-split-fire': `url("#${id}-fire")`, '--top-events-split-on': `url("#${id}-on")` } as CSSProperties
  const gradients = (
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
  return { style, gradients }
}

/**
 * The phone Menu's choice: a Show heading over two rows like the Menu's others, each its icon and name,
 * the one showing tinted, its icon lit as the rail's and a check at its end; the other dimmed.
 */
function MenuChoice({ topEvents, disabled, onChange }: { topEvents: boolean; disabled?: boolean; onChange: (topEvents: boolean) => void }) {
  const heading = useId()
  const { showing, pick } = usePick(topEvents, onChange)
  const { style, gradients } = useModeGradients()
  return (
    <div className="top-events-choice" role="group" aria-labelledby={heading} style={style}>
      {gradients}
      <div id={heading} className="top-events-choice__heading">Show</div>
      {modes.map((mode) => (
        <button
          key={mode.key}
          type="button"
          className={`phone-menu__item top-events-choice__option top-events-choice__option--${mode.key}`}
          aria-pressed={showing === mode.topEvents}
          disabled={disabled}
          onClick={() => pick(mode.topEvents)}
        >
          <RailIcon className="phone-menu__icon top-events-choice__icon">{mode.icon}</RailIcon>
          <span className="phone-menu__label">{mode.name}</span>
          {showing === mode.topEvents && <RailIcon className="top-events-choice__check"><CheckIcon /></RailIcon>}
        </button>
      ))}
    </div>
  )
}

/**
 * The rail's button: two triangles of one square, each its own button and named for its mode, a slash
 * between them. The one showing is lit, Top Events in fire's colors and My Leagues in the on gradient;
 * the other is dimmed, lighting under the pointer. A pick lights at once (see usePick).
 */
function RailChoice({ topEvents, disabled, onChange }: { topEvents: boolean; disabled?: boolean; onChange: (topEvents: boolean) => void }) {
  const { showing, pick } = usePick(topEvents, onChange)
  const { style, gradients } = useModeGradients()
  return (
    <div className="rail__button top-events-split" role="group" aria-label="Show" inert={disabled} style={style}>
      {gradients}
      {modes.map((mode) => (
        <button
          key={mode.key}
          type="button"
          className={`top-events-split__half top-events-split__half--${mode.key}`}
          aria-label={mode.name}
          aria-pressed={showing === mode.topEvents}
          data-tooltip={mode.name}
          data-tooltip-side="left"
          onClick={() => pick(mode.topEvents)}
        >
          <RailIcon className="top-events-split__icon">{mode.icon}</RailIcon>
        </button>
      ))}
      <span className="top-events-split__slash" aria-hidden="true" />
    </div>
  )
}
