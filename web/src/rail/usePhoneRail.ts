import { useSyncExternalStore } from 'react'
import { phoneRailQuery } from './railControls'

function subscribePhoneRail(onChange: () => void): () => void {
  const query = window.matchMedia(phoneRailQuery)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

/** Whether the current viewport uses the phone single-button Menu rail (see phoneRailQuery). */
export function usePhoneRail(): boolean {
  return useSyncExternalStore(subscribePhoneRail, () => window.matchMedia(phoneRailQuery).matches)
}
