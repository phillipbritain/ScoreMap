import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Feedback } from '../feedback/Feedback'
import type { FeedbackContext } from '../feedback/feedbackForm'
import type { Game } from '../games/game'
import { GameNavigation } from '../games/GameNavigation'
import type { PinnedCards } from '../games/pinnedCards'
import type { Camera } from '../globe/camera'
import type { ZoomSettings } from '../globe/zoomLevels'
import { trapTab } from '../keyboard/focusTrap'
import { useEscapeLayer } from '../keyboard/useEscapeLayer'
import { focusFirst, moveByArrows } from '../menus/arrowKeys'
import { useClickAway } from '../menus/clickAway'
import { useLeaving } from '../motion/useLeaving'
import { leaguesFilterGames, type League, type ViewerSettings } from '../settings/viewerSettings'
import type { TelemetryConsent } from '../telemetry/telemetryConsent'
import { touchPointer } from '../welcomeTour/welcomeTour'
import { DisplaySettings } from './DisplaySettings'
import { Leagues } from './Leagues'
import { More } from './More'
import { PhoneMenu } from './PhoneMenu'
import { railIcon, type RailButtonName } from './railButtons'
import {
  canZoom,
  isPhoneSubPanel,
  menuPress,
  morePress,
  nextPopover,
  phoneSlideDuration,
  popoverForLayout,
  popoverLeaveDuration,
  type PhoneSubPanel,
  type PopoverEvent,
  type RailPopover,
} from './railControls'
import { BackIcon, RailIcon } from './railIcons'
import { usePhoneRail } from './usePhoneRail'

interface RailProps {
  leagues: readonly League[]
  settings: ViewerSettings
  onChange: (settings: ViewerSettings) => void
  /**
   * The theme's accent (see accentColor), as #rrggbb, which a sport or league with no color picked
   * shows hollow in Display Settings.
   */
  accent: string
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
   * Whether the welcome tour shows: on desktop and tablets only More, its popover and the Feedback
   * panel can be used then, lifted above the tour (see .rail--touring); on a phone the Menu button
   * stays usable, with only Send feedback, Install app and Welcome tour enabled in its list.
   */
  touring?: boolean
  /**
   * Whether the welcome tour is on Your controls: on a phone, opens the Menu list so the tour can
   * light and explain each entry, then closes it when the viewer moves on.
   */
  tourControls?: boolean
  /** The games shown on the globe, which the Events popover lists. */
  games: readonly Game[]
  scoreCardPins?: PinnedCards
  /** Whether the games are in yet, so the Events button can be used (not under the loading screen). */
  gamesReady: boolean
  /** Opens a game picked from the Events popover. */
  onSelectGame: (gameId: string) => void
  /** Past events: whether the globe shows them, and going to them or back to live (see usePastEvents). */
  pastEvents?: { showing: boolean; toggle: () => void }
  /** What the viewer is looking at, sent with their feedback (see Feedback). */
  feedbackContext: () => FeedbackContext
  /** Starts the welcome tour afresh, from More or the phone Menu. */
  onTourAgain: () => void
  /** Installs ScoreMap as an app by the browser's own dialog, from More or the phone Menu, or nothing where the browser hasn't offered (see offersInstall). */
  onInstall?: () => void
  /** The viewer's cookie choice for telemetry (ADR-0036), changeable in Display Settings. */
  telemetryConsent?: TelemetryConsent | null
  onTelemetryConsentChange?: (consent: TelemetryConsent) => void
}

/**
 * The rail: on desktop and tablets, a column of icon buttons at the top right of the globe, in four
 * groups: zoom in, zoom out and Home (only Home on a touchscreen); Leagues, Events (with its
 * count) and Past events, which switches the globe to Past events and back; Display Settings; and
 * More. On a phone (640px wide or narrower, or landscape 500px tall or shorter), a single Menu
 * button that opens a list of Home, Leagues, Events, Past events, Display Settings and More's own
 * entries in a sheet, drilling into panels from the right with Back to return.
 */
