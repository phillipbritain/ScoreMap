// PROTOTYPE (throwaway): looks for a score card's clock line, switched with ?clockLookProto= (or [ and ]).
// Every variant is CSS on the clock as it is, split into its period and time, so none makes a card taller:
//   now    As it is.
//   dot    Live dot: a small glowing dot in the event's color before a Live clock, slowly breathing; the
//          period muted and the time bold.
//   chip   Period chip: the period (or a break, "Halftime") in a small tinted chip, the time bold beside it.
//   band   Tinted band: the clock line lit from its middle in the event's color, a Live time glowing.
//   led    Scoreboard: a Live time in the event's color, glowing like a scoreboard's lights, the period muted.

export const clockLooks = ['now', 'dot', 'chip', 'band', 'led'] as const
export type ClockLook = (typeof clockLooks)[number]
export const clockLookNames: Record<ClockLook, string> = {
  now: 'As now',
  dot: 'Live dot',
  chip: 'Period chip',
  band: 'Tinted band',
  led: 'Scoreboard glow',
}

const param = 'clockLookProto'

export function clockLook(): ClockLook {
  const value = new URLSearchParams(location.search).get(param)
  return clockLooks.includes(value as ClockLook) ? (value as ClockLook) : 'dot'
}

document.documentElement.dataset.clockLook = clockLook()

/** Switches the look and reloads, so every card is measured afresh in it. */
export function setClockLook(next: ClockLook): void {
  const url = new URL(location.href)
  url.searchParams.set(param, next)
  location.replace(url)
}

/**
 * Splits a card's clock into its period and time ("Q2" "6:31"), or marks it whole ("Halftime", "Bot 5th",
 * "12:15 PM"), for the variants' CSS. Its text stays the same, so the card's drawing leaves it be until
 * the clock changes, when it's split again.
 */
export function splitClock(card: HTMLElement): void {
  const clock = card.querySelector<HTMLElement>('.score-card__clock')
  if (!clock) return
  const text = clock.textContent ?? ''
  if (clock.dataset.split === text) return
  const timed = /^(.+?)\s+(\d{1,2}:\d{2})$/.exec(text)
  const minute = /^\d+'(\+\d+')?$/.test(text)
  if (timed) clock.replaceChildren(part('score-card__period', timed[1]), ' ', part('score-card__time', timed[2]))
  else if (minute) clock.replaceChildren(part('score-card__time', text))
  else clock.replaceChildren(part('score-card__clock-status', text))
  clock.dataset.split = text
}

function part(className: string, text: string): HTMLElement {
  const element = document.createElement('span')
  element.className = className
  element.textContent = text
  return element
}
