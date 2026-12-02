import { RailIcon } from '../rail/railIcons'
import type { View } from '../settings/viewerSettings'

/**
 * The globe's button between the views, an icon named in its tooltip: Expand globe in split view, a
 * globe, and Show list in globe view, a list.
 */
export function ViewToggle({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  const split = view === 'split'
  const name = split ? 'Expand globe' : 'Show list'
  return (
    <button type="button" className="view-toggle" aria-label={name} data-tooltip={name} onClick={() => onChange(split ? 'globe' : 'split')}>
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
