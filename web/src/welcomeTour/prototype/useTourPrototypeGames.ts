import { useEffect, useMemo, useState } from 'react'
import { tourCamera, tourGames, tourGameToTry, type TourScreen } from '../tourGames'
import { tourPlayStart, tourPlayTick, type TourPlayState } from '../tourPlay'
import { fetchVenuePhotos, withVenuePhotos } from '../tourVenuePhotos'
import { withPrototypeHotGame } from './tourPrototype'

const playIntervalMs = 2000

function currentTourScreen(): TourScreen {
  if (window.matchMedia('(max-width: 640px)').matches) return 'phone'
  return window.matchMedia('(orientation: landscape) and (max-height: 500px)').matches ? 'short' : 'wide'
}

/**
 * Self-contained in-memory tour games & live play ticker for `?tourProto=` mode,
 * so the prototype always shows live-updating Tour events (plus a Hot event) regardless
 * of whether the viewer already completed the production welcome tour.
 */
export function useTourPrototypeGames(active: boolean, openGameId: string | null) {
  const [play, setPlay] = useState<TourPlayState>(() => tourPlayStart(active ? tourGames(Date.now()) : []))

  useEffect(() => {
    if (!active) return
    const initial = tourGames(Date.now())
    void fetchVenuePhotos(initial).then((photos) => {
      if (!photos.size) return
      setPlay((current) => ({ ...current, games: withVenuePhotos(current.games, photos) }))
    })
  }, [active])

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => {
      setPlay((current) => (current.games.length ? tourPlayTick(current, openGameId, performance.now(), false) : current))
    }, playIntervalMs)
    return () => window.clearInterval(timer)
  }, [active, openGameId])

  const games = useMemo(() => (active ? withPrototypeHotGame(play.games) : null), [active, play.games])
  const camera = useMemo(() => tourCamera(currentTourScreen()), [])

  return {
    games,
    justHappened: play.changes,
    camera,
    gameToTry: tourGameToTry,
  }
}
