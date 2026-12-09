import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Feedback } from '../feedback/Feedback'
import type { FeedbackContext } from '../feedback/feedbackForm'
import type { Camera } from '../globe/camera'
import type { ZoomSettings } from '../globe/zoomLevels'
import { trapTab } from '../keyboard/focusTrap'
import { useEscapeLayer } from '../keyboard/useEscapeLayer'
import { focusFirst, moveByArrows } from '../menus/arrowKeys'
import { useClickAway } from '../menus/clickAway'
import { ViewToggle } from '../eventsList/ViewToggle'
import { useLeaving } from '../motion/useLeaving'
import { pastDayLabel, type WhenPast } from '../pastEvents/pastEvents'
import { WhenChoices } from '../pastEvents/WhenChoices'
import { leaguesFilterGames, type League, type View, type ViewerSettings } from '../settings/viewerSettings'
import { touchPointer } from '../welcomeTour/welcomeTour'
import { glassMenuLeaveDuration } from './glassMenu'
import { Extra } from './Extra'
import { PhoneMenu } from './PhoneMenu'
import { railIcon, type RailButtonName } from './railButtons'
import {
  canZoom,
  isPhoneSubPanel,
  menuPress,
  nextPopover,
  phoneSlideDuration,
  settingsPress,
  popoverForLayout,
  popoverLeaveDuration,
  type PhoneSubPanel,
  type PopoverEvent,
  type RailPopover,
} from './railControls'
import { RailIcon } from './railIcons'
import { Settings } from './Settings'
import { TopEventsChoice } from './TopEventsChoice'
import { MyLeaguesIcon, TopEventsIcon } from './railIcons'
import { SplitButton } from './splitButtonPrototype/SplitButton'
import { useSplitVariant } from './splitButtonPrototype/splitVariant'
import { useGlassMenu } from './useGlassMenu'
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
   * Whether the welcome tour shows: on desktop and tablets only Settings, with only Extra's entries at
   * its foot in reach, and the Feedback panel can be used then, lifted above the tour (see
   * .rail--touring); on a phone the Menu button stays usable, with only Send feedback, Install app and
   * Welcome tour enabled in its list.
   */
  touring?: boolean
  /**
   * Whether the welcome tour is on Your controls: on a phone, opens the Menu list so the tour can
   * light and explain each entry, then closes it when the viewer moves on.
   */
  tourControls?: boolean
  /**
   * Past events (see usePastEvents): what the globe shows, live or a day, whether they can be picked yet
   * (not under the loading screen), and picking a day or going back to live.
   */
  pastEvents?: { past: WhenPast; ready: boolean; onPick: (day: string) => void; onLive: () => void }
  /** What the viewer is looking at, sent with their feedback (see Feedback). */
  feedbackContext: () => FeedbackContext
  /** Starts the welcome tour afresh, from Settings' Extra or the phone Menu. */
  onTourAgain: () => void
  /** Installs ScoreMap as an app by the browser's own dialog, from Settings' Extra or the phone Menu, or nothing where the browser hasn't offered (see offersInstall). */
  onInstall?: () => void
  /** Globe view / List view, the rail's last button on desktop and tablets (a phone has it on the globe instead), or none. */
  viewToggle?: { view: View; onChange: (view: View) => void }
}

