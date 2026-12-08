import { useRef, type CSSProperties, type ReactNode } from 'react'
import { useSlidingThumb } from '../motion/useSlidingThumb'

/**
 * A pill of choices, one pressed (a team's half, or a play filter): the pressed one lit by a thumb in the on
 * gradient that slides to the next one picked. `picked` is what's picked, so the thumb moves when it does.
 */
export function TeamSelector({ picked, label, className, children }: {
  picked: unknown
  label?: string
  className?: string
  children: ReactNode
}) {
  const group = useRef<HTMLDivElement>(null)
  const thumb = useSlidingThumb(group, 'button[aria-pressed="true"]', picked)
  return (
    <div ref={group} className={`game-details-team-selector${className ? ` ${className}` : ''}`} role="group" aria-label={label}
      data-thumb={thumb ? '' : undefined}>
      {thumb && (
        <span className="game-details-team-selector-thumb" aria-hidden="true"
          style={{ '--thumb-left': `${thumb.left}px`, '--thumb-width': `${thumb.width}px` } as CSSProperties} />
      )}
      {children}
    </div>
  )
}
