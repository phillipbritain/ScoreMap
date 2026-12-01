import { useRef, useState } from 'react'
import { useEscapeLayer } from '../keyboard/useEscapeLayer'
import { pickerEntries, pillLabel, type ScenarioListing } from './scenarioPicker'
import { switchScenario } from './useScenarioControls'
import { moveByArrows } from '../menus/arrowKeys'
import { useClickAway } from '../menus/clickAway'

/**
 * The scenario picker (ADR-0009): a pill naming the running scenario, opening a list of every scenario
 * plus "Real events". Picking one switches the server, and so every browser: the server then sends every
 * browser the new listing over the games hub, so each pill follows (see switchScenario).
 *
 * The open list closes on Escape and on a click away from it, but not on moving or zooming the globe
 * (see useClickAway). The arrow keys move through it, coming in from the pill (see moveByArrows); Tab
 * leaves it rather than stepping through it.
 */
export function ScenarioPill({
  listing,
  setListing,
  refresh,
}: {
  listing: ScenarioListing
  setListing: (listing: ScenarioListing) => void
  refresh: () => void
}) {
  const [switching, setSwitching] = useState(false)
  const [open, setOpen] = useState(false)
  const details = useRef<HTMLDetailsElement>(null)
  const summary = useRef<HTMLElement>(null)
  const list = useRef<HTMLUListElement>(null)

  const close = () => {
    if (details.current) details.current.open = false
  }

  const switchTo = (name: string) => {
    setSwitching(true)
    switchScenario(name, setListing)
      .then(close)
      .catch((error: unknown) => console.error(`Could not switch to ${name}`, error))
      .finally(() => setSwitching(false))
  }

  useEscapeLayer({
    open,
    close,
    opener: () => summary.current,
    container: () => list.current,
  })
  useClickAway(open, (target) => !!details.current?.contains(target), close)

  return (
    <details
      ref={details}
      className="scenario-pill"
      onToggle={(event) => {
        const isOpen = event.currentTarget.open
        setOpen(isOpen)
        // Fetched again on opening the list, to pick up new scenario files.
        if (isOpen) refresh()
      }}
    >
      <summary
        ref={summary}
        onKeyDown={(event) => {
          // The list opens above the pill, so up comes in at the scenario nearest it.
          if (open && list.current && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) moveByArrows(event.nativeEvent, list.current)
        }}
      >
        <span className="scenario-pill__label">{pillLabel(listing)}</span>
        <span className="scenario-pill__arrow" aria-hidden="true">
          <span className="scenario-pill__arrow-glyph">▾</span>
        </span>
      </summary>
      <ul ref={list} onKeyDown={(event) => moveByArrows(event.nativeEvent, event.currentTarget)}>
        {pickerEntries(listing).map((entry) => (
          <li key={entry.name}>
            <button
              type="button"
              tabIndex={-1}
              aria-current={entry.running}
              disabled={switching}
              onClick={() => switchTo(entry.name)}
            >
              {entry.label}
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}
