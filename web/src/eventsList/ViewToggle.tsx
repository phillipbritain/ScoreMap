import type { View } from '../settings/viewerSettings'

/** The globe's button between the views: "Expand globe" in split view, "Show list" in globe view. */
export function ViewToggle({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return (
    <button type="button" className="view-toggle" onClick={() => onChange(view === 'split' ? 'globe' : 'split')}>
      {view === 'split' ? 'Expand globe' : 'Show list'}
    </button>
  )
}
