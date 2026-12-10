// PROTOTYPE, throwaway: the floating switcher for ?phoneRailProto (see phoneRailVariant).
import { useEffect } from 'react'
import { cycle, phoneRailVariants, usePhoneRailVariant } from './phoneRailVariant'
import './phoneRailPrototype.css'

/** At the top middle; on a phone at the top left under the scenario button, clear of the rail and sheets. */
export function PhoneRailPrototypeSwitcher() {
  const variant = usePhoneRailVariant()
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
  const index = phoneRailVariants.findIndex((entry) => entry.key === variant)
  return (
    <div className="phone-rail-proto-switcher" role="group" aria-label="Phone rail prototype variant">
      <button type="button" onClick={() => cycle(variant, -1)} aria-label="Previous variant">‹</button>
      <span>{variant} · {phoneRailVariants[index].name}</span>
      <button type="button" onClick={() => cycle(variant, 1)} aria-label="Next variant">›</button>
    </div>
  )
}
