// PROTOTYPE, throwaway: one rail button with two icons, the one showing lit (see splitVariant).
import { Fragment, useState, type ReactNode } from 'react'
import { RailIcon } from '../railIcons'
import type { SplitVariant } from './splitVariant'

export type SplitHalf = {
  name: string
  /** Its tooltip and name, when it differs from its name (Past events' day). */
  label?: string
  icon: ReactNode
  lit: boolean
  /** How it's lit: fire's yellow-orange-red, or the app's purple-blue on gradient; red without one. */
  tone?: 'fire' | 'on'
  onClick: () => void
  /** Feed's menu grows out of the half carrying it (see useGlassMenu). */
  popover?: string
  open?: string | null
  under?: boolean
}

/**
 * Both halves of a choice in one button, each half its own target. In E each half is a triangle of the
 * square, its icon in its corner, so the one under the pointer lights as it's hovered.
 */
export function SplitButton({
  variant,
  halves,
  disabled,
  inert,
}: {
  variant: Exclude<SplitVariant, 'A'>
  halves: [SplitHalf, SplitHalf]
  disabled?: boolean
  inert?: boolean
}) {
  const className = `rail__button split split--${variant}`
  // The half just picked, lit at once: the app's own change (Top Events refilters the globe) takes a
  // frame or more, so it's handed on after the lit icon has painted.
  const [picked, setPicked] = useState<number | null>(null)
  const [pickedFrom, setPickedFrom] = useState(halves)
  if (pickedFrom !== halves && picked !== null && halves[picked].lit) {
    setPickedFrom(halves)
    setPicked(null)
  }
  const litOf = (index: number) => (picked === null ? halves[index].lit : picked === index)
  return (
    <div className={className} role="group" inert={inert}>
      <svg className="split__defs" aria-hidden="true">
        <defs>
          <linearGradient id="split-fire" x1="0" y1="1" x2="0.3" y2="0">
            <stop offset="0%" stopColor="#ffd23f" />
            <stop offset="50%" stopColor="#ff7a18" />
            <stop offset="100%" stopColor="#ff2d1a" />
          </linearGradient>
          <linearGradient id="split-on" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" className="split__on-start" />
            <stop offset="42%" className="split__on-middle" />
            <stop offset="100%" className="split__on-end" />
          </linearGradient>
        </defs>
      </svg>
      {halves.map((half, index) => (
        <Fragment key={half.name}>
          {index === 1 && <span className="split__separator" aria-hidden="true" />}
          <button
            type="button"
            className={['split__half', litOf(index) && 'split__half--lit', half.tone && `split__half--${half.tone}`, half.under && 'rail__button--under'].filter(Boolean).join(' ')}
            aria-label={half.label ?? half.name}
            aria-pressed={half.popover ? undefined : litOf(index)}
            data-tooltip={half.label ?? half.name}
            data-tooltip-side="left"
            disabled={disabled}
            data-popover-button={half.popover}
            aria-haspopup={half.popover ? 'dialog' : undefined}
            aria-expanded={half.popover ? half.open === half.popover : undefined}
            onClick={() => {
              if (half.popover || litOf(index)) return half.onClick()
              setPicked(index)
              requestAnimationFrame(() => setTimeout(half.onClick))
            }}
          >
            <RailIcon className="split__icon">{half.icon}</RailIcon>
          </button>
        </Fragment>
      ))}
    </div>
  )
}

/** Live: a video camera (Lucide's "video"). */
export function LiveIcon() {
  return (
    <>
      <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
      <rect x="2" y="6" width="14" height="12" rx="2" />
    </>
  )
}

/** Past events: a calendar (Lucide's "calendar"). */
export function CalendarIcon() {
  return (
    <>
      <path d="M8 2v4M16 2v4" />
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M3 10h18" />
    </>
  )
}
