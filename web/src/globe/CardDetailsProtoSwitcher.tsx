// PROTOTYPE (throwaway): the floating bar switching the down line's size ([ and ] cycle it) and the footer's rule,
// with the Score card setting beside it so Detailed is one click away.
import { useEffect, useSyncExternalStore } from 'react'
import type { ScoreCardDetail } from '../settings/viewerSettings'
import { detailSizeNames, detailSizes, footerState, protoState, setDetailSize, setFooterRule, subscribeProto } from './cardDetailsProto'
import './cardDetailsProto.css'

function step(by: number) {
  const i = detailSizes.indexOf(protoState().detailSize)
  setDetailSize(detailSizes[(i + by + detailSizes.length) % detailSizes.length])
}

export function CardDetailsProtoSwitcher({ mode, onMode }: { mode: ScoreCardDetail; onMode: (mode: ScoreCardDetail) => void }) {
  useSyncExternalStore(subscribeProto, footerState)
  const { detailSize, footerRule } = protoState()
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
        {detailSizes.indexOf(detailSize) + 1} · {detailSizeNames[detailSize]}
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
