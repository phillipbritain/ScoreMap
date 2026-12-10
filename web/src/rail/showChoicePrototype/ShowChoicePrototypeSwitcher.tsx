// PROTOTYPE, throwaway: the floating switcher for ?showProto (see showChoiceVariant).
import { useEffect } from 'react'
import { cycle, showChoiceVariants, useShowChoiceVariant } from './showChoiceVariant'
import './showChoicePrototype.css'

/** At the top middle; on a phone at the top left under the scenario button, clear of the Menu sheet. */
export function ShowChoicePrototypeSwitcher() {
  const variant = useShowChoiceVariant()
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
  const index = showChoiceVariants.findIndex((entry) => entry.key === variant)
  return (
    // Clicks on it keep the Menu open: Rail's click-away spares [data-popover-button], and its buttons take
    // no focus, whose leaving the Menu would close it.
    <div
      className="show-proto-switcher"
      role="group"
      aria-label="Top Events choice prototype variant"
      data-popover-button=""
      onMouseDown={(event) => event.preventDefault()}
    >
      <button type="button" onClick={() => cycle(variant, -1)} aria-label="Previous variant">‹</button>
      <span>{variant} · {showChoiceVariants[index].name}</span>
      <button type="button" onClick={() => cycle(variant, 1)} aria-label="Next variant">›</button>
    </div>
  )
}
