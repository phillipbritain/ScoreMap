// PROTOTYPE, throwaway: the floating switcher for ?feedProto (see feedVariant).
import { useEffect } from 'react'
import { cycle, feedVariants, useFeedVariant } from './feedVariant'
import './feedPrototype.css'

/** At the top middle, clear of the event panel's bottom sheet. */
export function FeedPrototypeSwitcher() {
  const variant = useFeedVariant()
  useEffect(() => {
    if (!variant) return
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, [contenteditable]')) return
      if (event.key === '[') cycle(variant!, -1)
      if (event.key === ']') cycle(variant!, 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [variant])
  if (!variant) return null
  const index = feedVariants.findIndex((entry) => entry.key === variant)
  return (
    <div className="feed-proto-switcher" role="group" aria-label="Feed icon prototype variant">
      <button type="button" onClick={() => cycle(variant, -1)} aria-label="Previous variant">‹</button>
      <span>{variant}<span className="feed-proto-name"> · {feedVariants[index].name}</span></span>
      <button type="button" onClick={() => cycle(variant, 1)} aria-label="Next variant">›</button>
    </div>
  )
}
