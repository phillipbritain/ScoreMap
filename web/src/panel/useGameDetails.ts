import { useEffect, useState } from 'react'
import type { Game } from '../games/game'
import { detailsRequest, type EventReference } from './eventReference'
import type { GameDetails } from './gameDetails'

const refreshInterval = 20_000

/**
 * The selected game's details, looked up where `reference` says it lives, and refreshed while the
 * details are open for a Live game or the Watch tab is open for a Final game on the live board.
 */
export function useGameDetails(game: Game, reference: EventReference, enabled: boolean, showingWatch = false) {
  const { status } = game
  const { key, url, body, watchRefreshesFinal } = detailsRequest(game, reference)
  const refreshWhileOpen = status === 'Live' || (status === 'Final' && showingWatch && watchRefreshesFinal)
  const [result, setResult] = useState<{ key: string; data: GameDetails | null; failed: boolean } | null>(null)

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>

    async function refresh() {
      try {
        const response = await fetch(url, body === null
          ? { signal: controller.signal }
          : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: controller.signal })
        if (!response.ok) throw new Error('Game details request failed')
        const data: GameDetails = await response.json()
        if (!controller.signal.aborted) setResult({ key, data, failed: false })
      } catch {
        if (!controller.signal.aborted) {
          setResult((before) => ({ key, data: before?.key === key ? before.data : null, failed: true }))
        }
      } finally {
        if (!controller.signal.aborted && refreshWhileOpen) timer = setTimeout(() => void refresh(), refreshInterval)
      }
    }

    void refresh()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [enabled, key, url, status, body, refreshWhileOpen])

  const shown = result?.key === key ? result : null
  return { data: shown?.data ?? null, failed: shown?.failed ?? false }
}
