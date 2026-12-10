// PROTOTYPE, throwaway: on a phone, the rail as today's single Menu button, or the rail's own column of
// buttons as desktops and tablets have it. ?phoneRailProto=A..C; A is today's. The variant lives in the
// URL alone. `[` and `]` cycle.
import { useSyncExternalStore } from 'react'

export const phoneRailVariants = [
  { key: 'A', name: 'Menu button (today)' },
  { key: 'B', name: 'Rail' },
  { key: 'C', name: 'Slim rail' },
] as const
export type PhoneRailVariant = (typeof phoneRailVariants)[number]['key']

const param = 'phoneRailProto'
const listeners = new Set<() => void>()

function read(): PhoneRailVariant | null {
  if (!import.meta.env.DEV) return null
  const value = new URLSearchParams(window.location.search).get(param)
  if (value === null) return null
  return phoneRailVariants.some((variant) => variant.key === value) ? (value as PhoneRailVariant) : 'A'
}

function write(variant: PhoneRailVariant) {
  const url = new URL(window.location.href)
  url.searchParams.set(param, variant)
  window.history.replaceState(window.history.state, '', url)
  applyClass()
  listeners.forEach((listener) => listener())
}

/** The variant on <html>, for the CSS (see phoneRailPrototype.css). */
function applyClass() {
  const variant = read()
  for (const { key } of phoneRailVariants) document.documentElement.classList.toggle(`phone-rail-proto-${key}`, variant === key)
}
applyClass()

export function subscribePhoneRailVariant(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The variant picked, or null without the param. */
export function phoneRailVariant(): PhoneRailVariant | null {
  return read()
}

export function usePhoneRailVariant(): PhoneRailVariant | null {
  return useSyncExternalStore(subscribePhoneRailVariant, read)
}

/** Whether the variant shows the rail's column on a phone, in place of the Menu button. */
export function phoneShowsRail(): boolean {
  const variant = read()
  return variant === 'B' || variant === 'C'
}

export function cycle(current: PhoneRailVariant, by: number) {
  const index = phoneRailVariants.findIndex((variant) => variant.key === current)
  write(phoneRailVariants[(index + by + phoneRailVariants.length) % phoneRailVariants.length].key)
}
