// PROTOTYPE (throwaway): the floating bar switching cardDetailsProto's redesigns ([ and ] cycle them),
// with the Score card setting beside it so Detailed is one click away.
import { useEffect, useSyncExternalStore } from 'react'
import type { ScoreCardDetail } from '../settings/viewerSettings'
import { protoState, protoVariantNames, redesignNames, redesigns, setRedesign, subscribeProto } from './cardDetailsProto'
import './cardDetailsProto.css'

const redesignNow = () => protoState().redesign

function step(by: number) {
  const i = redesigns.indexOf(protoState().redesign)
  setRedesign(redesigns[(i + by + redesigns.length) % redesigns.length])
}

export function CardDetailsProtoSwitcher({ mode, onMode }: { mode: ScoreCardDetail; onMode: (mode: ScoreCardDetail) => void }) {
  const redesign = useSyncExternalStore(subscribeProto, redesignNow)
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
  return (
    <div className="proto-switcher" role="toolbar" aria-label="Prototype switcher">
      <button type="button" onClick={() => step(-1)} aria-label="Previous variant">‹</button>
      <span className="proto-switcher__label">
        {redesign === 'now' ? `Today's card + ${protoState().variant} · ${protoVariantNames[protoState().variant]}` : `${redesign} · ${redesignNames[redesign]}`}
      </span>
      <button type="button" onClick={() => step(1)} aria-label="Next variant">›</button>
      <button
        type="button"
        className="proto-switcher__mode"
        aria-pressed={mode === 'detailed'}
        onClick={() => onMode(mode === 'detailed' ? 'compact' : 'detailed')}
      >
        {mode === 'detailed' ? 'Detailed' : 'Compact'}
      </button>
    </div>
  )
}
