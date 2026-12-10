// PROTOTYPE, throwaway: the phone Menu's Top Events / My Leagues choice, in looks that say it's a choice
// and which one shows. ?showProto=A, B, B2, C, D, E; A is today's slider. The variant lives in the URL alone. `[` and
// `]` cycle.
import { useSyncExternalStore } from 'react'

export const showChoiceVariants = [
  { key: 'A', name: 'Slider (today)' },
  { key: 'B', name: 'Headed segments with icons' },
  { key: 'B2', name: 'Headed segments, glass thumb' },
  { key: 'C', name: 'Checked rows' },
  { key: 'D', name: 'Radio tiles' },
  { key: 'E', name: 'Top Events switch' },
] as const
export type ShowChoiceVariant = (typeof showChoiceVariants)[number]['key']

const param = 'showProto'
const listeners = new Set<() => void>()

function read(): ShowChoiceVariant | null {
  if (!import.meta.env.DEV) return null
  const value = new URLSearchParams(window.location.search).get(param)
  if (value === null) return null
  return showChoiceVariants.some((variant) => variant.key === value) ? (value as ShowChoiceVariant) : 'A'
}

function write(variant: ShowChoiceVariant) {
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
export function useShowChoiceVariant(): ShowChoiceVariant | null {
  return useSyncExternalStore(subscribe, read)
}

export function cycle(current: ShowChoiceVariant, by: number) {
  const index = showChoiceVariants.findIndex((variant) => variant.key === current)
  write(showChoiceVariants[(index + by + showChoiceVariants.length) % showChoiceVariants.length].key)
}