/**
 * The rail: on desktop and tablets, a column of icon buttons at the top right of the globe, in two
 * groups: zoom in, zoom out and Home (only Home on a touchscreen); then Settings (the display, the
 * leagues, then Extra's entries), Feed, a menu of the When choices (live or a day of Past events), lit in
 * the on gradient while a day shows, and Top Events or My leagues.
 * On a phone (640px wide or narrower, or landscape 500px tall or shorter), a single Menu button (with a
 * dot in the on gradient while a day of Past events shows) that opens a list of Home, Settings, what shows and Extra's entries in a sheet,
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
  tourControls = false,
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
  const phoneTourControls = phone && tourControls
  const [rawOpen, setRawOpen] = useState<RailPopover | null>(() => (phoneTourControls ? 'menu' : null))
  const [prevPhoneTourControls, setPrevPhoneTourControls] = useState(phoneTourControls)
  if (phoneTourControls !== prevPhoneTourControls) {
    setPrevPhoneTourControls(phoneTourControls)
    setRawOpen(phoneTourControls ? 'menu' : null)
  }
  const open = popoverForLayout(rawOpen, phone)
  // The Feedback panel's note, kept while it's closed, so Cancel or a click away keeps it for next time.
  const [feedbackDraft, setFeedbackDraft] = useState('')
  // A popover closed stays a moment as it goes (see .rail__popover--leaving), out of reach: a glass menu
  // until its glass is back in its button.
  const leaveDuration = useCallback(
    (going: RailPopover) => (isGlassMenu(going, phone) ? glassMenuLeaveDuration : popoverLeaveDuration),
    [phone],
  )
  const { shown, leaving, key: popoverKey } = useLeaving(open, leaveDuration)
  const glass = shown !== null && isGlassMenu(shown, phone)
  // On a phone, the drilled-in sub-panel slides in on top of the Menu list, the sheet keeping the list's
  // size, and out to the right on Back.
  const phoneSubPanel: PhoneSubPanel | null = phone && isPhoneSubPanel(shown) ? shown : null
  const { shown: shownSub, leaving: subLeaving, key: subKey } = useLeaving(phoneSubPanel, phoneSlideDuration)
  const popover = useRef<HTMLDivElement>(null)
  // The popover shown, leaving too, for its glass's morph.
  const shownPopover = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLDivElement>(null)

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
  }, [phoneSubPanel])
  // Feed's popover (desktop/tablet) sits level with its button, its few choices beside it, rather
  // than with the rail's top.
  const beside = !phone && shown === 'past'
  const [besideTop, setBesideTop] = useState(0)
  useLayoutEffect(() => {
    const button = rail.current?.querySelector(`[data-popover-button="${shown}"]`)
    const area = rail.current?.parentElement
    if (!beside || !button || !rail.current || !area || !popover.current) return
    const railTop = rail.current.getBoundingClientRect().top
    const areaBox = area.getBoundingClientRect()
    const lowest = areaBox.bottom - (railTop - areaBox.top) - popover.current.offsetHeight - railTop
    setBesideTop(Math.max(0, Math.min(button.getBoundingClientRect().top - railTop, lowest)))
  }, [shown, beside])
  useGlassMenu({
    menu: shownPopover,
    rail,
    button: phone ? 'menu' : 'past',
    active: glass,
    leaving,
    openedAs: popoverKey,
    placedAt: besideTop,
  })
  const closePopover = () => {
    setRawOpen(null)
  }
  const popoverEvent = (event: PopoverEvent) => {
    setRawOpen((current) => nextPopover(popoverForLayout(current, phone), event))
  }
  const drillInto = (panel: PhoneSubPanel, fromKeyboard: boolean) => {
    setRawOpen(panel)
    if (fromKeyboard) {
      requestAnimationFrame(() => popover.current?.querySelector<HTMLElement>('.phone-sheet__panel .rail__popover-close')?.focus())
    }
  }

  // While Your controls showcases the Menu list on a phone, clicks on the tour panel and Escape belong to the tour.
  const tourShowcase = phoneTourControls && open === 'menu'
  const activeButtonKey = phone ? 'menu' : open === 'feedback' ? 'settings' : open

  useEscapeLayer({
    open: open !== null && !tourShowcase,
    layerKey: open ?? undefined,
    close: () => {
      setRawOpen((current) => nextPopover(popoverForLayout(current, phone), 'escape'))
    },
    opener: () => (activeButtonKey ? rail.current?.querySelector<HTMLElement>(`[data-popover-button="${activeButtonKey}"]`) ?? null : null),
    container: () => popover.current,
  })
  // A popover's button isn't away from it: its own press opens or closes it.
  useClickAway(
    open !== null && !tourShowcase,
    (target) => !!popover.current?.contains(target) || !!target.closest('[data-popover-button]'),
    () => {
      setRawOpen((current) => nextPopover(popoverForLayout(current, phone), 'outside'))
    },
  )

  const leaguesFiltered = leaguesFilterGames(settings, leagues)
  // Top Events, or the viewer's own leagues (My leagues), from its button on the rail or its slider in the phone Menu.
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
  const splitVariant = useSplitVariant() // PROTOTYPE, throwaway (see splitVariant)

  // Extra's entries, at the foot of Settings on desktop and tablets.
  const renderExtra = () => (
    <Extra
      orbit={orbit && !touring && camera ? {
        active: orbit.active,
        toggle: (fromKeyboard) => {
          closePopover()
          orbit.toggle()
          if (fromKeyboard) rail.current?.querySelector<HTMLElement>('[data-popover-button="settings"]')?.focus()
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
      return <Settings leagues={leagues} settings={settings} onChange={onChange} extra={phone ? undefined : renderExtra()} touring={touring} />
    }
    return <Feedback context={feedbackContext} draft={feedbackDraft} onDraftChange={setFeedbackDraft} onClose={closePopover} />
  }

  const renderPhoneMenu = () => (
    <PhoneMenu
      touring={touring}
      canHome={Boolean(camera)}
      leaguesFiltered={leaguesFiltered}
      topEvents={{ on: settings.topEventsOnly, set: setTopEvents }}
      pastEvents={pastEvents && { day: pastDay, ready: pastEvents.ready }}
      orbit={orbit ? {
        active: orbit.active,
        toggle: (fromKeyboard) => {
          closePopover()
          orbit.toggle()
          if (fromKeyboard) rail.current?.querySelector<HTMLElement>('[data-popover-button="menu"]')?.focus()
        },
      } : undefined}
      onHome={() => {
        closePopover()
        onHome()
      }}
      onOpen={drillInto}
      onInstall={
        onInstall &&
        (() => {
          closePopover()
          onInstall()
        })
      }
      onTourAgain={() => {
        closePopover()
        onTourAgain()
      }}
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
        {panel !== 'feedback' && <h2 className="rail__popover-title">{popoverNames[panel]}</h2>}
        <button
          type="button"
          className="rail__popover-close"
          aria-label={`Close ${popoverNames[panel]}`}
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
      className={[
        'rail',
        touring && 'rail--touring',
        phone && 'rail--phone',
      ].filter(Boolean).join(' ')}
      onKeyDown={(event) => {
        const key = event.key
        const onItsButton = activeButtonKey && (event.target as Element).closest(`[data-popover-button="${activeButtonKey}"]`)
        if (onItsButton && popover.current && (key === 'ArrowDown' || key === 'ArrowUp')) moveByArrows(event.nativeEvent, popover.current)
        if (onItsButton && popover.current && key === 'Tab' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
          event.preventDefault()
          focusFirst(popover.current)
        }
      }}
    >
      <div
        className="rail__buttons"
        onBlur={(event) => {
          if (!open || open === 'feedback' || tourShowcase || !activeButtonKey) return
          if (!(event.target as Element).closest(`[data-popover-button="${activeButtonKey}"]`)) return
          const next = event.relatedTarget
          if (!(next instanceof Node)) return
          if (popover.current?.contains(next)) return
          if (next instanceof Element && (next.closest(`[data-popover-button="${activeButtonKey}"]`) || next.closest('[data-keeps-popovers]'))) return
          closePopover()
        }}
      >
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
              {/* Settings, Feed, and Top Events or My leagues, together. During the welcome tour only Settings is in reach. */}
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
                {splitVariant && splitVariant !== 'A' ? (
                  <SplitButton
                    variant={splitVariant}
                    disabled={touring}
                    halves={[
                      { name: 'Top Events', icon: <TopEventsIcon />, lit: settings.topEventsOnly, tone: 'fire', onClick: () => setTopEvents(true) },
                      { name: 'My leagues', icon: <MyLeaguesIcon />, lit: !settings.topEventsOnly, tone: 'on', onClick: () => setTopEvents(false) },
                    ]}
                  />
                ) : (
                  <TopEventsChoice look="rail" topEvents={settings.topEventsOnly} disabled={touring} onChange={setTopEvents} />
                )}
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
      {shown && (
        <div
          key={popoverKey}
          ref={(element) => {
            shownPopover.current = element
            popover.current = leaving ? null : element
          }}
          id={leaving ? undefined : 'rail-popover'}
          className={popoverClassName(shown, leaving, phone)}
          style={beside ? { top: besideTop } : undefined}
          role="dialog"
          aria-modal={shown === 'feedback' || undefined}
          aria-label={popoverNames[shown]}
          aria-hidden={leaving || undefined}
          data-tour-showcase={tourShowcase && !leaving ? '' : undefined}
          inert={leaving}
          onKeyDown={(event) => {
            if (shown === 'feedback') trapTab(event.nativeEvent, event.currentTarget)
            else moveByArrows(event.nativeEvent, event.currentTarget)
          }}
          onBlur={(event) => {
            if (!open || open === 'feedback' || tourShowcase || !activeButtonKey) return
            const next = event.relatedTarget
            if (!(next instanceof Node)) return
            if (event.currentTarget.contains(next)) return
            if (next instanceof Element && next.closest(`[data-popover-button="${activeButtonKey}"]`)) return
            closePopover()
          }}
        >
          {glass && <div className="rail__popover-glass" aria-hidden="true" />}
          {phone ? (
            <>
              {/* The list stays under a panel drilled into, out of reach, holding the sheet's size. */}
              <div className="phone-sheet__menu" aria-hidden={phoneSubPanel !== null || undefined} inert={phoneSubPanel !== null}>
                {renderPhoneMenu()}
              </div>
              {shownSub && renderPhoneSubPanel(shownSub, subLeaving)}
            </>
          ) : (
            <>
              {closable.includes(shown) && (
                <div className="rail__popover-header">
                  <h2 className="rail__popover-title">{popoverNames[shown]}</h2>
                  <button
                    type="button"
                    className="rail__popover-close"
                    aria-label={`Close ${popoverNames[shown]}`}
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
              {shown === 'past' ? (
                renderWhenChoices()
              ) : (
                isPhoneSubPanel(shown) && renderPanelContent(shown)
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Whether a popover is a glass menu, growing out of its button and shrinking back into it (see
 * useGlassMenu): Feed on desktop and tablets, and on a phone the Menu sheet, whichever view is
 * in it.
 */
function isGlassMenu(popover: RailPopover, phone: boolean): boolean {
  return phone || popover === 'past'
}

/**
 * A popover's classes: a phone's sheet's, a glass menu's, and while it's going, its way out's.
 */
function popoverClassName(popover: RailPopover, leaving: boolean, phone: boolean): string {
  const classes = ['rail__popover']
  if (phone) classes.push('rail__popover--phone')
  if (isGlassMenu(popover, phone)) classes.push('rail__popover--glass')
  if (leaving) classes.push('rail__popover--leaving')
  return classes.join(' ')
}

/**
 * The popovers that are panels, with a header of their name and a close button, as the event panel and
 * the welcome tour have: Feed is a menu beside its button, closed by a pick or a click away, and Feedback has its own Cancel.
 */
const closable: readonly RailPopover[] = ['settings']

const popoverNames: Record<RailPopover, string> = {
  menu: 'Menu',
  settings: 'Settings',
  past: 'Feed',
  feedback: 'Feedback',
}

/**
 * One of the rail's icon buttons, its icon found by its name, which is its tooltip too. A popover's
 * button says whether its popover is open. A badge is a count on its
 * corner, part of its name for a screen reader. A note is a dot on its corner
 * instead (Settings', while the viewer's leagues keep games off the globe or Orbit is on), the note itself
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
   * The day of Past events the globe shows, if it isn't live, part of its name and tooltip: Past events'
   * button is lit in the on gradient, and the phone Menu button's dot (its note) is in it.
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
      // Where keyboard focus goes back to from a game (see focusGameNavigation).
      data-game-navigation={popover === 'menu' || undefined}
      onClick={onClick}
    >
      <RailIcon className="rail__icon">{railIcon(label)}</RailIcon>
      {badge !== undefined && <span className="rail__badge" aria-hidden="true">{badge}</span>}
      {note && <span className={past ? 'rail__dot rail__dot--past' : 'rail__dot'} aria-hidden="true" />}
    </button>
  )
}
