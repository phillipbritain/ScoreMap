// PROTOTYPE, throwaway: the floating switcher for ?splitProto (see splitVariant).
import { useEffect } from 'react'
import { cycle, splitVariants, useSplitVariant } from './splitVariant'
import './splitPrototype.css'

/** At the top middle, clear of the event panel's bottom sheet. */
export function SplitPrototypeSwitcher() {
  const variant = useSplitVariant()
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
  const index = splitVariants.findIndex((entry) => entry.key === variant)
  return (
    <div className="split-proto-switcher" role="group" aria-label="Split button prototype variant">
      <button type="button" onClick={() => cycle(variant, -1)} aria-label="Previous variant">‹</button>
      <span>{variant}<span className="split-proto-name"> · {splitVariants[index].name}</span></span>
      <button type="button" onClick={() => cycle(variant, 1)} aria-label="Next variant">›</button>
    </div>
  )
}
