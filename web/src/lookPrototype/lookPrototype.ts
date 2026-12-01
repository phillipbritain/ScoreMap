// PROTOTYPE (throwaway, #519): the new look, split view with an events list, globe view and neon
// purple, behind ?lookProto=. Dev runs only. Locked in by the maintainer: the list beside the globe on a
// wide screen (~400px), glass cards and the plain map. Still open, each a pill in the switcher bar at the
// top of the page (click one to cycle it); [ and ] cycle the color scheme:
//   palette  royal (the maintainer's pick, first) | neon | ultraviolet | electric | dusk   the color scheme
//   controls bar | rail       a slim top app bar, or today's rail on the globe minus Events
// The URL holds the choice (?lookProto=neon.bar), never localStorage, so a changed default always shows.
// The view (split or globe) is the app's own state, kept in memory.
import { useSyncExternalStore } from 'react'
import json from '../theme/builtInTheme.json'
import { resolveTheme, type Theme } from '../theme/theme'

// An axis with one option is locked in: it stays off the switcher bar.
export const axes = {
  palette: ['royal', 'neon', 'ultraviolet', 'electric', 'dusk'],
  controls: ['bar', 'rail'],
  layout: ['side'],
  cards: ['glass'],
  earth: ['plain'],
} as const

export type Axis = keyof typeof axes
export type Look = { [A in Axis]: (typeof axes)[A][number] }
export type View = 'split' | 'globe'

const axisNames: Record<Axis, string> = { palette: 'Colors', layout: 'Wide screen', controls: 'Controls', cards: 'Cards', earth: 'Earth' }
/** Each axis's short name on its pill, so the bar reads without hover tooltips (a phone has none). */
const axisLabels: Record<Axis, string> = { palette: 'Colors', layout: 'Wide', controls: 'Controls', cards: 'Cards', earth: 'Earth' }
const open = (Object.keys(axes) as Axis[]).filter((axis) => axes[axis].length > 1)

const param = 'lookProto'
const params = new URLSearchParams(typeof location === 'undefined' ? '' : location.search)

/** Whether the prototype is on: a dev run with ?lookProto= in its URL. */
export const lookPrototypeOn = import.meta.env.DEV && params.has(param)

/** Each axis's first option, unless the URL names another (in any order, so older links still open). */
function parse(value: string | null): Look {
  const parts = (value ?? '').toLowerCase().split('.')
  const look = Object.fromEntries((Object.keys(axes) as Axis[]).map((axis) => [axis, axes[axis][0]])) as Record<Axis, string>
  for (const axis of open) {
    const named = parts.find((part) => (axes[axis] as readonly string[]).includes(part))
    if (named) look[axis] = named
  }
  return look as Look
}

const encode = (look: Look) => open.map((axis) => look[axis]).join('.')

interface State {
  look: Look
  view: View
}

let state: State = { look: parse(params.get(param)), view: 'split' }
const listeners = new Set<() => void>()

