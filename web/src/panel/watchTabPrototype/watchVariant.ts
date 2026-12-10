// PROTOTYPE, throwaway: looks for the event panel's Watch tab, ?watchProto=A..E. A is today's tab; B to E
// rework its watch strip and highlights to look tidier and fit a phone's short pane. The variant lives in the
// URL alone. `[` and `]` cycle.
import { useSyncExternalStore } from 'react'

export const watchVariants = [
  { key: 'A', name: 'Today' },
  { key: 'B', name: 'One line, slim rows' },
  { key: 'C', name: 'Sections, logo grid' },
  { key: 'D', name: 'Highlight reel' },
  { key: 'E', name: 'Featured highlight' },
] as const
export type WatchVariant = (typeof watchVariants)[number]['key']

const param = 'watchProto'
const listeners = new Set<() => void>()

function read(): WatchVariant | null {
  if (!import.meta.env.DEV) return null
  const value = new URLSearchParams(window.location.search).get(param)
  if (value === null) return null
  return watchVariants.some((variant) => variant.key === value) ? (value as WatchVariant) : 'A'
}

function write(variant: WatchVariant) {
  const url = new URL(window.location.href)
  url.searchParams.set(param, variant)
  window.history.replaceState(window.history.state, '', url)
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The variant picked, or null without the param. */
export function useWatchVariant(): WatchVariant | null {
  return useSyncExternalStore(subscribe, read)
}

export function cycle(current: WatchVariant, by: number) {
  const index = watchVariants.findIndex((variant) => variant.key === current)
  write(watchVariants[(index + by + watchVariants.length) % watchVariants.length].key)
}
