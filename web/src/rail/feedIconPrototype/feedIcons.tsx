// PROTOTYPE, throwaway: the Feed button's drawings (see feedVariant).

/** Today's calendar with a clock. */
export function CalendarClock() {
  return <path d="M21 10V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5M16 2v4M8 2v4M3 10h18M17 14v3l2 1M23 17a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z" />
}

/** Lucide's "radio": a dot sending waves, the dot red and blinking. */
export function Broadcast() {
  return (
    <>
      <path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5M19.1 4.9C23 8.8 23 15.1 19.1 19" />
      <circle className="feed-proto__live-dot" cx="12" cy="12" r="2.5" />
    </>
  )
}

/** Lucide's "history": a clock with its rim turning back. */
export function History() {
  return <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5M12 7v5l4 2" />
}

/** Lucide's "activity": a pulse, in red. */
export function Pulse() {
  return <path className="feed-proto__live-stroke" d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" />
}

/** A calendar page with the day's date on it. */
export function CalendarDay({ date }: { date: string }) {
  return (
    <>
      <path d="M8 2v4M16 2v4" />
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M3 9h18" />
      <text className="feed-proto__date" x="12" y="19" textAnchor="middle">{date}</text>
    </>
  )
}

/** Lucide's "radio-tower": a mast sending. */
export function Tower() {
  return (
    <>
      <path d="M4.9 16.1C1 12.2 1 5.8 4.9 1.9M7.8 4.7a6.14 6.14 0 0 0-.8 7.5M16.2 4.8c2 2 2.26 5.11.8 7.47M19.1 1.9a9.96 9.96 0 0 1 0 14.1M9.5 18h5M8 22l4-11 4 11" />
      <circle className="feed-proto__live-dot" cx="12" cy="9" r="2" />
    </>
  )
}
