import { useSyncExternalStore } from 'react'
import { phoneShowsRail, subscribePhoneRailVariant } from './phoneRailPrototype/phoneRailVariant'
import { phoneRailQuery } from './railControls'

function subscribePhoneRail(onChange: () => void): () => void {
  const query = window.matchMedia(phoneRailQuery)
  query.addEventListener('change', onChange)
  // PROTOTYPE: ?phoneRailProto=B or C shows the rail's column on a phone.
  const unsubscribe = subscribePhoneRailVariant(onChange)
  return () => {
    query.removeEventListener('change', onChange)
    unsubscribe()
  }
}

/** Whether the current viewport uses the phone single-button Menu rail (see phoneRailQuery). */
export function usePhoneRail(): boolean {
  return useSyncExternalStore(subscribePhoneRail, () => window.matchMedia(phoneRailQuery).matches && !phoneShowsRail())
}
