// PROTOTYPE, throwaway: the floating switcher for ?watchProto (see watchVariant).
import { useEffect } from 'react'
import { cycle, watchVariants, useWatchVariant } from './watchVariant'
import './watchPrototype.css'

/** At the top middle, clear of the event panel's bottom sheet. */
export function WatchPrototypeSwitcher() {
  const variant = useWatchVariant()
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
  const index = watchVariants.findIndex((entry) => entry.key === variant)
  return (
    <div className="watch-proto-switcher" role="group" aria-label="Watch tab prototype variant">
      <button type="button" onClick={() => cycle(variant, -1)} aria-label="Previous variant">‹</button>
      <span>{variant}<span className="watch-proto-name"> · {watchVariants[index].name}</span></span>
      <button type="button" onClick={() => cycle(variant, 1)} aria-label="Next variant">›</button>
    </div>
  )
}