export function Rail({
  leagues,
  settings,
  onChange,
  accent,
  camera,
  zoomSettings,
  onZoomIn,
  onZoomOut,
  onHome,
  orbit,
  touring = false,
  tourControls = false,
  games,
  scoreCardPins,
  gamesReady,
  onSelectGame,
  pastEvents,
  feedbackContext,
  onTourAgain,
  onInstall,
  telemetryConsent,
  onTelemetryConsentChange,
}: RailProps) {
  const phone = usePhoneRail()
  // A touchscreen pinches to zoom, so the camera group only needs Home.
  const [touch] = useState(() => window.matchMedia(touchPointer).matches)
  const zoom = camera ? canZoom(camera, zoomSettings) : { in: false, out: false }
  const phoneTourControls = phone && tourControls
  const [rawOpen, setRawOpen] = useState<RailPopover | null>(() => (phoneTourControls ? 'menu' : null))
  const [prevPhoneTourControls, setPrevPhoneTourControls] = useState(phoneTourControls)
  const [drillingIn, setDrillingIn] = useState(false)
  if (phoneTourControls !== prevPhoneTourControls) {
    setPrevPhoneTourControls(phoneTourControls)
    setDrillingIn(false)
    setRawOpen(phoneTourControls ? 'menu' : null)
  }
  const open = popoverForLayout(rawOpen, phone)
  // The Feedback panel's note, kept while it's closed, so Cancel or a click away keeps it for next time.
  const [feedbackDraft, setFeedbackDraft] = useState('')
  // A popover closed stays a moment as it goes (see .rail__popover--leaving), out of reach.
  const { shown, leaving, key: popoverKey } = useLeaving(open, popoverLeaveDuration)
  // On a phone, the drilled-in sub-panel slides in over the Menu list and out to the right on Back.
  const phoneSubPanel: PhoneSubPanel | null = phone && isPhoneSubPanel(shown) ? shown : null
  const { shown: shownSub, leaving: subLeaving, key: subKey } = useLeaving(phoneSubPanel, phoneSlideDuration)
  const popover = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  // More's popover (desktop/tablet) sits level with its button, its few choices beside it, rather
  // than with the rail's top.
  const beside = !phone && shown === 'more'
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
  const closePopover = () => {
    setDrillingIn(false)
    setRawOpen(null)
  }
  const popoverEvent = (event: PopoverEvent) => {
    setDrillingIn(false)
    setRawOpen((current) => nextPopover(popoverForLayout(current, phone), event))
  }
  const drillInto = (panel: PhoneSubPanel, fromKeyboard: boolean) => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    setDrillingIn(!reduce)
    setRawOpen(panel)
    if (fromKeyboard) {
      requestAnimationFrame(() => popover.current?.querySelector<HTMLElement>('.phone-sheet__back')?.focus())
    }
  }
  const backToMenu = (fromPanel: PhoneSubPanel, fromKeyboard: boolean) => {
    setDrillingIn(false)
    setRawOpen('menu')
    if (fromKeyboard) {
      requestAnimationFrame(() =>
        popover.current?.querySelector<HTMLElement>(`[data-phone-entry="${fromPanel}"]`)?.focus(),
      )
    }
  }

  // Clear the inert Menu backdrop once a phone drill-in slide finishes.
  useEffect(() => {
    if (!drillingIn) return
    const timer = setTimeout(() => setDrillingIn(false), phoneSlideDuration)
    return () => clearTimeout(timer)
  }, [drillingIn, subKey])

  // While Your controls showcases the Menu list on a phone, clicks on the tour panel and Escape belong to the tour.
  const tourShowcase = phoneTourControls && open === 'menu'
  const activeButtonKey = phone ? 'menu' : open === 'feedback' ? 'more' : open

  useEscapeLayer({
    open: open !== null && !tourShowcase,
    layerKey: open ?? undefined,
    close: () => {
      setDrillingIn(false)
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
      setDrillingIn(false)
      setRawOpen((current) => nextPopover(popoverForLayout(current, phone), 'outside'))
    },
  )

  const leaguesFiltered = leaguesFilterGames(settings, leagues)

  const renderPanelContent = (panel: PhoneSubPanel) => {
    if (panel === 'leagues') return <Leagues leagues={leagues} settings={settings} onChange={onChange} />
    if (panel === 'display') return (
      <DisplaySettings
        leagues={leagues}
        settings={settings}
        onChange={onChange}
        accent={accent}
        telemetryConsent={telemetryConsent}
        onTelemetryConsentChange={onTelemetryConsentChange}
      />
    )
    if (panel === 'feedback') {
      return <Feedback context={feedbackContext} draft={feedbackDraft} onDraftChange={setFeedbackDraft} onClose={closePopover} />
    }
    return (
      <GameNavigation
        games={games}
        scoreCardPins={scoreCardPins}
        onSelect={(gameId) => {
          onSelectGame(gameId)
          // On a phone the list closes, as it and the event panel would cover the whole globe.
          if (phone) closePopover()
        }}
      />
    )
  }

  const renderPhoneMenu = () => (
    <PhoneMenu
      touring={touring}
      canHome={Boolean(camera)}
      leaguesFiltered={leaguesFiltered}
      gamesReady={gamesReady}
      gamesCount={games.length}
      orbit={orbit ? {
        active: orbit.active,
        toggle: (fromKeyboard) => {
          closePopover()
          orbit.toggle()
          if (fromKeyboard) rail.current?.querySelector<HTMLElement>('[data-popover-button="menu"]')?.focus()
        },
      } : undefined}
      pastEvents={pastEvents ? {
        showing: pastEvents.showing,
        toggle: (fromKeyboard) => {
          closePopover()
          pastEvents.toggle()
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
      className={`phone-sheet__panel${panel === 'games' ? ' phone-sheet__panel--games' : ''}${isLeaving ? ' phone-sheet__panel--leaving' : ''}`}
      aria-hidden={isLeaving || undefined}
      inert={isLeaving}
    >
      <div className="rail__popover-header rail__popover-header--back">
        <button
          type="button"
          className="phone-sheet__back"
          onClick={(event) => backToMenu(panel, event.detail === 0)}
        >
          <RailIcon className="phone-sheet__back-icon"><BackIcon /></RailIcon>
          Back
        </button>
        {panel !== 'feedback' && <h2 className="rail__popover-title">{popoverNames[panel]}</h2>}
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
            <div className="rail__group rail__group--menu">
              <RailButton
                label="Menu"
                popover="menu"
                open={open ? 'menu' : null}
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
              <div className="rail__group" inert={touring}>
                <RailButton
                  label="Leagues"
                  popover="leagues"
                  open={open}
                  note={leaguesFiltered ? 'events filtered' : undefined}
                  onClick={() => popoverEvent({ press: 'leagues' })}
                />
                <RailButton
                  label="Events"
                  popover="games"
                  open={open}
                  disabled={!gamesReady}
                  badge={gamesReady ? games.length : undefined}
                  onClick={() => popoverEvent({ press: 'games' })}
                />
                {pastEvents && (
                  <RailButton
                    label="Past events"
                    pressed={pastEvents.showing}
                    disabled={!gamesReady}
                    onClick={pastEvents.toggle}
                  />
                )}
              </div>
              <div className="rail__group" inert={touring}>
                <RailButton label="Display Settings" popover="display" open={open} onClick={() => popoverEvent({ press: 'display' })} />
              </div>
              <div className="rail__group rail__group--more">
                <RailButton
                  label="More"
                  popover="more"
                  // Lit while the Feedback panel it opened shows, as that's its own.
                  open={open === 'feedback' ? 'more' : open}
                  note={orbit?.active ? 'Orbit on' : undefined}
                  onClick={() => popoverEvent(morePress(open))}
                />
              </div>
            </>
          )}
        </div>
      </div>
      {shown && (
        <div
          key={popoverKey}
          ref={leaving ? undefined : popover}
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
          {phone ? (
            <>
              {phoneSubPanel === null ? (
                renderPhoneMenu()
              ) : (
                drillingIn && (
                  <div className="phone-sheet__backdrop" aria-hidden="true" inert>
                    {renderPhoneMenu()}
                  </div>
                )
              )}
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
              {shown === 'more' ? (
                <More
                  orbit={orbit && !touring && camera ? {
                    active: orbit.active,
                    toggle: (fromKeyboard) => {
                      closePopover()
                      orbit.toggle()
                      if (fromKeyboard) rail.current?.querySelector<HTMLElement>('[data-popover-button="more"]')?.focus()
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

/** A popover's classes: its own look's, if it has one, and while it's going, its way out's. */
function popoverClassName(popover: RailPopover, leaving: boolean, phone: boolean): string {
  if (phone) return `rail__popover rail__popover--phone${leaving ? ' rail__popover--leaving' : ''}`
  const own = popover in popoverClasses ? ` rail__popover--${popoverClasses[popover]}` : ''
  return `rail__popover${own}${leaving ? ' rail__popover--leaving' : ''}`
}

/** The popovers with a look of their own, by their class's modifier. */
const popoverClasses: Partial<Record<RailPopover, string>> = { games: 'games', more: 'more' }

/**
 * The popovers that are panels, with a header of their name and a close button, as the event panel and
 * the welcome tour have: More is a menu beside its button, closed by a pick or a click away, and Feedback has its own Cancel.
 */
const closable: readonly RailPopover[] = ['leagues', 'display', 'games']

const popoverNames: Record<RailPopover, string> = {
  menu: 'Menu',
  leagues: 'Leagues',
  display: 'Display Settings',
  games: 'Events',
  more: 'More',
  feedback: 'Feedback',
}

/**
 * One of the rail's icon buttons, its icon found by its name, which is its tooltip too. A popover's
 * button says whether its popover is open. A badge is a count on its
 * corner (the Events button's games), part of its name for a screen reader. A note is a dot on its corner
 * instead (the Leagues button's, while the viewer's leagues keep games off the globe), the note itself
 * part of its name and tooltip.
 */
export function RailButton({
  label,
  disabled,
  popover,
  open,
  pressed,
  badge,
  note,
  tooltipSide = 'left',
  onClick,
}: {
  label: RailButtonName
  disabled?: boolean
  popover?: string
  open?: string | null
  /** For a button that switches something on and off (Past events): whether it's on, lit as an open popover's button is. */
  pressed?: boolean
  badge?: number
  /** Why its corner shows a dot, as words for its name and tooltip; no dot without one. */
  note?: string
  /** Where its tooltip shows: on the left on the rail, so it covers none of the others; below on the top rail. */
  tooltipSide?: 'left' | 'below'
  onClick: () => void
}) {
  const name = note ? `${label} (${note})` : label
  return (
    <button
      type="button"
      className="rail__button"
      aria-label={badge === undefined ? name : `${name} (${badge})`}
      data-tooltip={name}
      data-tooltip-side={tooltipSide === 'left' ? 'left' : undefined}
      disabled={disabled}
      aria-haspopup={popover ? 'dialog' : undefined}
      aria-expanded={popover ? open === popover : undefined}
      aria-pressed={pressed}
      aria-controls={popover && open === popover ? `${tooltipSide === 'left' ? 'rail' : 'top-rail'}-popover` : undefined}
      data-popover-button={popover}
      // Where keyboard focus goes back to from a game (see focusGameNavigation).
      data-game-navigation={popover === 'games' || popover === 'menu' || undefined}
      onClick={onClick}
    >
      <RailIcon className="rail__icon">{railIcon(label)}</RailIcon>
      {badge !== undefined && <span className="rail__badge" aria-hidden="true">{badge}</span>}
      {note && <span className="rail__dot" aria-hidden="true" />}
    </button>
  )
}
