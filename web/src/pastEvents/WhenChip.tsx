import { useRef } from 'react'
import { moveByArrows } from '../menus/arrowKeys'
import { useDropMenu } from '../menus/useDropMenu'
import { addDays, dayName, isDay } from './pastEvents'
import type { PastEvents } from './usePastEvents'

/** How many days the When chip's menu lists, today among them; earlier ones are picked from a calendar. */
const recentDays = 7

interface WhenChipProps {
  past: Pick<PastEvents, 'showing' | 'day' | 'today'>
  /** Shows Past events for a day. */
  onPick: (day: string) => void
  /** Goes back to live: the running game board. */
  onLive: () => void
  /** Over the globe, in the rail's glass. */
  glass?: boolean
}

/**
 * The When chip: what the globe and the events list show, live ("● Live") or a day of Past events
 * ("Sun, Aug 2"), opening a menu to pick: Live now, today and the days of the week before it, and Another
 * day…, from the browser's calendar. Over the globe's top in globe view, at the head of the list in split.
 */
export function WhenChip({ past, onPick, onLive, glass = false }: WhenChipProps) {
  const { open, setOpen, close, box, button, menu } = useDropMenu()
  const calendar = useRef<HTMLInputElement>(null)
  const pick = (day: string) => {
    close()
    onPick(day > past.today ? past.today : day)
  }
  const label = !past.showing ? null : past.day === past.today ? 'Today, Final' : dayName(past.day ?? past.today)
  return (
    <div ref={box} className="when-chip">
      <button
        ref={button}
        type="button"
        className={['when-chip__button', glass && 'when-chip__button--glass', past.showing && 'when-chip__button--past'].filter(Boolean).join(' ')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label ?? 'Live'}: pick live or a day of Past events`}
        data-tooltip="Live or a day of Past events"
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (open && menu.current && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) moveByArrows(event.nativeEvent, menu.current)
        }}
      >
        {label ?? (
          <>
            <span className="live-dot" aria-hidden="true" />
            Live
          </>
        )}
        <span className="when-chip__caret" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div ref={menu} className="drop-menu" role="menu" aria-label="When" onKeyDown={(event) => moveByArrows(event.nativeEvent, event.currentTarget)}>
          <button
            type="button"
            role="menuitemradio"
            aria-checked={!past.showing}
            className="drop-menu__item"
            onClick={() => {
              close()
              if (past.showing) onLive()
            }}
          >
            <span className="live-dot" aria-hidden="true" />
            Live now
          </button>
          <div className="drop-menu__heading" role="presentation">Past events</div>
          {Array.from({ length: recentDays }, (_, back) => addDays(past.today, -back)).map((day, back) => (
            <button key={day} type="button" role="menuitemradio" aria-checked={past.showing && past.day === day} className="drop-menu__item" onClick={() => pick(day)}>
              {back === 0 ? 'Today (Final so far)' : back === 1 ? 'Yesterday' : dayName(day)}
            </button>
          ))}
          <button
            type="button"
            role="menuitem"
            className="drop-menu__item drop-menu__item--other"
            onClick={() => {
              const input = calendar.current
              if (!input) return
              if (input.showPicker) input.showPicker()
              else input.focus()
            }}
          >
            <svg className="drop-menu__glyph" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            Another day…
          </button>
        </div>
      )}
      {/* The browser's calendar behind Another day…, out of sight and out of the menu's arrow keys. */}
      <input
        ref={calendar}
        type="date"
        className="when-chip__calendar"
        tabIndex={-1}
        aria-hidden="true"
        value={past.day ?? ''}
        max={past.today}
        onChange={(event) => isDay(event.target.value) && pick(event.target.value)}
      />
    </div>
  )
}
