// PROTOTYPE (throwaway): where a Detailed score card shows football's down and distance and baseball's
// count, outs and runners on base. Six variants, switched with ?cardDetailsProto=A|B|E|F|C|D (or [ and ]):
//   A  Header: beside the clock in the header strip, adding no height.
//   B  Footer: one small line under the rows, football's down and the yard line.
//   E  Footer, football's down alone ("4th & 10"), no yard line.
//   F  Footer, football's down shortened ("4&10") and the yard line.
//   C  Side column: a narrow column right of the scores, spanning both rows.
//   D  On the row: a chip on the side in possession, in place of its possession dot.
// The setting (Settings > Display > Score card: Compact/Detailed) decides whether any of it shows.
import { situationParts } from '../panel/situationParts'
import type { Game } from '../games/game'
import type { ScoreCardDetail } from '../settings/viewerSettings'

export const protoVariants = ['A', 'B', 'E', 'F', 'C', 'D'] as const
export type ProtoVariant = (typeof protoVariants)[number]
export const protoVariantNames: Record<ProtoVariant, string> = {
  A: 'Header',
  B: 'Footer: down & yard line',
  E: 'Footer: down only',
  F: 'Footer: short down & yard line',
  C: 'Side column',
  D: 'On the row',
}

const param = 'cardDetailsProto'

function fromUrl(): ProtoVariant {
  const value = new URLSearchParams(location.search).get(param)
  return protoVariants.includes(value as ProtoVariant) ? (value as ProtoVariant) : 'B'
}

let variant: ProtoVariant = fromUrl()

/**
 * Round 2: whole-card redesigns, switched with ?cardRedesignProto= (the bar's arrows, [ and ]). "now" is
 * today's card with round 1's detail (variant B unless ?cardDetailsProto= says otherwise). Down to the
 * last two (Bottom line, Logos only and Scoreboard were dropped):
 *   4  Side clock: today's rows with no header strip; clock over the detail in a column at the right.
 */
export const redesigns = ['now', '4'] as const
export type Redesign = (typeof redesigns)[number]
export const redesignNames: Record<Redesign, string> = {
  now: "Today's card",
  '4': 'Side clock',
}
const redesignParam = 'cardRedesignProto'
let redesign: Redesign = (() => {
  const value = new URLSearchParams(location.search).get(redesignParam)
  return redesigns.includes(value as Redesign) ? (value as Redesign) : 'now'
})()

/**
 * Round 3: B's footer, tweaked. Its text style, switched with ?footerStyleProto= (the bar's arrows, [ and ]),
 * and a rule above it like the one under the clock, ?footerRuleProto=1 (the bar's Rule button).
 */
export const footerStyles = ['now', 'clock', 'muted', 'color', 'small'] as const
export type FooterStyle = (typeof footerStyles)[number]
export const footerStyleNames: Record<FooterStyle, string> = {
  now: 'As now',
  clock: "Like the clock",
  muted: 'Muted',
  color: 'Game color',
  small: 'Smaller, muted',
}
const footerStyleParam = 'footerStyleProto'
const footerRuleParam = 'footerRuleProto'
let footerStyle: FooterStyle = (() => {
  const value = new URLSearchParams(location.search).get(footerStyleParam)
  return footerStyles.includes(value as FooterStyle) ? (value as FooterStyle) : 'muted'
})()

/**
 * Round 4: where the clock goes, with B's footer Muted. Switched with ?footerLayoutProto= (the bar's
 * arrows, [ and ]); every card in Detailed takes it, so the globe stays alike.
 *   top     The clock in the header strip, as now; the down and yard line under the scores.
 *   below2  No header strip: under the scores, the clock on one line, the down and yard line on the next.
 *   below2c As below2, both lines centered across the card.
 *   below1  No header strip: under the scores, the clock and the down on one line (no yard line).
 */
export const footerLayouts = ['top', 'below2', 'below2c', 'below1'] as const
export type FooterLayout = (typeof footerLayouts)[number]
export const footerLayoutNames: Record<FooterLayout, string> = {
  top: 'Clock on top (Muted, set aside)',
  below2: 'Clock below, two lines',
  below2c: 'Clock below, two lines, centered',
  below1: 'Clock below, one line',
}
const footerLayoutParam = 'footerLayoutProto'
let footerLayout: FooterLayout = (() => {
  const value = new URLSearchParams(location.search).get(footerLayoutParam)
  return footerLayouts.includes(value as FooterLayout) ? (value as FooterLayout) : 'below2c'
})()

/**
 * Round 5: the size of the down-and-distance line (and baseball's count) under the clock, switched with
 * ?detailSizeProto= (the bar's arrows, [ and ]). The clock stays 9px unless the choice says so.
 */