export function subscribeLook(listener: () => void): () => void {
  if (!lookPrototypeOn) return () => {}
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function set(next: State) {
  const reload = next.look.earth !== state.look.earth || next.look.palette !== state.look.palette
  state = next
  const url = new URL(location.href)
  url.searchParams.set(param, encode(state.look))
  history.replaceState(history.state, '', url)
  // The night lights and the color scheme are built into the globe's style and the theme as they're made
  // (see globeStyle and main.tsx): reload for them.
  if (reload) {
    location.reload()
    return
  }
  renderBar()
  listeners.forEach((listener) => listener())
}

export function setView(view: View) {
  set({ ...state, view })
}

/** The prototype's state, or null when it's off. */
export function useLookPrototype(): State | null {
  const now = useSyncExternalStore(subscribeLook, () => state)
  return lookPrototypeOn ? now : null
}

/** In split view, how many score cards may show: one per pinned score card among these; null otherwise. */
export function lookCardLimit(gameIds: ReadonlySet<string>, pinned: readonly string[]): number | null {
  if (!lookPrototypeOn || state.view === 'globe') return null
  return pinned.filter((gameId) => gameIds.has(gameId)).length
}

/** Whether the plain map gives way to the night lights (see globeStyle). */
export const nightLightsOn = () => lookPrototypeOn && (state.look.earth as string) === 'night' // off: the plain map is locked in

/** NASA GIBS' VIIRS Black Marble (2016), Web Mercator tiles to zoom 8. License and terms still to check, as ADR-0022 did for EOX. */
export const nightLightsTiles =
  'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png'

/** One fixed color per sport (ScoreMap's 11), picked to stand apart on deep indigo. */
export const sportColors: Record<string, string> = {
  Football: '#ff7a45',
  Basketball: '#ffc53d',
  Baseball: '#ff4d6d',
  Hockey: '#5cd6ff',
  Soccer: '#3dff9a',
  Cricket: '#c6ff4d',
  Rugby: '#2fd4b4',
  Tennis: '#ff6bd6',
  Racing: '#b8c4ff',
  Golf: '#4d8bff',
  MMA: '#b06bff',
}

/** The theme's colors for each color scheme: the globe, score cards and panels (the look's own are in lookPrototype.css). */
const palettes: Record<(typeof axes)['palette'][number], { navy: string; accent: string; text: string; land: string; sea: string; haloInner: string; haloOuter: string; card: string; sky: string; page: string; paper: string }> = {
  neon: { navy: '#4a3aa0', accent: '#c77dff', text: '#f3f0ff', land: '#1d1650', sea: '#0a0626', haloInner: '#8a5cff', haloOuter: '#5a22c8', card: '#1a1240', sky: '#07041a', page: '#0b0720', paper: '#161036' },
  ultraviolet: { navy: '#6a1f8f', accent: '#ff5cc8', text: '#fff0fb', land: '#2a1040', sea: '#0d0418', haloInner: '#d14dff', haloOuter: '#8a1fa8', card: '#200c36', sky: '#080312', page: '#0d0516', paper: '#1c0c30' },
  electric: { navy: '#2f3aa8', accent: '#4de1ff', text: '#eef6ff', land: '#141a4f', sea: '#050824', haloInner: '#4d8bff', haloOuter: '#6a3cff', card: '#10163d', sky: '#03051a', page: '#060a20', paper: '#101638' },
  royal: { navy: '#3d2a8a', accent: '#ffc857', text: '#fbf7ff', land: '#1c1446', sea: '#090520', haloInner: '#7c5cff', haloOuter: '#c99a2e', card: '#17113a', sky: '#060316', page: '#0a061c', paper: '#150f32' },
  dusk: { navy: '#5a4f8f', accent: '#b9a3ff', text: '#f1eff8', land: '#24223e', sea: '#0e0d1a', haloInner: '#9d8cd6', haloOuter: '#4f4580', card: '#1d1b33', sky: '#0a0914', page: '#0f0e1c', paper: '#1a1830' },
}

/** The built-in theme recolored in the chosen color scheme: deep surfaces, bright accents, a tinted halo. */
export function neonTheme(): Theme {
  const colors = palettes[state.look.palette]
  const neon = structuredClone(json) as typeof json
  neon.colors.navy.base = colors.navy
  neon.colors.gold.base = colors.accent
  neon.colors.offWhite.base = colors.text
  const globe = neon.components.Globe
  globe.surface = colors.land
  globe.sea = colors.sea
  globe.halo.inner.color = colors.haloInner
  globe.halo.outer.color = colors.haloOuter
  neon.components.ScoreCard.fill = colors.card
  neon.components.Sky.color = colors.sky
  neon.palette.background = { default: colors.page, paper: colors.paper }
  const result = resolveTheme(neon)
  if (!result.ok) throw new Error(result.problems.join('\n'))
  return result.theme
}

// The switcher bar: a pill per open axis, between ‹ and › for the color scheme. Kept clear of the
// bottom sheets (the event panel, phone popovers), at the top, under the top app bar when it shows.
let bar: HTMLDivElement | null = null

function renderBar() {
  if (!bar) return
  const { look } = state
  bar.style.top = look.controls === 'bar' ? '60px' : '8px'
  const button = (text: string, title: string, onClick: () => void) => {
    const b = document.createElement('button')
    b.textContent = text
    b.title = title
    b.style.cssText = 'border:0;background:#fff;color:#111;border-radius:999px;padding:4px 9px;cursor:pointer;font:600 12px system-ui;box-shadow:0 2px 10px #0008;pointer-events:auto'
    b.onclick = onClick
    return b
  }
  const cycle = (axis: Axis, by: number) => () => {
    const options = axes[axis] as readonly string[]
    const next = options[(options.indexOf(look[axis]) + by + options.length) % options.length]
    set({ ...state, look: { ...look, [axis]: next } })
  }
  bar.replaceChildren(
    button('‹', 'Previous color scheme ([)', cycle('palette', -1)),
    ...open.map((axis) => button(`${axisLabels[axis]}: ${look[axis]}`, `${axisNames[axis]}: click to cycle (${axes[axis].join(' / ')})`, cycle(axis, 1))),
    button('›', 'Next color scheme (])', cycle('palette', 1)),
  )
}

export function startLookPrototype() {
  if (!lookPrototypeOn) return
  bar = document.createElement('div')
  bar.className = 'look-proto-bar'
  bar.style.cssText =
    // Loose pills, centered between the screen's top corners, which the scenario controls (left) and
    // the rail or Menu button (right) hold: the strip between the pills lets taps through to the globe.
    'position:fixed;left:60px;right:60px;z-index:99999;display:flex;align-items:center;justify-content:center;gap:4px;' +
    'flex-wrap:wrap;white-space:nowrap;pointer-events:none'
  document.body.append(bar)
  renderBar()
  window.addEventListener('keydown', (event) => {
    if ((event.target as HTMLElement).closest('input, textarea, [contenteditable]')) return
    const end = event.key === '[' ? bar?.firstElementChild : event.key === ']' ? bar?.lastElementChild : null
    if (end instanceof HTMLButtonElement) end.click()
  })
}
