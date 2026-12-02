import { useEffect, useRef, useState } from 'react'
import { eventLinkId, eventShareTitle, sharedEventAddress } from '../games/eventLink'
import type { Game } from '../games/game'
import { RailIcon } from '../rail/railIcons'

/** Try selection-based copying when the Clipboard API is missing or denied. */
function copySelection(url: string): boolean {
  const previousFocus = document.activeElement
  const field = document.createElement('textarea')
  field.value = url
  field.readOnly = true
  field.style.position = 'fixed'
  field.style.opacity = '0'
  document.body.append(field)
  try {
    field.focus({ preventScroll: true })
    field.select()
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    field.remove()
    if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true })
  }
}

export function ShareEventButton({ game, demo }: { game: Game; demo: boolean }) {
  const [copied, setCopied] = useState(false)
  const [manualLink, setManualLink] = useState('')
  const linkField = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!manualLink) return
    linkField.current?.focus({ preventScroll: true })
    linkField.current?.select()
  }, [manualLink])
  const timer = useRef<number>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function share() {
    if (manualLink) {
      setManualLink('')
      return
    }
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
    } catch {
      if (!copySelection(url)) {
        setCopied(false)
        setManualLink(url)
        return
      }
    }
    setCopied(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 2200)
  }

  return (
    <div className="event-panel__share">
      <button type="button" className="event-panel__action" aria-label="Share" data-tooltip="Share" onClick={() => void share()}>
        <RailIcon className="event-panel__action-icon">
          <path d="M12 15V3m-4 4 4-4 4 4M8 10H5v11h14V10h-3" />
        </RailIcon>
      </button>
      <span className="event-panel__share-note" role="status">{copied ? 'Link copied' : ''}</span>
      {manualLink && (
        <div className="event-panel__share-note event-panel__share-manual">
          <span>Copy this link</span>
          <input ref={linkField} aria-label="Event link" readOnly value={manualLink} />
        </div>
      )}
    </div>
  )
}
