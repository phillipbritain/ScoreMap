import { useEffect, useRef, useState } from 'react'
import { eventLinkId, eventShareTitle, sharedEventAddress } from '../games/eventLink'
import type { Game } from '../games/game'
import { RailIcon } from '../rail/railIcons'

export function ShareEventButton({ game, demo }: { game: Game; demo: boolean }) {
  const [note, setNote] = useState('')
  const timer = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function share() {
    const url = sharedEventAddress(window.location.href, eventLinkId(game), demo)
    const data = { title: eventShareTitle(game), url }
    if (navigator.share && navigator.canShare?.(data) !== false) {
      try {
        await navigator.share(data)
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setNote('Link copied')
    } catch {
      setNote('Couldn’t copy link')
    }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setNote(''), 2200)
  }

  return (
    <div className="event-panel__share">
      <button type="button" className="event-panel__action" aria-label="Share" data-tooltip="Share" onClick={() => void share()}>
        <RailIcon className="event-panel__action-icon">
          <path d="M12 15V3m-4 4 4-4 4 4M8 10H5v11h14V10h-3" />
        </RailIcon>
      </button>
      <span className="event-panel__share-note" role="status">{note}</span>
    </div>
  )
}
