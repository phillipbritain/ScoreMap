import { RailIcon } from '../rail/railIcons'
import type { View } from '../settings/viewerSettings'

/**
 * The button between the views, showing the view it goes to: in globe view, a list, Show List view; in
 * split view, a globe, Show Globe view. On desktop and tablets, the rail's last button, a group of its own (look 'rail'); on a
 * phone, a round button at the globe's bottom right.
 */
export function ViewToggle({ view, onChange, look = 'globe' }: { view: View; onChange: (view: View) => void; look?: 'globe' | 'rail' }) {
  const split = view === 'split'
  const name = split ? 'Show Globe view' : 'Show List view'
  return (
    <button
      type="button"
      className={look === 'rail' ? 'rail__button' : 'view-toggle'}
      aria-label={name}
      data-tooltip={name}
      data-tooltip-side={look === 'rail' ? 'left' : undefined}
      onClick={() => onChange(split ? 'globe' : 'split')}
    >
      <RailIcon className="rail__icon">{split ? <GlobeIcon /> : <ListIcon />}</RailIcon>
    </button>
  )
}

/** A globe: a circle with a meridian and the equator (Lucide's "globe"). */
function GlobeIcon() {
  return (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20" />
    </>
  )
}

/** A list: three lines, each with a dot before it (Lucide's "list"). */
function ListIcon() {
  return <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
}
