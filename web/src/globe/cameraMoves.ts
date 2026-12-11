import { LngLat } from './renderer/geometry'
import type { EaseToOptions, RendererMap, MapMovementEvent } from './renderer/rendererMap'
import type { PlacedGame } from '../games/placedGames'
import type { ScoreCardMarkers } from './scoreCardMarkers'
import { clearCenter, type ScreenBox } from './panelClearance'
import { zoomApart } from './clusterZoom'
import { centerLatitude, zoomAt, zoomAtEquator } from './zoomLevels'

/**
 * Whether selecting a game leaves the camera where it is, turns the globe to center the game clear of
 * its panel at the zoom it has, zooming in only as far as its pin shows apart from any card cluster (a
 * pick from the events list), or centers it there zoomed in to where its score card has room.
 */
export type SelectionIntent = 'still' | 'pan' | 'center'

interface CameraMovesOptions {
  game: (gameId: string) => PlacedGame | undefined
  cards: Pick<ScoreCardMarkers, 'shows'>
  onPick: (gameId: string) => void
  onSelection: (gameId: string | null) => void
}

/**
 * Selection intent and its camera moves. A pick from the events list opens the panel first; select supplies its
 * box once React has put it on the page. All repeated moves share one pending completion, stopped
 * by a new selection, another camera move or disposal. MapLibre remains the camera itself.
 */
export class CameraMoves {
  private readonly map: RendererMap
  private readonly options: CameraMovesOptions
  private selectedGameId: string | null = null
  private pendingPick: string | null = null
  private completion: (() => void) | null = null
  private destroyed = false

  constructor(map: RendererMap, options: CameraMovesOptions) {
    this.map = map
    this.options = options
    map.on('movestart', this.moved)
    map.on('move', this.moved)
  }

  /** A pick from the events list: asks for its panel, or pans to it at once if that panel is already open. */
  pickGame(gameId: string, panel: ScreenBox | null): void {
    if (this.destroyed) return
    this.cancel()
    this.pendingPick = gameId
    this.options.onPick(gameId)
    if (this.selectedGameId === gameId) this.select(gameId, panel)
  }

  /** The current selection and its rendered panel, or a selection with an explicit camera intent. */
  select(gameId: string | null, panel: ScreenBox | null, intent?: SelectionIntent): void {
    if (this.destroyed) return
    const move = intent ?? (gameId !== null && this.pendingPick === gameId ? 'pan' : 'still')
    this.pendingPick = null
    const changed = gameId !== this.selectedGameId
    if (!changed && move === 'still') return
    this.cancel()
    this.selectedGameId = gameId
    if (changed) this.options.onSelection(gameId)
    if (move === 'still') return
    const game = gameId === null ? undefined : this.options.game(gameId)
    if (game && move === 'pan') this.pan(game, panel)
    else if (game) this.center(game, panel)
  }

  /** A different camera command or changed zoom limits retires the pending retry. */
  cancel(): void {
    this.pendingPick = null
    if (this.completion) this.map.off('idle', this.completion)
    this.completion = null
  }

  destroy(): void {
    this.destroyed = true
    this.pendingPick = null
    this.cancel()
    this.map.off('movestart', this.moved)
    this.map.off('move', this.moved)
  }

  private readonly moved = (event: MapMovementEvent & { cameraMoves?: CameraMoves }) => {
    if (event.cameraMoves !== this) this.cancel()
  }

  /** One ease and retry while centering the selected game. */
  private ease(options: EaseToOptions & { zoom: number }, again: () => void): void {
    this.cancel()
    this.map.easeTo(options, { cameraMoves: this })
    const completed = () => {
      if (this.completion !== completed) return
      this.completion = null
      if (this.destroyed || Math.abs(this.map.getZoom() - options.zoom) >= 0.01 || options.zoom >= this.map.getMaxZoom()) return
      again()
    }
    this.completion = completed
    this.map.once('idle', completed)
  }

  /** Where to center a game clear of its panel: the venue, and the offset from the globe's middle. */
  private target(game: PlacedGame, panel: ScreenBox | null): { center: LngLat; offset: [number, number] } {
    const globe = this.map.getContainer().getBoundingClientRect()
    const { x, y } = clearCenter(globe, panel)
    return {
      center: new LngLat(game.venue.longitude, game.venue.latitude),
      offset: [x - (globe.left + globe.width / 2), y - (globe.top + globe.height / 2)],
    }
  }

  /**
   * Turns the globe to center the game clear of its panel and, while the game is in a card cluster, zooms
   * in with it, in one move, to where its pin shows apart from the cluster's other venues (see zoomApart).
   * Should it still be in one once there, it zooms in on from there a step at a time.
   */
  private pan(game: PlacedGame, panel: ScreenBox | null): void {
    const zoom = this.zoomApart(game)
    // Longer the further it zooms, so a big zoom doesn't rush.
    const duration = Math.min(1600, 600 + 250 * (zoom - this.map.getZoom()))
    this.ease({ ...this.target(game, panel), zoom, duration }, () => {
      if (this.inCardCluster(game.id)) this.center(game, panel, this.inCardCluster, this.atEquator() + 1)
    })
  }

  /** The zoom that shows the game's pin apart from the rest of its card cluster, or the zoom it has when in none. */
  private zoomApart(game: PlacedGame): number {
    const zoom = this.map.getZoom()
    const showing = this.options.cards.shows(game.id)
    if (showing.as !== 'inCardCluster') return zoom
    const onScreen = ({ venue }: PlacedGame) => this.map.project([venue.longitude, venue.latitude])
    const others = showing.cardCluster.filter((id) => id !== game.id).flatMap((id) => this.options.game(id) ?? [])
    return zoomApart(onScreen(game), others.map(onScreen), zoom, this.map.getMaxZoom())
  }

  /**
   * Centers the game clear of its panel, the globe the same size, then zooms in a step at a time while
   * it's still hidden (by default, until its score card has room).
   */
  private center(game: PlacedGame, panel: ScreenBox | null, hidden = this.hasNoRoom, atEquator = this.atEquator()): void {
    const { center, offset } = this.target(game, panel)
    const view = { height: this.map.getContainer().clientHeight, fov: this.map.getVerticalFieldOfView() }
    const zoom = Math.min(this.map.getMaxZoom(), zoomAt(centerLatitude(center.lat, offset[1], atEquator, view), atEquator))
    this.ease({ center, offset, zoom, duration: 600 }, () => {
      if (hidden(game.id)) this.center(game, panel, hidden, atEquator + 1)
    })
  }

  private readonly hasNoRoom = (gameId: string): boolean => {
    const showing = this.options.cards.shows(gameId)
    return showing.as === 'inCardCluster' || showing.as === 'smallPin'
  }

  private readonly inCardCluster = (gameId: string): boolean => this.options.cards.shows(gameId).as === 'inCardCluster'

  private atEquator(): number {
    return zoomAtEquator({ zoom: this.map.getZoom(), latitude: this.map.getCenter().lat })
  }
}
