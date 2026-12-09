// PROTOTYPE (throwaway): the floating bar switching where B's clock goes ([ and ] cycle it) and the footer's rule,
// with the Score card setting beside it so Detailed is one click away.
import { useEffect, useSyncExternalStore } from 'react'
import type { ScoreCardDetail } from '../settings/viewerSettings'
import { footerLayoutNames, footerLayouts, footerState, protoState, setFooterLayout, setFooterRule, subscribeProto } from './cardDetailsProto'
import './cardDetailsProto.css'

function step(by: number) {
  const i = footerLayouts.indexOf(protoState().footerLayout)
  setFooterLayout(footerLayouts[(i + by + footerLayouts.length) % footerLayouts.length])
}

export function CardDetailsProtoSwitcher({ mode, onMode }: { mode: ScoreCardDetail; onMode: (mode: ScoreCardDetail) => void }) {
  useSyncExternalStore(subscribeProto, footerState)
  const { footerLayout, footerRule } = protoState()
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
        {footerLayouts.indexOf(footerLayout) + 1} · {footerLayoutNames[footerLayout]}
      </span>
      <button type="button" onClick={() => step(1)} aria-label="Next variant">›</button>
      <button type="button" className="proto-switcher__mode" aria-pressed={footerRule} onClick={() => setFooterRule(!footerRule)}>
        Rule
      </button>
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
