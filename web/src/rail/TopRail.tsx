import { useRef, useState, type ReactNode } from 'react'
import { EscapeLayerParentContext, useEscapeLayer } from '../keyboard/useEscapeLayer'
import { focusFirst, moveByArrows } from '../menus/arrowKeys'
import { useClickAway } from '../menus/clickAway'
import { useLeaving } from '../motion/useLeaving'
import { RailButton } from './Rail'
import { glassMenuLeaveDuration } from './glassMenu'
import { nextPopover, type PopoverEvent } from './railControls'
import { useGlassMenu } from './useGlassMenu'

/** The top rail's popover: Scenario (the scenario controls). */
export type TopRailPopover = 'scenario'

interface TopRailProps {
  /**
   * The scenario controls, which the Scenario button opens in a popover; with none (on the deployed
   * site, or during the welcome tour) there's no Scenario button.
   */
  scenarioControls?: ReactNode
}

/**
 * The top rail (local runs only): the local-run tools' button at the top left of the globe, as the
 * rail's are, so the rail itself keeps to the live site's buttons. Scenario opens a glass menu over its
 * button, growing out of it (see useGlassMenu), closed as the rail's are: by its button, Escape, focus
 * leaving, or a click away from it. A pick that's done with its popover ([data-closes-popover]) closes it
 * too. With no button, it isn't drawn.
 */
export function TopRail({ scenarioControls }: TopRailProps) {
  const [chosen, setOpen] = useState<TopRailPopover | null>(null)
  // A popover closes if what it holds goes (the welcome tour starting).
  const open = chosen === 'scenario' && !scenarioControls ? null : chosen
  // Scenario is a glass menu, which stays until its glass is back in its button.
  const { shown, leaving, key: popoverKey } = useLeaving(open, glassMenuLeaveDuration)
  const topRail = useRef<HTMLDivElement>(null)
  const popover = useRef<HTMLDivElement>(null)
  // The popover shown, leaving too, for its glass's morph.
  const shownPopover = useRef<HTMLDivElement>(null)
  useGlassMenu({ menu: shownPopover, rail: topRail, button: 'scenario', active: shown !== null, leaving, openedAs: popoverKey })
  const popoverEvent = (event: PopoverEvent<TopRailPopover>) => setOpen((current) => nextPopover(current, event))

  const layerId = useEscapeLayer({
    open: open !== null,
    layerKey: open ?? undefined,
    close: () => setOpen((current) => nextPopover(current, 'escape')),
    opener: () => (open ? topRail.current?.querySelector<HTMLElement>(`[data-popover-button="${open}"]`) ?? null : null),
    container: () => popover.current,
  })
  useClickAway(
    open !== null,
    (target) => !!popover.current?.contains(target) || !!target.closest('[data-popover-button]'),
    () => setOpen((current) => nextPopover(current, 'outside')),
  )

  if (!scenarioControls) return null

  // A popover, a glass menu over its button (see .top-rail__popover), beside the row of buttons rather
  // than in it, so the buttons' group can fade under it on its own.
  const popoverOf = (name: TopRailPopover, content: ReactNode) =>
    shown === name && (
      <div
        key={popoverKey}
        ref={(element) => {
          shownPopover.current = element
          popover.current = leaving ? null : element
        }}
        id={leaving ? undefined : 'top-rail-popover'}
        className={`rail__popover top-rail__popover rail__popover--glass rail__popover--${name}${leaving ? ' rail__popover--leaving' : ''}`}
        role="dialog"
        aria-label="Scenario"
        aria-hidden={leaving || undefined}
        inert={leaving}
        onKeyDown={(event) => moveByArrows(event.nativeEvent, event.currentTarget)}
        onBlur={(event) => {
          if (!open) return
          const next = event.relatedTarget
          if (!(next instanceof Node)) return
          if (event.currentTarget.contains(next)) return
          if (next instanceof Element && next.closest(`[data-popover-button="${open}"]`)) return
          setOpen(null)
        }}
        onClick={(event) => {
          if ((event.target as Element).closest('[data-closes-popover]')) setOpen(null)
        }}
      >
        <div className="rail__popover-glass" aria-hidden="true" />
        <EscapeLayerParentContext.Provider value={layerId}>{content}</EscapeLayerParentContext.Provider>
      </div>
    )

  return (
    <div
      ref={topRail}
      className="top-rail"
      onKeyDown={(event) => {
        const key = event.key
        const onItsButton = open && (event.target as Element).closest(`[data-popover-button="${open}"]`)
        if (onItsButton && popover.current && (key === 'ArrowDown' || key === 'ArrowUp')) moveByArrows(event.nativeEvent, popover.current)
        if (onItsButton && popover.current && key === 'Tab' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
          event.preventDefault()
          focusFirst(popover.current)
        }
      }}
    >
      <div className={`rail__group top-rail__group${shown && !leaving ? ' rail__group--under' : ''}`}>
        <div className="top-rail__item">
          <RailButton label="Scenario" popover="scenario" open={open} tooltipSide="below" onClick={() => popoverEvent({ press: 'scenario' })} />
        </div>
      </div>
      {popoverOf('scenario', scenarioControls)}
    </div>
  )
}
