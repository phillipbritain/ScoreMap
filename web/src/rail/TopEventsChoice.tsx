import { useId, useState, type CSSProperties } from 'react'
import { MyLeaguesIcon, RailIcon, TopEventsIcon } from './railIcons'
import { useShowChoiceVariant } from './showChoicePrototype/showChoiceVariant'
import { ShowChoiceVariants } from './showChoicePrototype/ShowChoiceVariants'

const modes = [
  { topEvents: true, key: 'top-events', name: 'Top Events', icon: <TopEventsIcon /> },
  { topEvents: false, key: 'my-leagues', name: 'My leagues', icon: <MyLeaguesIcon /> },
] as const

/**
 * What the globe shows, Top Events or My leagues. On the rail, one button in Settings' group, cut corner
 * to corner: Top Events' flame in its top left, My leagues' bookmark in its bottom right, each half
 * picking its own, the one showing lit (see RailChoice). In the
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
  const protoVariant = useShowChoiceVariant()
  if (look === 'rail') return <RailChoice topEvents={topEvents} disabled={disabled} onChange={onChange} />
  // PROTOTYPE: ?showProto=B..E
  if (protoVariant && protoVariant !== 'A') return <ShowChoiceVariants variant={protoVariant} topEvents={topEvents} disabled={disabled} onChange={onChange} />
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

/**
 * The rail's button: two triangles of one square, each its own button and named for its mode, a slash
 * between them. The one showing is lit, Top Events in fire's colors and My leagues in the on gradient;
 * the other is dimmed, lighting under the pointer. A pick lights at once, and the globe changes after
 * it has painted, as Top Events takes the globe a moment to refilter.
 */
function RailChoice({ topEvents, disabled, onChange }: { topEvents: boolean; disabled?: boolean; onChange: (topEvents: boolean) => void }) {
  const gradients = useId()
  const [picked, setPicked] = useState<boolean | null>(null)
  if (picked !== null && picked === topEvents) setPicked(null)
  const showing = picked ?? topEvents
  return (
    <div
      className="rail__button top-events-split"
      role="group"
      aria-label="Show"
      inert={disabled}
      style={{ '--top-events-split-fire': `url("#${gradients}-fire")`, '--top-events-split-on': `url("#${gradients}-on")` } as CSSProperties}
    >
      <svg className="top-events-split__gradients" aria-hidden="true">
        <defs>
          <linearGradient id={`${gradients}-fire`} x1="0" y1="1" x2="0.3" y2="0">
            <stop offset="0%" className="top-events-split__fire-base" />
            <stop offset="50%" className="top-events-split__fire-middle" />
            <stop offset="100%" className="top-events-split__fire-tip" />
          </linearGradient>
          <linearGradient id={`${gradients}-on`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" className="top-events-split__on-start" />
            <stop offset="42%" className="top-events-split__on-middle" />
            <stop offset="100%" className="top-events-split__on-end" />
          </linearGradient>
        </defs>
      </svg>
      {modes.map((mode) => (
        <button
          key={mode.key}
          type="button"
          className={`top-events-split__half top-events-split__half--${mode.key}`}
          aria-label={mode.name}
          aria-pressed={showing === mode.topEvents}
          data-tooltip={mode.name}
          data-tooltip-side="left"
          onClick={() => {
            if (showing === mode.topEvents) return
            setPicked(mode.topEvents)
            requestAnimationFrame(() => setTimeout(() => onChange(mode.topEvents)))
          }}
        >
          <RailIcon className="top-events-split__icon">{mode.icon}</RailIcon>
        </button>
      ))}
      <span className="top-events-split__slash" aria-hidden="true" />
    </div>
  )
}
