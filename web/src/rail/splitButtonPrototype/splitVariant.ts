// PROTOTYPE, throwaway: one rail button holding both of a choice's icons, the one showing lit,
// ?splitProto=A..E. A is today's buttons; B to E draw Feed (live / Past events) and Top Events /
// My leagues each as one button with two icons and a separator. The variant lives in the URL alone.
// `[` and `]` cycle.
import { useSyncExternalStore } from 'react'

export const splitVariants = [
  { key: 'A', name: 'Today' },
  { key: 'B', name: 'Stacked halves, lit icon red' },
  { key: 'C', name: 'Stacked segments, lit half filled red' },
  { key: 'D', name: 'Side by side in one square' },
  { key: 'E', name: 'Diagonal, a click switches' },
] as const
export type SplitVariant = (typeof splitVariants)[number]['key']

const param = 'splitProto'
const listeners = new Set<() => void>()

function read(): SplitVariant | null {
  if (!import.meta.env.DEV) return null
  const value = new URLSearchParams(window.location.search).get(param)
  if (value === null) return null
  return splitVariants.some((variant) => variant.key === value) ? (value as SplitVariant) : 'A'
}

function write(variant: SplitVariant) {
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
export function useSplitVariant(): SplitVariant | null {
  return useSyncExternalStore(subscribe, read)
}

export function cycle(current: SplitVariant, by: number) {
  const index = splitVariants.findIndex((variant) => variant.key === current)
  write(splitVariants[(index + by + splitVariants.length) % splitVariants.length].key)
}
