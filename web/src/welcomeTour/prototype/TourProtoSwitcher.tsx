import { useEffect } from 'react'
import {
  nextTourProtoVariant,
  tourProtoMeta,
  tourProtoVariants,
  type TourProtoVariant,
} from './tourPrototype'

interface TourProtoSwitcherProps {
  variant: TourProtoVariant
  stateLabel: string
  onSelect: (variant: TourProtoVariant) => void
  onReset: () => void
  onExit: () => void
}

/**
 * Floating prototype switcher bar.
 * Placed at top-center so it stays clear of bottom sheets (Event panel, phone sheets),
 * the top-left Scenario pill, and the top-right Rail.
 * Cycles variants with `[` and `]` (arrow keys pan MapLibre's globe).
 */
export function TourProtoSwitcher({ variant, stateLabel, onSelect, onReset, onExit }: TourProtoSwitcherProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      if (event.key === '[') {
        event.preventDefault()
        onSelect(nextTourProtoVariant(variant, -1))
      } else if (event.key === ']') {
        event.preventDefault()
        onSelect(nextTourProtoVariant(variant, 1))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [variant, onSelect])

  if (!import.meta.env.DEV) return null

  const meta = tourProtoMeta(variant)

  return (
    <div className="tour-proto-switcher" role="region" aria-label="Welcome tour prototype switcher">
      <button
        type="button"
        className="tour-proto-switcher__btn"
        onClick={() => onSelect(nextTourProtoVariant(variant, -1))}
        aria-label="Previous variant ([)"
        title="Previous variant ([)"
      >
        ‹
      </button>

      <div className="tour-proto-switcher__pills" role="tablist" aria-label="Tour variants">
        {tourProtoVariants.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === variant}
            className={`tour-proto-switcher__pill${item.id === variant ? ' tour-proto-switcher__pill--active' : ''}`}
            onClick={() => onSelect(item.id)}
            title={`${item.id}: ${item.name} — ${item.summary}`}
          >
            <span className="tour-proto-switcher__id">{item.id}</span>
            <span className="tour-proto-switcher__name">{item.shortName}</span>
          </button>
        ))}
      </div>

      <span className="tour-proto-switcher__compact-label">
        <strong>{meta.id}</strong> {meta.shortName}
      </span>

      <button
        type="button"
        className="tour-proto-switcher__btn"
        onClick={() => onSelect(nextTourProtoVariant(variant, 1))}
        aria-label="Next variant (])"
        title="Next variant (])"
      >
        ›
      </button>

      <span className="tour-proto-switcher__divider" aria-hidden="true" />

      <span className="tour-proto-switcher__state" title="Current prototype state">
        {stateLabel}
      </span>

      <button
        type="button"
        className="tour-proto-switcher__action"
        onClick={onReset}
        title="Restart this tour variant from step 1"
      >
        Replay
      </button>

      <button
        type="button"
        className="tour-proto-switcher__btn tour-proto-switcher__btn--close"
        onClick={onExit}
        aria-label="Exit prototype"
        title="Exit prototype mode"
      >
        ×
      </button>
    </div>
  )
}
