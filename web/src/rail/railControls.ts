import type { Camera } from '../globe/camera'
import { furthestOutZoom, zoomSettings, type ZoomSettings } from '../globe/zoomLevels'

/**
 * How close to a zoom limit counts as at it: MapLibre stops a hair short of a limit it eases to, and
 * a step that far would do nothing anyone could see.
 */
const atLimit = 0.01

/**
 * Whether the rail's zoom buttons can step in and out from here: not at the furthest in the globe
 * goes, nor at the furthest out, which depends on the view's latitude (see furthestOutZoom).
 */
export function canZoom({ latitude, zoom }: Camera, limits: ZoomSettings = zoomSettings): { in: boolean; out: boolean } {
  return { in: zoom < limits.maxZoom - atLimit, out: zoom > furthestOutZoom(latitude, limits.minZoom) + atLimit }
}

/**
 * The rail's popovers: on desktop and tablets, Settings (the display, the leagues, then Extra's entries:
 * Orbit, Install app, sending feedback, seeing the welcome tour again), Past events (live or a day of
 * Past events, see WhenChoices) and the Feedback panel, which opens from Settings in its place. On a
 * phone, Menu opens the list of entries, and Settings, Past events and Feedback open in its place.
 */
export type RailPopover = 'menu' | 'settings' | 'past' | 'feedback'

/** The panels that open in the phone Menu's place, each closed by its close button. */
export type PhoneSubPanel = 'settings' | 'past' | 'feedback'

/**
 * The screen sizes where the rail is a single Menu button instead of a column: phones held upright
 * (640px wide or narrower) or on their side (landscape, 500px tall or shorter). Matches rail.css.
 */
export const phoneRailQuery = '(max-width: 640px), (orientation: landscape) and (max-height: 500px)'

/** What opens or closes a popover: its button pressed, Escape, or a click outside the open one. */
export type PopoverEvent<P extends string = RailPopover> = { press: P } | 'escape' | 'outside'

/**
 * The popover open after this, if any. One is open at a time: a popover's button opens it, closing
 * the other, or closes it if it's open already. Escape or a click outside closes it.
 */
export function nextPopover<P extends string = RailPopover>(open: P | null, event: PopoverEvent<P>): P | null {
  if (typeof event === 'string') return null
  return open === event.press ? null : event.press
}

/**
 * What pressing the Settings button does: opens Settings, or closes it, or the Feedback panel opened
 * from it, as the Feedback panel is Settings' own on desktop and tablets.
 */
export function settingsPress(open: RailPopover | null): PopoverEvent {
  return { press: open === 'feedback' ? 'feedback' : 'settings' }
}

/**
 * What pressing the phone Menu button does: opens the Menu list when closed, or closes whichever
 * view is open (the list or a drilled-in panel), so reopening always starts at the list.
 */
export function menuPress(open: RailPopover | null): PopoverEvent {
  return { press: open ?? 'menu' }
}

/** Whether a popover is one of the panels that drills in over the phone Menu list. */
export function isPhoneSubPanel(popover: RailPopover | null): popover is PhoneSubPanel {
  return popover === 'settings' || popover === 'past' || popover === 'feedback'
}

/**
 * Keeps the open popover valid when the screen crosses from the phone Menu to the desktop rail column,
 * which has no Menu list.
 */
export function popoverForLayout(open: RailPopover | null, phone: boolean): RailPopover | null {
  if (!phone && open === 'menu') return null
  return open
}

/** How long a closed popover takes to go, in milliseconds: its way out is the CSS's (`.rail__popover--leaving`). */
export const popoverLeaveDuration = 120

/** How long a drilled-in phone panel takes to slide in or out, in milliseconds (`.phone-sheet__panel`). */
export const phoneSlideDuration = 200