export const detailSizes = ['9', '9.5', '9.5both', '10', '11', '10both'] as const
export type DetailSize = (typeof detailSizes)[number]
export const detailSizeNames: Record<DetailSize, string> = {
  '9': '9px, as now',
  '9.5': '9.5px',
  '9.5both': '9.5px, the clock too',
  '10': '10px, as the team names',
  '11': '11px',
  '10both': '10px, the clock too',
}
const detailSizeParam = 'detailSizeProto'
let detailSize: DetailSize = (() => {
  const value = new URLSearchParams(location.search).get(detailSizeParam)
  return detailSizes.includes(value as DetailSize) ? (value as DetailSize) : '9.5'
})()

export function setDetailSize(next: DetailSize): void {
  if (next === detailSize) return
  detailSize = next
  setParam(detailSizeParam, next)
}

export function setFooterLayout(next: FooterLayout): void {
  if (next === footerLayout) return
  footerLayout = next
  setParam(footerLayoutParam, next)
}
let footerRule = new URLSearchParams(location.search).get(footerRuleParam) === '1'

export const footerState = () => `${footerStyle}:${footerRule}:${footerLayout}:${detailSize}`

export function setFooterStyle(next: FooterStyle): void {
  if (next === footerStyle) return
  footerStyle = next
  setParam(footerStyleParam, next)
}

export function setFooterRule(on: boolean): void {
  if (on === footerRule) return
  footerRule = on
  setParam(footerRuleParam, on ? '1' : '0')
}

function setParam(name: string, value: string): void {
  const url = new URL(location.href)
  url.searchParams.set(name, value)
  history.replaceState(history.state, '', url)
  for (const listener of listeners) listener()
}

export function setRedesign(next: Redesign): void {
  if (next === redesign) return
  redesign = next
  const url = new URL(location.href)
  url.searchParams.set(redesignParam, next)
  history.replaceState(history.state, '', url)
  for (const listener of listeners) listener()
}
let mode: ScoreCardDetail = 'compact'
const listeners = new Set<() => void>()

export const protoState = () => ({ variant, mode, redesign, footerStyle, footerRule, footerLayout, detailSize })
/** Changes whenever the variant or the mode does, so a card drawn under another is drawn afresh. */
export const protoKey = () => `${mode}:${variant}:${redesign}:${footerStyle}:${footerRule}:${footerLayout}:${detailSize}`

