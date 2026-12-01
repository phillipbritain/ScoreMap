// PROTOTYPE (throwaway, #519): the new look, split view with an events list, globe view and neon
// purple, behind ?lookProto=. Dev runs only. Four axes, each its own segment in the switcher bar at the
// top of the page (click one to cycle it); [ and ] cycle the presets, which set all four at once:
//   layout   side | stack     the globe and the list side by side on a wide screen (list ~400px) or stacked (a phone always stacks)
//   controls bar | rail       a slim top app bar, or today's rail on the globe minus Events
//   cards    glass | gradient | slate   the list card and score card style
//   earth    night | plain    the night-lights Earth (NASA Black Marble) or the plain map, in neon colors
// The URL holds the choice (?lookProto=A, or ?lookProto=side.bar.glass.night), never localStorage, so a
// changed default always shows. The view (split or globe) is the app's own state, kept in memory.
import { useSyncExternalStore } from 'react'
import json from '../theme/builtInTheme.json'
import { resolveTheme, type Theme } from '../theme/theme'

export const axes = {
  layout: ['side', 'stack'],
  controls: ['bar', 'rail'],
  cards: ['glass', 'gradient', 'slate'],
  earth: ['night', 'plain'],
} as const

export type Axis = keyof typeof axes
export type Look = { [A in Axis]: (typeof axes)[A][number] }
export type View = 'split' | 'globe'

const axisNames: Record<Axis, string> = { layout: 'Wide screen', controls: 'Controls', cards: 'Cards', earth: 'Earth' }
/** Each axis's short name on its pill, so the bar reads without hover tooltips (a phone has none). */
const axisLabels: Record<Axis, string> = { layout: 'Wide', controls: 'Controls', cards: 'Cards', earth: 'Earth' }

/** Presets [ and ] cycle through: each a coherent direction, structurally different from the next. */
const presets: { key: string; name: string; look: Look }[] = [
  { key: 'A', name: 'Side by side, top bar, glass, night', look: { layout: 'side', controls: 'bar', cards: 'glass', earth: 'night' } },
  { key: 'B', name: 'Stacked, top bar, gradient, night', look: { layout: 'stack', controls: 'bar', cards: 'gradient', earth: 'night' } },
  { key: 'C', name: 'Side by side, rail, slate, plain', look: { layout: 'side', controls: 'rail', cards: 'slate', earth: 'plain' } },
  { key: 'D', name: 'Stacked, rail, glass, plain', look: { layout: 'stack', controls: 'rail', cards: 'glass', earth: 'plain' } },
]

const param = 'lookProto'
const params = new URLSearchParams(typeof location === 'undefined' ? '' : location.search)

/** Whether the prototype is on: a dev run with ?lookProto= in its URL. */
export const lookPrototypeOn = import.meta.env.DEV && params.has(param)

function parse(value: string | null): Look {
  const preset = presets.find(({ key }) => key.toLowerCase() === value?.toLowerCase())
  if (preset) return preset.look
  const parts = (value ?? '').split('.')
  const look = { ...presets[0].look }
  ;(Object.keys(axes) as Axis[]).forEach((axis, i) => {
    if ((axes[axis] as readonly string[]).includes(parts[i])) (look as Record<Axis, string>)[axis] = parts[i]
  })
  return look
}

const encode = (look: Look) => (Object.keys(axes) as Axis[]).map((axis) => look[axis]).join('.')
const presetOf = (look: Look) => presets.find((preset) => encode(preset.look) === encode(look))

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
  const earthChanged = next.look.earth !== state.look.earth
  state = next
  const url = new URL(location.href)
  url.searchParams.set(param, presetOf(state.look)?.key ?? encode(state.look))
  history.replaceState(history.state, '', url)
  // The night lights are built into the globe's style as it's made (see globeStyle): reload for them.
  if (earthChanged) {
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
export const nightLightsOn = () => lookPrototypeOn && state.look.earth === 'night'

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

/** The built-in theme recolored neon purple: deep indigo surfaces, violet accents, a purple-tinted halo. */
export function neonTheme(): Theme {
  const neon = structuredClone(json) as typeof json
  neon.colors.navy.base = '#4a3aa0'
  neon.colors.gold.base = '#c77dff'
  neon.colors.offWhite.base = '#f3f0ff'
  const globe = neon.components.Globe
  globe.surface = '#1d1650'
  globe.sea = '#0a0626'
  globe.halo.inner.color = '#8a5cff'
  globe.halo.outer.color = '#5a22c8'
  neon.components.ScoreCard.fill = '#1a1240'
  neon.components.Sky.color = '#07041a'
  neon.palette.background = { default: '#0b0720', paper: '#161036' }
  const result = resolveTheme(neon)
  if (!result.ok) throw new Error(result.problems.join('\n'))
  return result.theme
}

// The switcher bar: a segment per axis, the preset (or "custom") first. Kept clear of the bottom
// sheets (the event panel, phone popovers), at the top, under the top app bar when it shows.
let bar: HTMLDivElement | null = null

function renderBar() {
  if (!bar) return
  const { look } = state
  const preset = presetOf(look)
  bar.style.top = look.controls === 'bar' ? '60px' : '8px'
  const button = (text: string, title: string, onClick: () => void, strong = false) => {
    const b = document.createElement('button')
    b.textContent = text
    b.title = title
    b.style.cssText = `border:0;background:${strong ? '#2b1a66' : '#eee'};color:${strong ? '#fff' : '#111'};border-radius:999px;padding:3px 8px;cursor:pointer;font:600 12px system-ui`
    b.onclick = onClick
    return b
  }
  const step = (by: number) => () => {
    const at = presets.findIndex(({ key }) => key === preset?.key)
    const next = presets[(Math.max(at, by > 0 ? -1 : 0) + by + presets.length) % presets.length]
    set({ ...state, look: next.look })
  }
  bar.replaceChildren(
    button('‹', 'Previous preset ([)', step(-1)),
    button(preset ? `Preset ${preset.key}` : 'Custom', preset?.name ?? 'Custom mix', () => {}, true),
    ...(Object.keys(axes) as Axis[]).map((axis) =>
      button(`${axisLabels[axis]}: ${look[axis]}`, `${axisNames[axis]}: click to cycle (${axes[axis].join(' / ')})`, () => {
        const options = axes[axis] as readonly string[]
        const next = options[(options.indexOf(look[axis]) + 1) % options.length]
        set({ ...state, look: { ...look, [axis]: next } })
      }),
    ),
    button('›', 'Next preset (])', step(1)),
  )
}

export function startLookPrototype() {
  if (!lookPrototypeOn) return
  bar = document.createElement('div')
  bar.className = 'look-proto-bar'
  bar.style.cssText =
    'position:fixed;left:50%;transform:translateX(-50%);z-index:99999;display:flex;align-items:center;gap:4px;' +
    // Wraps onto a second line on a phone, rather than scrolling, so every pill shows.
    'padding:3px 4px;border-radius:16px;background:#fff;box-shadow:0 2px 12px #0008;white-space:nowrap;flex-wrap:wrap;justify-content:center;' +
    'width:max-content;max-width:calc(100vw - 16px)'
  document.body.append(bar)
  renderBar()
  window.addEventListener('keydown', (event) => {
    if ((event.target as HTMLElement).closest('input, textarea, [contenteditable]')) return
    const end = event.key === '[' ? bar?.firstElementChild : event.key === ']' ? bar?.lastElementChild : null
    if (end instanceof HTMLButtonElement) end.click()
  })
}
