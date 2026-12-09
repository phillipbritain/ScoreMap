// PROTOTYPE (throwaway): the floating bar switching clockLookProto's looks ([ and ] cycle them).
import { useEffect } from 'react'
import { clockLook, clockLookNames, clockLooks, setClockLook } from './clockLookProto'
import './clockLookProto.css'

function step(by: number) {
  const i = clockLooks.indexOf(clockLook())
  setClockLook(clockLooks[(i + by + clockLooks.length) % clockLooks.length])
}

export function ClockLookProtoSwitcher() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, [contenteditable]')) return
      if (event.key === '[') step(-1)
      else if (event.key === ']') step(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  if (import.meta.env.PROD) return null
  const look = clockLook()
  return (
    <div className="proto-switcher" role="toolbar" aria-label="Prototype switcher">
      <button type="button" onClick={() => step(-1)} aria-label="Previous look">‹</button>
      <span className="proto-switcher__label">
        {clockLooks.indexOf(look) + 1} · {clockLookNames[look]}
      </span>
      <button type="button" onClick={() => step(1)} aria-label="Next look">›</button>
    </div>
  )
}