export function subscribeProto(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setProtoVariant(next: ProtoVariant): void {
  if (next === variant) return
  variant = next
  const url = new URL(location.href)
  url.searchParams.set(param, next)
  history.replaceState(history.state, '', url)
  for (const listener of listeners) listener()
}

export function setProtoMode(next: ScoreCardDetail): void {
  if (next === mode) return
  mode = next
  for (const listener of listeners) listener()
}

export type CardDetail =
  | { kind: 'football'; possession: string | null; down: string; spot: string | null }
  | { kind: 'baseball'; possession: string | null; balls: number; strikes: number; outs: number; bases: [boolean, boolean, boolean] }

/** What a Detailed card adds for this game, or null (Compact, not Live, or a sport with nothing to add). */
export function cardDetail(game: Game): CardDetail | null {
  if (mode !== 'detailed') return null
  const parts = situationParts(game)
  if (!parts) return null
  const possession = game.situation?.possession ?? null
  if (parts.kind === 'football') return { kind: 'football', possession, down: shortDown(parts.down), spot: parts.spot }
  return { kind: 'baseball', possession, balls: parts.balls, strikes: parts.strikes, outs: parts.outs, bases: parts.bases }
}

/** "3rd & 7" stays; "1st & Goal" shortens to "1st & G" so it fits the room kept for the longest down. */
function shortDown(down: string): string {
  return down.replace(/&\s*Goal/i, '& G').replace(/\s+/g, ' ').trim()
}

function el(className: string, text = ''): HTMLElement {
  const element = document.createElement('span')
  element.className = className
  element.textContent = text
  return element
}

/**
 * Text that keeps room for its longest form (`reserve`) from the start: the card's width is set when it's
 * first drawn, so a down or a spot that grows later would overflow it otherwise.
 */
function reserved(className: string, text: string, reserve: string): HTMLElement {
  const box = el(`${className} proto-reserved`)
  box.dataset.reserve = reserve
  box.append(el('proto-reserved__text', text))
  return box
}

/** The longest down ("4th & 10"), and the longest spot: a four-letter abbreviation and its yard line. */
const longestDown = '4TH & 10'
const longestSpot = 'NAVY 44'

/** "3rd & 7" as "3&7", "1st & G" as "1&G". */
function shortestDown(down: string): string {
  return down.replace(/^(\d)\D*\s*&\s*/, '$1&')
}

function diamond(bases: [boolean, boolean, boolean]): HTMLElement {
  const box = el('proto-diamond')
  // Second at the top, third at the left, first at the right.
  for (const [base, on] of [[2, bases[1]], [3, bases[2]], [1, bases[0]]] as const) {
    const square = el(`proto-base proto-base--${base}`)
    if (on) square.dataset.on = ''
    box.append(square)
  }
  return box
}

function outs(count: number): HTMLElement {
  const box = el('proto-outs')
  for (let i = 0; i < 3; i++) {
    const dot = el('proto-out')
    if (i < count) dot.dataset.on = ''
    box.append(dot)
  }
  return box
}

const count = (d: { balls: number; strikes: number }) => el('proto-count', `${d.balls}-${d.strikes}`)

/**
 * Puts the detail into a drawn card for the current variant, taking out any drawn before. `rows` are the
 * card's rows, top first, with each one's label (its abbreviation) and possession place.
 */
type ProtoRows = ReadonlyArray<{ element: HTMLElement; label: string; possession: HTMLElement | null }>

/**
 * Draws the prototype into a drawn card: a redesign for a two-sided game (see redesigns), or today's card
 * with round 1's detail. A field or a fight card keeps today's card.
 */
export function drawProto(card: HTMLElement, detail: CardDetail | null, rows: ProtoRows, sides: boolean): void {
  const on = sides && rows.length === 2 && redesign !== 'now'
  card.classList.remove('rd', ...redesigns.map((r) => `rd--${r}`))
  for (const old of card.querySelectorAll('.rd-detail')) old.remove()
  rows.forEach((row, i) => (on ? (row.element.dataset.rdRow = String(i)) : delete row.element.dataset.rdRow))
  if (!on) {
    drawCardDetail(card, detail, rows)
    return
  }
  drawCardDetail(card, null, rows)
  card.classList.add('rd', `rd--${redesign}`)
  if (!detail) return
  const box = el('rd-detail')
  if (detail.kind === 'football') box.append(reserved('proto-down', detail.down, longestDown))
  else box.append(diamond(detail.bases), count(detail), outs(detail.outs))
  // Under the clock, in its column.
  card.querySelector('.score-card__header')?.append(box)
}

function drawCardDetail(card: HTMLElement, detail: CardDetail | null, rows: ProtoRows): void {
  for (const old of card.querySelectorAll('.proto-detail')) old.remove()
  card.classList.remove(...protoVariants.map((v) => `proto-card--${v}`))
  card.classList.toggle('proto-card--has-detail', !!detail)
  card.classList.remove(...footerStyles.map((f) => `fs--${f}`), 'fs-rule', ...footerLayouts.map((l) => `fl--${l}`), ...detailSizes.map((d) => `ds--${d}`))
  // Round 4: the clock's place, on every card, Compact (no detail) as well as Detailed.
  if (variant === 'B') {
    card.classList.add(`fs--${footerStyle}`, `fl--${footerLayout}`)
    // Centered is two lines, with its own centering on top.
    if (footerLayout === 'below2c') card.classList.add('fl--below2')
    if (footerRule) card.classList.add('fs-rule')
    card.classList.add(`ds--${detailSize}`)
  }
  if (!detail) return
  card.classList.add(`proto-card--${variant}`)
  const header = card.querySelector('.score-card__header')
  const lastRow = rows.at(-1)?.element
  if (variant === 'A') {
    const box = el('proto-detail proto-detail--header')
    if (detail.kind === 'football') box.append(reserved('proto-down', detail.down, longestDown))
    else box.append(count(detail), outs(detail.outs), diamond(detail.bases))
    header?.append(box)
  } else if (variant === 'B' || variant === 'E' || variant === 'F') {
    const box = el('proto-detail proto-detail--footer')
    if (detail.kind === 'football') {
      if (variant === 'B' && footerLayout === 'below1') box.append(reserved('proto-down', detail.down, longestDown))
      else if (variant === 'B') box.append(reserved('proto-down', detail.down, longestDown), reserved('proto-spot', detail.spot ?? '', longestSpot))
      else if (variant === 'E') box.append(reserved('proto-down', detail.down, longestDown))
      else box.append(reserved('proto-down', shortestDown(detail.down), '4&10'), reserved('proto-spot', detail.spot ?? '', longestSpot))
    } else {
      box.append(diamond(detail.bases), count(detail), outs(detail.outs))
    }
    // Round 4: on one line with the clock, in its header (moved under the scores, see fl--below1).
    if (variant === 'B' && footerLayout === 'below1') header?.append(box)
    else lastRow?.after(box)
  } else if (variant === 'C') {
    const box = el('proto-detail proto-detail--side')
    if (detail.kind === 'football') {
      const [down, distance = ''] = detail.down.split(' & ')
      box.append(el('proto-down', down), el('proto-distance', distance ? `& ${distance}` : ''))
    } else {
      const top = el('proto-side-top')
      top.append(diamond(detail.bases))
      const bottom = el('proto-side-bottom')
      bottom.append(count(detail), outs(detail.outs))
      box.append(top, bottom)
    }
    lastRow?.after(box)
  } else {
    const row = rows.find((r) => r.label === detail.possession) ?? rows[0]
    const chip = el('proto-detail proto-detail--chip')
    if (detail.kind === 'football') chip.append(el('proto-down', detail.down.replace(' & ', '&')))
    else chip.append(count(detail), outs(detail.outs), diamond(detail.bases))
    if (row?.possession) row.possession.append(chip)
    else row?.element.querySelector('.score-card__abbreviation')?.after(chip)
  }
}
