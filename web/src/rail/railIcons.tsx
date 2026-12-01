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

/** Leagues: a ball with a basketball's seams, for sports in general. */
export function LeaguesIcon() {
  return (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2v20M2 12h20M5.6 4.8c3.2 3.4 3.2 11 0 14.4M18.4 4.8c-3.2 3.4-3.2 11 0 14.4" />
    </>
  )
}

/** Display Settings: three sliders, settings to adjust (Lucide's "sliders-horizontal"). */
export function DisplaySettingsIcon() {
  return <path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4" />
}

/** Past events: a calendar with a clock hand turned back (Lucide's "calendar-clock", simplified). */
export function PastEventsIcon() {
  return <path d="M21 10V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5M16 2v4M8 2v4M3 10h18M17 14v3l2 1M23 17a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z" />
}

/** Events: a list (Feather's "list"). */
export function GamesIcon() {
  return <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
}

/** Scenario (local runs only): a play button in a circle (Feather's "play-circle"), for the scenario controls. */
export function ScenarioIcon() {
  return (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="m10 8 6 4-6 4z" />
    </>
  )
}

/** More: three dots, more to come (Feather's "more-horizontal"). */
export function MoreIcon() {
  return (
    <>
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
      <circle cx="5" cy="12" r="1" />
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

/** Back in a drilled-in phone panel (Feather's "chevron-left"). */
export function BackIcon() {
  return <path d="m15 18-6-6 6-6" />
}

/** Drill-in indicator on a phone menu row (Feather's "chevron-right"). */
export function ChevronRightIcon() {
  return <path d="m9 18 6-6-6-6" />
}

