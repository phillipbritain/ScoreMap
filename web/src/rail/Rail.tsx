import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Feedback } from '../feedback/Feedback'
import type { FeedbackContext } from '../feedback/feedbackForm'
import type { Camera } from '../globe/camera'
import type { ZoomSettings } from '../globe/zoomLevels'
import { ViewToggle } from '../eventsList/ViewToggle'
import { useLeaving } from '../motion/useLeaving'
import { pastDayLabel, type WhenPast } from '../pastEvents/pastEvents'
import { WhenChoices } from '../pastEvents/WhenChoices'
import { leaguesFilterGames, type League, type View, type ViewerSettings } from '../settings/viewerSettings'
import { touchPointer } from '../welcomeTour/welcomeTour'
import { Extra } from './Extra'
import { PhoneMenu } from './PhoneMenu'
import { FeedIcon, RailButtonIcon, RailIcon, type RailButtonName } from './railIcons'
import {
  activePopoverButton,
  canZoom,
  isGlassPopover,
  isModalPopover,
  isPhoneSubPanel,
  menuPress,
  nextPopover,
  phoneSlideDuration,
  popoverForLayout,
  popoverHasHeader,
  popoverLabel,
  popoverLeaveMs,
  railPopoverClassName,
  settingsPress,
  type PhoneSubPanel,
  type PopoverEvent,
  type RailPopover,
} from './railPopover'
import { useRailPopover } from './RailPopoverHost'
import { Settings } from './Settings'
import { TopEventsChoice } from './TopEventsChoice'
import { usePhoneRail } from './usePhoneRail'

interface RailProps {
  leagues: readonly League[]
  settings: ViewerSettings
  onChange: (settings: ViewerSettings) => void
  /** Where the globe's camera last settled, or null while the globe can't be moved yet (loading). */
  camera: Camera | null
  /** How far out and in the globe zooms, which the zoom buttons stop at. */
  zoomSettings: ZoomSettings
  onZoomIn: () => void
  onZoomOut: () => void
  /** Flies the camera back to the viewer's region, at the start zoom (see homeCamera). */
  onHome: () => void
  orbit?: { active: boolean; toggle: () => void }
  /**
   * Whether the welcome tour shows: only Settings, with only Extra's entries at its foot in reach, and
   * the Feedback panel can be used then, lifted above the tour (see .rail--touring); on a phone the Menu
   * button stays usable, with only Settings enabled in its list.
   */
  touring?: boolean
  /**
   * Past events (see usePastEvents): what the globe shows, live or a day, whether they can be picked yet
   * (not under the loading screen), and picking a day or going back to live.
   */
  pastEvents?: { past: WhenPast; ready: boolean; onPick: (day: string) => void; onLive: () => void }
  /** What the viewer is looking at, sent with their feedback (see Feedback). */
  feedbackContext: () => FeedbackContext
  /** Starts the welcome tour afresh, from Settings' Extra. */
  onTourAgain: () => void
  /** Installs ScoreMap as an app by the browser's own dialog, from Settings' Extra, or nothing where the browser hasn't offered (see offersInstall). */
  onInstall?: () => void
  /** Globe view / List view, the rail's last button on desktop and tablets (a phone has it on the globe instead), or none. */
  viewToggle?: { view: View; onChange: (view: View) => void }
}

/**
 * The rail: on desktop and tablets, a column of icon buttons at the top right of the globe, in two
 * groups: zoom in, zoom out and Home (only Home on a touchscreen); then Settings (the display, the
 * leagues, then Extra's entries), Feed, a menu of the When choices (live or a day of Past events), lit in
 * the on gradient while a day shows, and Top Events or My Leagues.
 * On a phone (640px wide or narrower, or landscape 500px tall or shorter), a single Menu button (with a
 * dot in the on gradient while a day of Past events shows) that opens a list of Home, Settings (Extra's entries at its foot), what shows and Top Events or My Leagues in a sheet,
 * opening panels in its place, each closed by its close button. The events list, beside or below the globe, is where events are found.
 */
