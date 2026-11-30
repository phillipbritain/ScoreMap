// PROTOTYPE (throwaway): floating switcher bar for the holographic foil hot-event indicator
// prototype (issue #510). Cycles score card variants with [ / ] (?foilCard=) and pin/cluster
// looks with { / } (?foilPin=). Hidden in production builds; state lives in the URL only.

import { useCallback, useEffect, useState } from 'react'
import {
  FOIL_CARD_PARAM,
  FOIL_PIN_PARAM,
  applyFoilCardAttribute,
  foilCardVariants,
  foilPinVariants,
  readFoilParams,
  setFoilPin,
  startFoilHoverTracking,
  type FoilCardKey,
  type FoilPinKey,
} from './foilPrototype'
import './foilPrototype.css'

function writeUrlParams(card: FoilCardKey, pin: FoilPinKey): void {
  const url = new URL(window.location.href)
  url.searchParams.set(FOIL_CARD_PARAM, card)
  url.searchParams.set(FOIL_PIN_PARAM, pin)
  window.history.replaceState(window.history.state, '', url)
}

export function FoilPrototypeBar() {
  const [card, setCard] = useState<FoilCardKey>(() => readFoilParams().card)
  const [pin, setPin] = useState<FoilPinKey>(() => readFoilParams().pin)

  const selectCard = useCallback(
    (next: FoilCardKey, updateUrl = true) => {
      setCard(next)
      applyFoilCardAttribute(next)
      if (updateUrl) writeUrlParams(next, pin)
    },
    [pin],
  )

  const selectPin = useCallback(
    (next: FoilPinKey, updateUrl = true) => {
      setPin(next)
      setFoilPin(next)
      if (updateUrl) writeUrlParams(card, next)
    },
    [card],
  )

  const stepCard = useCallback(
    (delta: number) => {
      const index = foilCardVariants.findIndex((variant) => variant.key === card)
      const next = foilCardVariants[(index + delta + foilCardVariants.length) % foilCardVariants.length]
      selectCard(next.key)
    },
    [card, selectCard],
  )

  const stepPin = useCallback(
    (delta: number) => {
      const index = foilPinVariants.findIndex((variant) => variant.key === pin)
      const next = foilPinVariants[(index + delta + foilPinVariants.length) % foilPinVariants.length]
      selectPin(next.key)
    },
    [pin, selectPin],
  )

  // Keep DOM attribute and pin canvas state in sync with current selections.
  useEffect(() => {
    applyFoilCardAttribute(card)
    return () => applyFoilCardAttribute('0')
  }, [card])

  useEffect(() => {
    setFoilPin(pin)
    return () => setFoilPin('0')
  }, [pin])

  // Pointer hover tracking only while Card variant 8 is active.
  useEffect(() => {
    if (card !== '8') return
    return startFoilHoverTracking()
  }, [card])

  // Keyboard shortcuts: [ / ] for score card variants, { / } for pin/cluster looks.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, [contenteditable]')) return
      if (event.key === '[') {
        event.preventDefault()
        stepCard(-1)
      } else if (event.key === ']') {
        event.preventDefault()
        stepCard(1)
      } else if (event.key === '{') {
        event.preventDefault()
        stepPin(-1)
      } else if (event.key === '}') {
        event.preventDefault()
        stepPin(1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [stepCard, stepPin])

  // Sync if URL changes via browser navigation.
  useEffect(() => {
    const onPopState = () => {
      const next = readFoilParams()
      setCard(next.card)
      setPin(next.pin)
      applyFoilCardAttribute(next.card)
      setFoilPin(next.pin)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const cardVariant = foilCardVariants.find((variant) => variant.key === card) ?? foilCardVariants[0]
  const pinVariant = foilPinVariants.find((variant) => variant.key === pin) ?? foilPinVariants[0]

  return (
    <aside className="foil-proto-bar" aria-label="Holographic foil prototype switcher">
      <div className="foil-proto-bar__group">
        <button
          type="button"
          className="foil-proto-bar__btn"
          aria-label="Previous score card foil variant"
          onClick={() => stepCard(-1)}
        >
          ‹
        </button>
        <span className="foil-proto-bar__label" title={`Card ${cardVariant.key}: ${cardVariant.name}`}>
          <span className="foil-proto-bar__tag">Card</span>{' '}
          <strong className="foil-proto-bar__key">{cardVariant.key}</strong>
          <span className="foil-proto-bar__sep">·</span>
          <span className="foil-proto-bar__name foil-proto-bar__name--full">{cardVariant.name}</span>
          <span className="foil-proto-bar__name foil-proto-bar__name--short">{cardVariant.shortName}</span>
        </span>
        <kbd className="foil-proto-bar__kbd">[ ]</kbd>
        <button
          type="button"
          className="foil-proto-bar__btn"
          aria-label="Next score card foil variant"
          onClick={() => stepCard(1)}
        >
          ›
        </button>
      </div>
      <span className="foil-proto-bar__divider" aria-hidden="true" />
      <div className="foil-proto-bar__group">
        <button
          type="button"
          className="foil-proto-bar__btn"
          aria-label="Previous pin foil look"
          onClick={() => stepPin(-1)}
        >
          ‹
        </button>
        <span className="foil-proto-bar__label" title={`Pin ${pinVariant.key}: ${pinVariant.name}`}>
          <span className="foil-proto-bar__tag">Pin</span>{' '}
          <strong className="foil-proto-bar__key">{pinVariant.key}</strong>
          <span className="foil-proto-bar__sep">·</span>
          <span className="foil-proto-bar__name foil-proto-bar__name--full">{pinVariant.name}</span>
          <span className="foil-proto-bar__name foil-proto-bar__name--short">{pinVariant.shortName}</span>
        </span>
        <kbd className="foil-proto-bar__kbd">{'{ }'}</kbd>
        <button
          type="button"
          className="foil-proto-bar__btn"
          aria-label="Next pin foil look"
          onClick={() => stepPin(1)}
        >
          ›
        </button>
      </div>
    </aside>
  )
}
