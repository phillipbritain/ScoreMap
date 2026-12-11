import { useCallback, useRef, type CSSProperties, type FocusEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { trapTab } from '../keyboard/focusTrap'
import { EscapeLayerParentContext, useEscapeLayer } from '../keyboard/useEscapeLayer'
import { focusFirst, moveByArrows } from '../menus/arrowKeys'
import { useClickAway } from '../menus/clickAway'
import { useLeaving } from '../motion/useLeaving'
import { useGlassMenu } from './useGlassMenu'

export interface UseRailPopoverOptions<P extends string> {
  /** Currently open popover, or null when closed. */
  open: P | null
  /** Container holding the rail buttons and the popover. */
  rail: RefObject<HTMLDivElement | null>
  /** Value of `[data-popover-button]` that owns the open popover (for Escape focus return, Arrow/Tab entry, and blur). */
  activeButton: string | null
  /** Value of `[data-popover-button]` that a glass menu morphs from and back into. */
  glassButton: string
  /** Whether a given popover is a glass menu. */
  isGlass: (popover: P) => boolean
  /** Leave animation duration in ms for a closing popover. */
  leaveDuration: (popover: P) => number
  /** Whether a popover behaves as a modal dialog (traps Tab, stays open on blur). */
  isModal?: (popover: P) => boolean
  /** Vertical offset in pixels when a desktop glass menu sits level with its button. */
  placedAt?: number
  /** Called on Escape, click-away, or blur dismissal. */
  onDismiss: (reason: 'escape' | 'outside' | 'blur') => void
}

export interface RailPopoverShellProps {
  id: string
  className: string
  style?: CSSProperties
  label: string
  /** Whether clicks on `[data-closes-popover]` descendants dismiss the popover. */
  closeOnPick?: boolean
  children: ReactNode
}

/**
 * Shared popover lifecycle and interaction shell for both `Rail` and `TopRail`: leaving transitions,
 * glass menu morphing, Escape-stack registration, click-away, Arrow/Tab entry from the button, and
 * blur dismissal.
 */
export function useRailPopover<P extends string>({
  open,
  rail,
  activeButton,
  glassButton,
  isGlass,
  leaveDuration,
  isModal,
  placedAt = 0,
  onDismiss,
}: UseRailPopoverOptions<P>) {
  const { shown, leaving, key: popoverKey } = useLeaving(open, leaveDuration)
  const glass = shown !== null && isGlass(shown)
  const modalOpen = open !== null && Boolean(isModal?.(open))
  const modalShown = shown !== null && Boolean(isModal?.(shown))

  const popover = useRef<HTMLDivElement>(null)
  // The popover shown, leaving too, for its glass's morph.
  const shownPopover = useRef<HTMLDivElement>(null)

  useGlassMenu({
    menu: shownPopover,
    rail,
    button: glassButton,
    active: glass,
    leaving,
    openedAs: popoverKey,
    placedAt,
  })

  const layerId = useEscapeLayer({
    open: open !== null,
    layerKey: open ?? undefined,
    close: () => onDismiss('escape'),
    opener: () => (activeButton ? rail.current?.querySelector<HTMLElement>(`[data-popover-button="${activeButton}"]`) ?? null : null),
    container: () => popover.current,
  })

  // A popover's button isn't away from it: its own press opens or closes it.
  useClickAway(
    open !== null,
    (target) => !!popover.current?.contains(target) || !!target.closest('[data-popover-button]'),
    () => onDismiss('outside'),
  )

  /** Handles ArrowDown/ArrowUp and Tab pressed on the open popover's button to move focus into the popover. */
  const onRailKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const key = event.key
      const onItsButton = activeButton && (event.target as Element).closest(`[data-popover-button="${activeButton}"]`)
      if (onItsButton && popover.current && (key === 'ArrowDown' || key === 'ArrowUp')) moveByArrows(event.nativeEvent, popover.current)
      if (onItsButton && popover.current && key === 'Tab' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault()
        focusFirst(popover.current)
      }
    },
    [activeButton],
  )

  /** Closes a non-modal popover when keyboard focus leaves its button for something outside the popover and `[data-keeps-popovers]`. */
  const onButtonsBlur = useCallback(
    (event: FocusEvent<HTMLDivElement>) => {
      if (!open || modalOpen || !activeButton) return
      if (!(event.target as Element).closest(`[data-popover-button="${activeButton}"]`)) return
      const next = event.relatedTarget
      if (!(next instanceof Node)) return
      if (popover.current?.contains(next)) return
      if (next instanceof Element && (next.closest(`[data-popover-button="${activeButton}"]`) || next.closest('[data-keeps-popovers]'))) return
      onDismiss('blur')
    },
    [open, modalOpen, activeButton, onDismiss],
  )

  /** Renders the popover surface with dual leaving refs, glass backdrop, keyboard navigation, and Escape context. */
  const renderPopover = ({ id, className, style, label, closeOnPick, children }: RailPopoverShellProps) =>
    shown && (
      <div
        key={popoverKey}
        ref={(element) => {
          shownPopover.current = element
          popover.current = leaving ? null : element
        }}
        id={leaving ? undefined : id}
        className={className}
        style={style}
        role="dialog"
        aria-modal={modalShown || undefined}
        aria-label={label}
        aria-hidden={leaving || undefined}
        inert={leaving}
        onKeyDown={(event) => {
          if (modalShown) trapTab(event.nativeEvent, event.currentTarget)
          else moveByArrows(event.nativeEvent, event.currentTarget)
        }}
        onBlur={(event) => {
          if (!open || modalOpen || !activeButton) return
          const next = event.relatedTarget
          if (!(next instanceof Node)) return
          if (event.currentTarget.contains(next)) return
          if (next instanceof Element && next.closest(`[data-popover-button="${activeButton}"]`)) return
          onDismiss('blur')
        }}
        onClick={
          closeOnPick
            ? (event) => {
                if ((event.target as Element).closest('[data-closes-popover]')) onDismiss('outside')
              }
            : undefined
        }
      >
        {glass && <div className="rail__popover-glass" aria-hidden="true" />}
        <EscapeLayerParentContext.Provider value={layerId}>{children}</EscapeLayerParentContext.Provider>
      </div>
    )

  return { shown, leaving, popover, onRailKeyDown, onButtonsBlur, renderPopover }
}