export function Rail({
  leagues,
  settings,
  onChange,
  camera,
  zoomSettings,
  onZoomIn,
  onZoomOut,
  onHome,
  orbit,
  touring = false,
  pastEvents,
  feedbackContext,
  onTourAgain,
  onInstall,
  viewToggle,
}: RailProps) {
  const phone = usePhoneRail()
  // A touchscreen pinches to zoom, so the camera group only needs Home.
  const [touch] = useState(() => window.matchMedia(touchPointer).matches)
  const zoom = camera ? canZoom(camera, zoomSettings) : { in: false, out: false }
  const [rawOpen, setRawOpen] = useState<RailPopover | null>(null)
  const open = popoverForLayout(rawOpen, phone)
  // The Feedback panel's note, kept while it's closed, so Cancel or a click away keeps it for next time.
  const [feedbackDraft, setFeedbackDraft] = useState('')
  const rail = useRef<HTMLDivElement>(null)
  const [besideTop, setBesideTop] = useState(0)

  const closePopover = useCallback(() => setRawOpen(null), [])
  const popoverEvent = useCallback(
    (event: PopoverEvent) => setRawOpen((current) => nextPopover(popoverForLayout(current, phone), event)),
    [phone],
  )
  const onDismiss = useCallback(
    (reason: 'escape' | 'outside' | 'blur') => {
      if (reason === 'blur') closePopover()
      else popoverEvent(reason)
    },
    [closePopover, popoverEvent],
  )

  const isGlass = useCallback((p: RailPopover) => isGlassPopover(p, phone), [phone])
  const leaveDuration = useCallback((p: RailPopover) => popoverLeaveMs(p, phone), [phone])
  const activeButton = activePopoverButton(open, phone)

  const { shown, leaving, popover, onRailKeyDown, onButtonsBlur, renderPopover } = useRailPopover({
    open,
    rail,
    activeButton,
    glassButton: phone ? 'menu' : 'past',
    isGlass,
    leaveDuration,
    isModal: isModalPopover,
    placedAt: besideTop,
    onDismiss,
  })

  // On a phone, the drilled-in sub-panel slides in on top of the Menu list, the sheet keeping the list's
  // size, and out to the right on Back.
  const phoneSubPanel: PhoneSubPanel | null = phone && isPhoneSubPanel(shown) ? shown : null
  const { shown: shownSub, leaving: subLeaving, key: subKey } = useLeaving(phoneSubPanel, phoneSlideDuration)

  // A phone panel as wide or as tall as the screen reaches the top rail's corner, where the panel's
  // rounded corner would show the edge of the Scenario button: the top rail hides while it does. Its box
  // is taken from the popover's (it hangs from its top right), not its own, which slides in.
  useEffect(() => {
    const topRail = rail.current?.parentElement?.querySelector<HTMLElement>(':scope > .top-rail')
    const panel = phoneSubPanel && popover.current?.querySelector<HTMLElement>('.phone-sheet__panel:not(.phone-sheet__panel--leaving)')
    if (!topRail || !panel || !popover.current) return
    const sheet = popover.current
    const check = () => {
      const box = sheet.getBoundingClientRect()
      const corner = topRail.getBoundingClientRect()
      topRail.toggleAttribute('data-under-panel', box.right - panel.offsetWidth < corner.right && box.top < corner.bottom)
    }
    const observer = new ResizeObserver(check)
    observer.observe(panel)
    check()
    return () => {
      observer.disconnect()
      topRail.removeAttribute('data-under-panel')
    }
  }, [phoneSubPanel, popover])

  // Feed's popover (desktop/tablet) sits level with its button, its few choices beside it, rather
  // than with the rail's top.
  const beside = !phone && shown === 'past'
  useLayoutEffect(() => {
    const button = rail.current?.querySelector(`[data-popover-button="${shown}"]`)
    const area = rail.current?.parentElement
    if (!beside || !button || !rail.current || !area || !popover.current) return
    const railTop = rail.current.getBoundingClientRect().top
    const areaBox = area.getBoundingClientRect()
    const lowest = areaBox.bottom - (railTop - areaBox.top) - popover.current.offsetHeight - railTop
    setBesideTop(Math.max(0, Math.min(button.getBoundingClientRect().top - railTop, lowest)))
  }, [shown, beside, popover])

  const drillInto = (panel: PhoneSubPanel, fromKeyboard: boolean) => {
    setRawOpen(panel)
    if (fromKeyboard) {
      requestAnimationFrame(() => popover.current?.querySelector<HTMLElement>('.phone-sheet__panel .rail__popover-close')?.focus())
    }
  }

  const leaguesFiltered = leaguesFilterGames(settings, leagues)
  // Top Events, or the viewer's own leagues (My Leagues), from its button on the rail or its rows in the phone Menu.
  const setTopEvents = (topEventsOnly: boolean) => onChange({ ...settings, topEventsOnly })

  // The When choices, in the Past events menu or the phone's Past events panel: a pick closes it.
  const renderWhenChoices = () =>
    pastEvents && (
      <div className="more when-choices" role="menu" aria-label="Feed">
        <WhenChoices
          past={pastEvents.past}
          onPick={(day) => {
            closePopover()
            pastEvents.onPick(day)
          }}
          onLive={() => {
            closePopover()
            if (pastEvents.past.showing) pastEvents.onLive()
          }}
        />
      </div>
    )
  const pastDay = pastEvents ? pastDayLabel(pastEvents.past) : null

  // Extra's entries, at the foot of Settings.
  const renderExtra = () => (
    <Extra
      orbit={orbit && !touring && camera ? {
        active: orbit.active,
        toggle: (fromKeyboard) => {
          closePopover()
          orbit.toggle()
          if (fromKeyboard) rail.current?.querySelector<HTMLElement>(`[data-popover-button="${phone ? 'menu' : 'settings'}"]`)?.focus()
        },
      } : undefined}
      onInstall={
        onInstall &&
        (() => {
          closePopover()
          onInstall()
        })
      }
      onFeedback={() => popoverEvent({ press: 'feedback' })}
      onTourAgain={() => {
        closePopover()
        onTourAgain()
      }}
    />
  )

  const renderPanelContent = (panel: PhoneSubPanel) => {
    if (panel === 'past') return renderWhenChoices()
    if (panel === 'settings') {
      return <Settings leagues={leagues} settings={settings} onChange={onChange} extra={renderExtra()} touring={touring} />
    }
    return <Feedback context={feedbackContext} draft={feedbackDraft} onDraftChange={setFeedbackDraft} onClose={closePopover} />
  }

  const renderPhoneMenu = () => (
    <PhoneMenu
      touring={touring}
      canHome={Boolean(camera)}
      leaguesFiltered={leaguesFiltered}
      orbitOn={Boolean(orbit?.active)}
      topEvents={{ on: settings.topEventsOnly, set: setTopEvents }}
      pastEvents={pastEvents && { day: pastDay, ready: pastEvents.ready }}
      onHome={() => {
        closePopover()
        onHome()
      }}
      onOpen={drillInto}
    />
  )

  const renderPhoneSubPanel = (panel: PhoneSubPanel, isLeaving: boolean) => (
    <div
      key={subKey}
      className={`phone-sheet__panel${isLeaving ? ' phone-sheet__panel--leaving' : ''}`}
      // The glass closes from its box (see useGlassMenu).
      data-glass-shape={isLeaving ? undefined : ''}
      aria-hidden={isLeaving || undefined}
      inert={isLeaving}
    >
      <div className="rail__popover-header">
        {panel !== 'feedback' && <h2 className="rail__popover-title">{popoverLabel(panel)}</h2>}
        <button
          type="button"
          className="rail__popover-close"
          aria-label={`Close ${popoverLabel(panel)}`}
          onClick={(event) => {
            closePopover()
            // Pressed from the keyboard (a click with no pointer), keyboard focus goes back to the Menu button.
            if (event.detail === 0) rail.current?.querySelector<HTMLElement>('[data-popover-button="menu"]')?.focus()
          }}
        >
          ×
        </button>
      </div>
      {renderPanelContent(panel)}
    </div>
  )

  return (
    <div
      ref={rail}
      className={['rail', touring && 'rail--touring', phone && 'rail--phone'].filter(Boolean).join(' ')}
      onKeyDown={onRailKeyDown}
    >
      <div className="rail__buttons" onBlur={onButtonsBlur}>
        {/* Scrolls on a screen too short for the buttons (see .rail__buttons-inner). */}
        <div className="rail__buttons-inner">
          {phone ? (
            <div className={`rail__group rail__group--menu${shown && !leaving ? ' rail__group--under' : ''}`}>
              <RailButton
                label="Menu"
                popover="menu"
                open={open ? 'menu' : null}
                // A dot in the on gradient while the globe shows Past events, so it's plain it isn't live.
                note={pastDay ? `Feed: ${pastDay}` : undefined}
                past={pastDay ?? undefined}
                onClick={() => popoverEvent(menuPress(open))}
              />
            </div>
          ) : (
            <>
              {/* Zooming keeps menus open, as zooming the globe itself does (see useClickAway). */}
              <div className="rail__group" data-keeps-popovers inert={touring}>
                {!touch && (
                  <>
                    <RailButton label="Zoom in" disabled={!zoom.in} onClick={onZoomIn} />
                    <RailButton label="Zoom out" disabled={!zoom.out} onClick={onZoomOut} />
                  </>
                )}
                <RailButton label="Home" disabled={!camera} onClick={onHome} />
              </div>
              {/* Settings, Feed, and Top Events or My Leagues, together. During the welcome tour only Settings is in reach. */}
              <div className="rail__group rail__group--settings">
                <RailButton
                  label="Settings"
                  popover="settings"
                  // Lit while the Feedback panel opened from it shows, as that's its own.
                  open={open === 'feedback' ? 'settings' : open}
                  note={[leaguesFiltered && 'events filtered', orbit?.active && 'Orbit on'].filter(Boolean).join(', ') || undefined}
                  onClick={() => popoverEvent(settingsPress(open))}
                />
                {pastEvents && (
                  <RailButton
                    label="Feed"
                    popover="past"
                    open={open}
                    disabled={!pastEvents.ready}
                    past={pastDay ?? undefined}
                    under={shown === 'past' && !leaving}
                    inert={touring}
                    onClick={() => popoverEvent({ press: 'past' })}
                  />
                )}
                <TopEventsChoice look="rail" topEvents={settings.topEventsOnly} disabled={touring} onChange={setTopEvents} />
              </div>
              {viewToggle && !phone && (
                <div className="rail__group">
                  <ViewToggle look="rail" view={viewToggle.view} onChange={viewToggle.onChange} />
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {shown &&
        renderPopover({
          id: 'rail-popover',
          className: railPopoverClassName(shown, leaving, phone),
          style: beside ? { top: besideTop } : undefined,
          label: popoverLabel(shown),
          children: phone ? (
            <>
              {/* The list stays under a panel drilled into, out of reach, holding the sheet's size. */}
              <div className="phone-sheet__menu" aria-hidden={phoneSubPanel !== null || undefined} inert={phoneSubPanel !== null}>
                {renderPhoneMenu()}
              </div>
              {shownSub && renderPhoneSubPanel(shownSub, subLeaving)}
            </>
          ) : (
            <>
              {popoverHasHeader(shown) && (
                <div className="rail__popover-header">
                  <h2 className="rail__popover-title">{popoverLabel(shown)}</h2>
                  <button
                    type="button"
                    className="rail__popover-close"
                    aria-label={`Close ${popoverLabel(shown)}`}
                    onClick={(event) => {
                      const button = rail.current?.querySelector<HTMLElement>(`[data-popover-button="${shown}"]`)
                      closePopover()
                      // Pressed from the keyboard (a click with no pointer), keyboard focus goes back to its button.
                      if (event.detail === 0) button?.focus()
                    }}
                  >
                    ×
                  </button>
                </div>
              )}
              {shown === 'past' ? renderWhenChoices() : isPhoneSubPanel(shown) && renderPanelContent(shown)}
            </>
          ),
        })}
    </div>
  )
}

/**
 * One of the rail's icon buttons, its icon found by its name, which is its tooltip too. A popover's
 * button says whether its popover is open. A badge is a count on its
 * corner, part of its name for a screen reader. A note is a dot on its corner
 * instead (Settings', while the viewer's leagues keep events off the globe or Orbit is on), the note itself
 * part of its name and tooltip.
 */
export function RailButton({
  label,
  disabled,
  popover,
  open,
  badge,
  note,
  past,
  under,
  inert,
  tooltipSide = 'left',
  onClick,
}: {
  label: RailButtonName
  disabled?: boolean
  popover?: string
  open?: string | null
  badge?: number
  /** Why its corner shows a dot, as words for its name and tooltip; no dot without one. */
  note?: string
  /**
   * The day of Past events the globe shows, if it isn't live, part of its name and tooltip: Feed is lit
   * in the on gradient with Past events' icon, and the phone Menu button's dot (its note) is in it.
   */
  past?: string
  /** Whether its glass menu lies over it, sharing its group with others: gone, as the menu grew out of it (see useGlassMenu). */
  under?: boolean
  /** Out of reach (during the welcome tour, in a group that stays in reach). */
  inert?: boolean
  /** Where its tooltip shows: on the left on the rail, so it covers none of the others; below on the top rail. */
  tooltipSide?: 'left' | 'below'
  onClick: () => void
}) {
  const name = note ? `${label} (${note})` : past ? `${label} (${past})` : label
  const lit = past && !note
  return (
    <button
      type="button"
      className={['rail__button', lit && 'rail__button--on', under && 'rail__button--under'].filter(Boolean).join(' ')}
      inert={inert}
      aria-label={badge === undefined ? name : `${name} (${badge})`}
      data-tooltip={name}
      data-tooltip-side={tooltipSide === 'left' ? 'left' : undefined}
      disabled={disabled}
      aria-haspopup={popover ? 'dialog' : undefined}
      aria-expanded={popover ? open === popover : undefined}
      aria-controls={popover && open === popover ? `${tooltipSide === 'left' ? 'rail' : 'top-rail'}-popover` : undefined}
      data-popover-button={popover}
      // Where keyboard focus goes back to from an event (see focusGameNavigation).
      data-game-navigation={popover === 'menu' || undefined}
      onClick={onClick}
    >
      <RailIcon className="rail__icon">{label === 'Feed' ? <FeedIcon past={Boolean(past)} /> : <RailButtonIcon name={label} />}</RailIcon>
      {badge !== undefined && <span className="rail__badge" aria-hidden="true">{badge}</span>}
      {note && <span className={past ? 'rail__dot rail__dot--past' : 'rail__dot'} aria-hidden="true" />}
    </button>
  )
}
