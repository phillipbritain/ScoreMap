import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import type { Game } from '../games/game'
import { useSlidingThumb } from '../motion/useSlidingThumb'
import { DetailsMessage, EventTab } from './EventTabs'
import { watchTab, type GameDetails, type GameDetailTab } from './gameDetails'
import { useHeaderCollapse } from './useHeaderCollapse'
import './gameDetailsPanel.css'

export function GameDetailsPanel({
  game,
  details,
  failed,
  locked = false,
  onVideosVisibility,
  initialTab,
  onTabChange,
  header,
  band,
  headerMeasureKey = '',
}: {
  game: Game
  initialTab?: string
  onTabChange?: (tab: string) => void
  details: GameDetails | null
  failed: boolean
  /** Whether its tabs can't be used yet, as in the welcome tour before Event details. */
  locked?: boolean
  /** Whether the Watch tab is showing, so its highlights can be refreshed. */
  onVideosVisibility?: (visible: boolean) => void
  /** The event panel's top header, rendered sticky inside the scroll container so it collapses on scroll. */
  header?: ReactNode
  /** Optional sport-specific band (e.g. a fight card) sitting between the header and tab content. */
  band?: ReactNode
  /** Changes when the header's expanded height might change without a resize. */
  headerMeasureKey?: string
}) {
  const tabs = details?.tabs.length ? details.tabs : [watchTab]
  const gamePage = tabs.some((tab) => tab.kind === 'Gamecast' || tab.kind === 'Summary')

  const [selected, setSelected] = useState<string | null>(() => initialTab ?? null)
  const tabList = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const id = useId()
  const active: GameDetailTab | null = details
    ? (tabs.find((tab) => tab.label === selected) ?? tabs[0])
    : (selected === watchTab.label ? watchTab : null)
  // The open tab's line, sliding from tab to tab.
  const thumb = useSlidingThumb(tabList, 'button[aria-selected="true"]', `${active?.label ?? ''} ${tabs.map((tab) => tab.label).join()}`)
  const showingWatch = active?.kind === 'Watch' && !locked
  useEffect(() => onVideosVisibility?.(showingWatch), [onVideosVisibility, showingWatch])

  useHeaderCollapse({
    enabled: Boolean(header),
    hostRef,
    scrollRef,
    headerRef,
    resetKey: `${game.id}:${active?.label ?? 'loading'}`,
    measureKey: `${game.id}:${headerMeasureKey}`,
  })

  function selectTab(tab: GameDetailTab) {
    setSelected(tab.label)
    onTabChange?.(tab.label)
  }

  function moveFocus(event: KeyboardEvent, index: number) {
    let next: number
    switch (event.key) {
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break
      case 'ArrowRight': next = (index + 1) % tabs.length; break
      case 'Home': next = 0; break
      case 'End': next = tabs.length - 1; break
      default: return
    }
    event.preventDefault()
    event.stopPropagation()
    selectTab(tabs[next])
    tabList.current?.querySelectorAll('button')[next]?.focus()
  }

  const pane = (
    <div key={active?.label ?? 'loading'} className={gamePage ? 'game-details-pane event-tabs-pane' : 'game-details-pane'}
      data-panel-scroll data-tab={active?.label} role="tabpanel" tabIndex={0}
      id={`${id}-pane`} aria-labelledby={active ? `${id}-tab-${active.label}` : undefined}>
      {active
        ? <EventTab tab={active} game={game} details={details} failed={failed} />
        : <DetailsMessage details={details} failed={failed}>No details available.</DetailsMessage>}
    </div>
  )

  return (
    <div ref={hostRef} className={header ? 'game-details game-details--with-header' : 'game-details'}>
      <div className="game-details-tab-bar" inert={locked}>
        <div ref={tabList} className={gamePage ? 'game-details-tabs event-tabs-tabs' : 'game-details-tabs'} role="tablist" aria-label="Event details"
          data-thumb={thumb ? '' : undefined}>
          {thumb && (
            <span className="game-details-tab-thumb" aria-hidden="true"
              style={{ '--thumb-left': `${thumb.left}px`, '--thumb-width': `${thumb.width}px` } as CSSProperties} />
          )}
          {tabs.map((tab, index) => {
            const isSelected = tab.label === active?.label
            return (
              <button key={tab.label} id={`${id}-tab-${tab.label}`} type="button" role="tab"
                aria-selected={isSelected} aria-controls={`${id}-pane`} tabIndex={isSelected || (!active && index === 0) ? 0 : -1}
                onClick={(event) => {
                  selectTab(tab)
                  // A bar of many tabs scrolls: the one picked comes into view.
                  event.currentTarget.scrollIntoView({ inline: 'nearest', block: 'nearest' })
                }} onKeyDown={(event) => moveFocus(event, index)}>
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>
      <div className="game-details-reveal">
        <div className="game-details-reveal-inner">
          {header
            ? (
                <div ref={scrollRef} className="game-details-scroll">
                  <div className="event-panel__header-sticky">
                    <div ref={headerRef} className="event-panel__header-sticky-inner">
                      {header}
                    </div>
                  </div>
                  <div className="event-panel__header-spacer" aria-hidden="true" />
                  {band}
                  {pane}
                </div>
              )
            : pane}
        </div>
      </div>
    </div>
  )
}
