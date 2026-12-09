import { MyLeaguesIcon, RailIcon, TopEventsIcon } from './railIcons'

const modes = [
  { topEvents: true, name: 'Top Events', icon: <TopEventsIcon /> },
  { topEvents: false, name: 'My leagues', icon: <MyLeaguesIcon /> },
] as const

/**
 * What the globe shows, Top Events or My leagues. On the rail, a single button, in Settings' group,
 * showing the one that shows by its icon; a click switches to the other. In the
 * phone Menu, a slider: one track holding both names, its thumb in the on gradient sliding to the one
 * showing; picking the other moves it there.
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
  if (look === 'rail') {
    const [showing, other] = topEvents ? modes : [modes[1], modes[0]]
    const name = `Showing ${showing.name}: switch to ${other.name}`
    return (
      <button
          type="button"
          className="rail__button"
          aria-label={name}
          data-tooltip={showing.name}
          data-tooltip-side="left"
          inert={disabled}
          onClick={() => onChange(!topEvents)}
        >
          <RailIcon className="rail__icon">{showing.icon}</RailIcon>
        </button>
    )
  }
  return (
    <div className="top-events-choice top-events-choice--menu" role="group" aria-label="Show" data-top-events={topEvents}>
      <span className="top-events-choice__thumb" aria-hidden="true" />
      {modes.map((mode) => (
        <button
          key={mode.name}
          type="button"
          className="top-events-choice__option"
          aria-label={mode.name}
          aria-pressed={topEvents === mode.topEvents}
          disabled={disabled}
          onClick={() => {
            if (topEvents !== mode.topEvents) onChange(mode.topEvents)
          }}
        >
          {mode.name}
        </button>
      ))}
    </div>
  )
}
