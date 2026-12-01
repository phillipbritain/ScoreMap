import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Game } from './game'
import { focusGameNavigation } from './gameFocus'

interface GameSelection {
  gameId: string | null
  onChange: (gameId: string | null) => void
}

/** Current selection and the keyboard's journey into and back from the event panel. */
export function useGameSelection(games: readonly Game[], selection?: GameSelection) {
  const [localGameId, setLocalGameId] = useState<string | null>(null)
  const selectedGameId = selection ? selection.gameId : localGameId
  const setSelectedGameId = selection?.onChange ?? setLocalGameId
  const panel = useRef<HTMLElement>(null)
  const origin = useRef<HTMLElement | null>(null)
  const focusPanel = useRef(false)
  const focused = useRef<HTMLElement | null>(null)
  const selectedGame = games.find((game) => game.id === selectedGameId) ?? null
  // Forget a hidden/removed selection so it cannot reopen if the game returns.
  if (localGameId !== null && (selection || !selectedGame)) setLocalGameId(null)

  useEffect(() => {
    const remember = (event: FocusEvent) => {
      const target = event.target
      focused.current = target instanceof HTMLElement && (target.closest('[data-game-id]') || panel.current?.contains(target))
        ? target : null
    }
    document.addEventListener('focusin', remember)
    return () => document.removeEventListener('focusin', remember)
  }, [])

  const returnFocus = useCallback(() => {
    const source = origin.current
    if (source?.isConnected && !source.closest('[inert]') && source.checkVisibility({ visibilityProperty: true })) source.focus({ preventScroll: true })
    else focusGameNavigation()
    origin.current = null
  }, [])

  useLayoutEffect(() => {
    if (selectedGame && focusPanel.current) {
      panel.current?.querySelector<HTMLElement>('.event-panel__close')?.focus({ preventScroll: true })
      focusPanel.current = false
    } else if (focused.current && !focused.current.isConnected && document.activeElement === document.body) {
      // A filter or a feed removal detached the focused panel or control.
      returnFocus()
    }
  })

  const selectGame = useCallback((gameId: string) => {
    const active = document.activeElement
    const activeForGame = active instanceof HTMLElement && active.dataset.gameId === gameId ? active : null
    const keyboard = activeForGame !== null && activeForGame.matches(':focus-visible')
    origin.current = activeForGame ?? document.querySelector<HTMLElement>(`.score-card[data-game-id="${CSS.escape(gameId)}"]`)
    focusPanel.current = keyboard
    setSelectedGameId(gameId)
    if (keyboard && gameId === selectedGameId) {
      panel.current?.querySelector<HTMLElement>('.event-panel__close')?.focus({ preventScroll: true })
      focusPanel.current = false
    }
  }, [selectedGameId, setSelectedGameId])

  const closeGame = useCallback(({ restoreFocus = true } = {}) => {
    setSelectedGameId(null)
    if (restoreFocus) returnFocus()
    else origin.current = null
  }, [returnFocus, setSelectedGameId])

  const opener = useCallback(() => origin.current, [])

  return { selectedGame, panel, selectGame, closeGame, opener }
}
