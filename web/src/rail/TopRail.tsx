import { useCallback, useRef, useState, type ReactNode } from 'react'
import { RailButton } from './Rail'
import { glassMenuLeaveDuration } from './glassMenu'
import { nextPopover, type PopoverEvent } from './railPopover'
import { useRailPopover } from './RailPopoverHost'

/** The top rail's popover: Scenario (the scenario controls). */
export type TopRailPopover = 'scenario'

interface TopRailProps {
  /**
   * The scenario controls, which the Scenario button opens in a popover; with none (on the deployed
   * site, or during the welcome tour) there's no Scenario button.
   */
  scenarioControls?: ReactNode
}

const isGlass = () => true
const leaveDuration = () => glassMenuLeaveDuration

/**
 * The top rail (local runs only): the local-run tools' button at the top left of the globe, as the
 * rail's are, so the rail itself keeps to the live site's buttons. Scenario opens a glass menu over its
 * button, growing out of it (see useRailPopover), closed as the rail's are: by its button, Escape, focus
 * leaving, or a click away from it. A pick that's done with its popover ([data-closes-popover]) closes it
 * too. With no button, it isn't drawn.
 */
export function TopRail({ scenarioControls }: TopRailProps) {
  const [chosen, setOpen] = useState<TopRailPopover | null>(null)
  // A popover closes if what it holds goes (the welcome tour starting).
  const open = chosen === 'scenario' && !scenarioControls ? null : chosen
  const topRail = useRef<HTMLDivElement>(null)
  const popoverEvent = (event: PopoverEvent<TopRailPopover>) => setOpen((current) => nextPopover(current, event))
  const onDismiss = useCallback((reason: 'escape' | 'outside' | 'blur') => {
    setOpen((current) => (reason === 'blur' ? null : nextPopover(current, reason)))
  }, [])

  const { shown, leaving, onRailKeyDown, renderPopover } = useRailPopover({
    open,
    rail: topRail,
    activeButton: open,
    glassButton: 'scenario',
    isGlass,
    leaveDuration,
    onDismiss,
  })

  if (!scenarioControls) return null

  return (
    <div ref={topRail} className="top-rail" onKeyDown={onRailKeyDown}>
      <div className={`rail__group top-rail__group${shown && !leaving ? ' rail__group--under' : ''}`}>
        <div className="top-rail__item">
          <RailButton label="Scenario" popover="scenario" open={open} tooltipSide="below" onClick={() => popoverEvent({ press: 'scenario' })} />
        </div>
      </div>
      {shown === 'scenario' &&
        renderPopover({
          id: 'top-rail-popover',
          className: `rail__popover top-rail__popover rail__popover--glass rail__popover--scenario${leaving ? ' rail__popover--leaving' : ''}`,
          label: 'Scenario',
          closeOnPick: true,
          children: scenarioControls,
        })}
    </div>
  )
}
