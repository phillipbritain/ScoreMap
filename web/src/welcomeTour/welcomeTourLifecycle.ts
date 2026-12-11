import { useCallback, useEffect, useState } from 'react'
import type { SettingsStore } from '../settings/settingsStore'
import type { TourProgress } from './welcomeTour'

/**
 * The React connection for the welcome tour's lifecycle. Restores saved progress from the
 * settings store, persists changes, and exposes whether the deck is currently open.
 */
export function useWelcomeTour(store: Pick<SettingsStore, 'loadTourProgress' | 'saveTourProgress'>, revealed: boolean) {
  const [progress, setProgress] = useState<TourProgress>(() => store.loadTourProgress())

  useEffect(() => store.saveTourProgress(progress), [store, progress])

  const finish = useCallback(() => setProgress('finished'), [])
  const restart = useCallback(() => setProgress('active'), [])

  return {
    /** Whether the tour deck is visible right now (only after the globe is revealed). */
    open: revealed && progress === 'active',
    finish,
    restart,
  }
}
