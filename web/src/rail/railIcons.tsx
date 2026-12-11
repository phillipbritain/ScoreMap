import type { ReactNode } from 'react'

/** A rail icon's drawing, stroked in its text color on a 24-unit square. */
export function RailIcon({ className, children }: { className: string; children: ReactNode }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export function ZoomInIcon() {
  return <path d="M12 5v14M5 12h14" />
}

export function ZoomOutIcon() {
  return <path d="M5 12h14" />
}

export function HomeIcon() {
  return <path d="M3 9.5 12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
}

export function OrbitIcon() {
  return (
    <>
      <circle cx="12" cy="12" r="5" />
      <ellipse cx="12" cy="12" rx="11" ry="4" transform="rotate(-40 12 12)" />
    </>
  )
}

/** Settings: a gear (Lucide's "settings"). */
export function SettingsIcon() {
  return (
    <>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </>
  )
}

/** Top Events: a flame, what's hot right now (Lucide's "flame"). */
export function TopEventsIcon() {
  return <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
}

/** My Leagues: a bookmark, the leagues the viewer saved (Lucide's "bookmark"). */
export function MyLeaguesIcon() {
  return <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
}

/** Feed while live: a dot sending waves (Lucide's "radio"), the dot Live's blinking red. */
export function LiveIcon() {
  return (
    <>
      <path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5M19.1 4.9C23 8.8 23 15.1 19.1 19" />
      <circle className="live-icon__dot" cx="12" cy="12" r="2.5" />
    </>
  )
}

/** Feed while a day of Past events shows: a clock with its rim turning back (Lucide's "history"). */
export function PastEventsIcon() {
  return <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5M12 7v5l4 2" />
}

/** Feed's icon for what shows: live, or a day of Past events. */
export function FeedIcon({ past }: { past: boolean }) {
  return past ? <PastEventsIcon /> : <LiveIcon />
}

export function ScenarioIcon() {
  return (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="m10 8 6 4-6 4z" />
    </>
  )
}

/** Menu (phones): three horizontal lines (Feather's "menu"). */
export function MenuIcon() {
  return <path d="M3 6h18M3 12h18M3 18h18" />
}

/** Install app: an arrow down into a tray (Feather's "download"). */
export function InstallIcon() {
  return <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
}

/** Welcome tour: a compass, finding the way round (Feather's "compass"). */
export function WelcomeTourIcon() {
  return (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="m16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36 6.36-2.12z" />
    </>
  )
}

/** Send feedback: a speech bubble (Feather's "message-square"). */
export function FeedbackIcon() {
  return <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
}

/** A link that opens another site in a new tab (Feather's "external-link"). */
export function ExternalLinkIcon() {
  return <path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
}

/** A TV with its antenna, by an event's broadcast networks (Lucide's "tv"). */
export function TvIcon() {
  return (
    <>
      <rect x="2" y="7" width="20" height="15" rx="2" />
      <path d="m17 2-5 5-5-5" />
    </>
  )
}

/** Drill-in indicator on a phone menu row (Feather's "chevron-right"). */
export function ChevronRightIcon() {
  return <path d="m9 18 6-6-6-6" />
}


/** The mode showing, at the end of its row in the phone Menu's Top Events / My Leagues choice (Lucide's "check"). */
export function CheckIcon() {
  return <path d="M20 6 9 17l-5-5" />
}

/** The name of one of the rail's or top rail's icon buttons. */
export type RailButtonName = 'Zoom in' | 'Zoom out' | 'Home' | 'Settings' | 'Feed' | 'Top Events' | 'Menu' | 'Scenario'

const railIconMap: Record<RailButtonName, ReactNode> = {
  'Zoom in': <ZoomInIcon />,
  'Zoom out': <ZoomOutIcon />,
  Home: <HomeIcon />,
  Settings: <SettingsIcon />,
  Feed: <LiveIcon />,
  'Top Events': <TopEventsIcon />,
  Menu: <MenuIcon />,
  Scenario: <ScenarioIcon />,
}

/** A rail button's icon, by its name. */
export function RailButtonIcon({ name }: { name: RailButtonName }) {
  return railIconMap[name]
}
