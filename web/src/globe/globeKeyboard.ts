import type { RendererMap } from './renderer/rendererMap'
import { gameLabel } from '../games/gameLabel'
import { theme as defaultTheme, type Theme } from '../theme/tokens'
import type { DrawnCardCluster, DrawnSmallPin } from './cardLayoutLayers'
import { cardClusterReach } from './gameLayers'
import { behindGlobeTest } from './horizon'
import {
  isArrowDirection,
  nextMarkerInDirection,
  panOffsetForArrow,
  pickTabStop,
  recoverFocusTarget,
  type GlobeMarker,
} from './markerNavigation'
import type { PlacedCard } from './placedCard'
import type { ShownGames } from './scoreCardScene'

export interface GlobeKeyboardOptions {
  map: RendererMap
  theme?: Theme
  isReady: () => boolean
  onPan: (offset: [number, number]) => void
  onZoomIn: () => void
  onZoomOut: () => void
  onStopOrbit: () => void
  onReveal: (gameIds: readonly string[]) => void
}

export interface SyncMarkersInput {
  placed: ReadonlyMap<string, PlacedCard>
  /** The games shown, for whether a card's game still is and a small pin's label (see ShownGames). */
  games: ShownGames
  cardClusters: readonly DrawnCardCluster[]
  smallPins: readonly DrawnSmallPin[]
  screen: { width: number; height: number }
}

interface OverlayEntry {
  id: string
  button: HTMLButtonElement
  gameIds: readonly string[]
  /** The label, position and size last written to the button, so a frame that leaves them alone writes nothing. */
  label?: string
  transform?: string
  size?: string
}

/**
 * Keyboard navigation and single-Tab-stop management for the globe:
 * - Renders transparent, pointer-pass-through focusable buttons over card clusters and small pins
 *   so they can be reached by keyboard and activated with Enter/Space (venue clusters stay out).
 * - Maintains exactly one Tab stop inside the globe: the last focused on-screen marker, else the
 *   marker nearest the middle of the screen, else the bare globe canvas when no markers are on screen.
 * - Moves focus between markers with the arrow keys, panning when no marker lies in that direction,
 *   and zooms with +/-.
 * - Reconciles focus when the focused marker joins a card cluster, splits, goes off screen, or leaves.
 */
export class GlobeKeyboard {
  private readonly map: RendererMap
  private readonly container: HTMLElement
  private readonly canvas: HTMLCanvasElement
  private readonly overlay: HTMLDivElement
  private readonly options: GlobeKeyboardOptions
  private readonly controller = new AbortController()

  private readonly pinButtons = new Map<string, OverlayEntry>()
  private clusterButtons = new Map<string, OverlayEntry>()

  private markers: GlobeMarker[] = []
  private readonly elementById = new Map<string, HTMLButtonElement>()
  private readonly idByElement = new Map<Element, string>()
  private lastFocusedId: string | null = null
  /** The one element in the globe with tabIndex 0: a marker's button or the bare globe canvas. */
  private tabStop: HTMLElement
  private focusedBeforeSync: GlobeMarker | null = null
  private nextClusterButtonId = 0

  constructor(options: GlobeKeyboardOptions) {
    this.options = options
    this.map = options.map
    this.container = options.map.getContainer()
    this.canvas = options.map.getCanvas()
    this.tabStop = this.canvas
    this.overlay = document.createElement('div')
    this.overlay.className = 'globe-markers'
    this.container.append(this.overlay)

    const { signal } = this.controller
    this.container.addEventListener('focusin', this.onFocusIn, { signal })
    // Capture phase runs before the renderer's keyboard handler on .globe-renderer-canvas-container so
    // arrow keys and +/- on a focused marker aren't swallowed by the canvas's panning.
    this.container.addEventListener('keydown', this.onKeyDown, { capture: true, signal })
  }

  /** Snapshots which marker currently holds focus before a frame mutates or removes card elements. */
  beforeSync(): void {
    const active = document.activeElement
    const id = active ? this.idByElement.get(active) : undefined
    this.focusedBeforeSync = id ? (this.markers.find((marker) => marker.id === id) ?? null) : null
  }

  /** Updates overlay controls, reconciles focus after a marker leaves, and updates the one Tab stop. */
  afterSync({ placed, games, cardClusters, smallPins, screen }: SyncMarkersInput): void {
    const markers: GlobeMarker[] = []
    this.elementById.clear()
    this.idByElement.clear()

    const onScreen = (x: number, y: number, marginX = 0, marginY = 0) =>
      x + marginX >= 0 && y + marginY >= 0 && x - marginX <= screen.width && y - marginY <= screen.height
    const behindGlobe = behindGlobeTest(this.map)

    for (const [gameId, card] of placed) {
      const button = card.element as HTMLButtonElement
      // A hidden card keeps tabIndex -1: only the Tab stop has 0, and applyTabStops moves it off.
      if (card.inCardCluster || !card.offset || !games.game(gameId) || behindGlobe(card.lngLat)) continue
      const venue = this.map.project(card.lngLat)
      const cx = venue.x + card.offset.dx
      const cy = venue.y + card.offset.dy - card.height / 2
      if (!onScreen(cx, cy, card.width / 2, card.height / 2)) continue
      const id = `card:${gameId}`
      markers.push({ id, kind: 'card', x: cx, y: cy, gameIds: [gameId] })
      this.elementById.set(id, button)
      this.idByElement.set(button, id)
    }

    const theme = this.options.theme ?? defaultTheme
    const clusterDiameter = 2 * cardClusterReach(theme)
    const pinDiameter = Math.max(12, 2 * (theme.pin.live.core.radius + theme.pin.live.core.ring))

    this.syncSmallPins(smallPins, games, screen, pinDiameter, onScreen, behindGlobe, markers)
    this.syncCardClusters(cardClusters, clusterDiameter, onScreen, behindGlobe, markers)

    this.markers = markers
    this.reconcileFocus()
    this.applyTabStops(screen)
  }

  clear(): void {
    for (const entry of this.pinButtons.values()) entry.button.remove()
    this.pinButtons.clear()
    for (const entry of this.clusterButtons.values()) entry.button.remove()
    this.clusterButtons.clear()
    this.markers = []
    this.elementById.clear()
    this.idByElement.clear()
    this.focusedBeforeSync = null
    this.lastFocusedId = null
    this.setTabStop(this.canvas)
  }

  destroy(): void {
    this.controller.abort()
    this.clear()
    this.overlay.remove()
  }

  private syncSmallPins(
    smallPins: readonly DrawnSmallPin[],
    games: ShownGames,
    _screen: { width: number; height: number },
    diameter: number,
    onScreen: (x: number, y: number, mx?: number, my?: number) => boolean,
    behindGlobe: (lngLat: [number, number]) => boolean,
    markers: GlobeMarker[],
  ): void {
    const keep = new Set<string>()
    for (const pin of smallPins) {
      const game = games.game(pin.gameId)
      if (!game || behindGlobe(pin.lngLat)) continue
      const { x, y } = this.map.project(pin.lngLat)
      if (!onScreen(x, y, diameter / 2, diameter / 2)) continue
      const id = `pin:${pin.gameId}`
      keep.add(pin.gameId)
      let entry = this.pinButtons.get(pin.gameId)
      if (!entry) {
        const button = this.createOverlayButton('smallPin', id, () => this.options.onReveal([pin.gameId]))
        entry = { id, button, gameIds: [pin.gameId] }
        this.pinButtons.set(pin.gameId, entry)
        this.overlay.append(button)
      }
      updateOverlayButton(entry, `Small pin, ${gameLabel(game)}`, x, y, diameter)
      markers.push({ id, kind: 'smallPin', x, y, gameIds: entry.gameIds })
      this.elementById.set(id, entry.button)
      this.idByElement.set(entry.button, id)
    }
    for (const [gameId, entry] of this.pinButtons) {
      if (keep.has(gameId)) continue
      entry.button.remove()
      this.pinButtons.delete(gameId)
    }
  }

  private syncCardClusters(
    cardClusters: readonly DrawnCardCluster[],
    diameter: number,
    onScreen: (x: number, y: number, mx?: number, my?: number) => boolean,
    behindGlobe: (lngLat: [number, number]) => boolean,
    markers: GlobeMarker[],
  ): void {
    const visible: { cluster: DrawnCardCluster; x: number; y: number; signature: string }[] = []
    for (const cluster of cardClusters) {
      if (behindGlobe(cluster.lngLat)) continue
      const { x, y } = this.map.project(cluster.lngLat)
      if (!onScreen(x, y, diameter / 2, diameter / 2)) continue
      const signature = [...cluster.gameIds].sort().join(',')
      visible.push({ cluster, x, y, signature })
    }

    const oldBySignature = new Map<string, OverlayEntry>()
    const unusedOld = new Set<OverlayEntry>()
    let focusedOld: OverlayEntry | null = null
    for (const [signature, entry] of this.clusterButtons) {
      oldBySignature.set(signature, entry)
      unusedOld.add(entry)
      if (entry.button === document.activeElement) focusedOld = entry
    }

    const matched = new Map<number, OverlayEntry>()
    // First pass: exact game-set match preserves existing buttons.
    for (let i = 0; i < visible.length; i += 1) {
      const existing = oldBySignature.get(visible[i].signature)
      if (existing && unusedOld.has(existing)) {
        matched.set(i, existing)
        unusedOld.delete(existing)
      }
    }
    // Second pass: if a focused cluster gained or lost a game, reuse its button so focus stays put.
    if (focusedOld && unusedOld.has(focusedOld)) {
      const oldSet = new Set(focusedOld.gameIds)
      let bestIndex = -1
      let bestOverlap = 0
      for (let i = 0; i < visible.length; i += 1) {
        if (matched.has(i)) continue
        const overlap = visible[i].cluster.gameIds.filter((id) => oldSet.has(id)).length
        if (overlap > bestOverlap) {
          bestOverlap = overlap
          bestIndex = i
        }
      }
      if (bestIndex !== -1) {
        matched.set(bestIndex, focusedOld)
        unusedOld.delete(focusedOld)
      }
    }

    const nextMap = new Map<string, OverlayEntry>()
    for (let i = 0; i < visible.length; i += 1) {
      const { cluster, x, y, signature } = visible[i]
      let entry = matched.get(i)
      if (!entry) {
        const id = `cluster:${++this.nextClusterButtonId}`
        const button = this.createOverlayButton('cardCluster', id, () => this.options.onReveal(entry!.gameIds))
        entry = { id, button, gameIds: cluster.gameIds }
        this.overlay.append(button)
      } else {
        entry.gameIds = cluster.gameIds
      }
      updateOverlayButton(entry, `Card cluster, ${cluster.gameIds.length} events`, x, y, diameter)
      nextMap.set(signature, entry)
      markers.push({ id: entry.id, kind: 'cardCluster', x, y, gameIds: cluster.gameIds })
      this.elementById.set(entry.id, entry.button)
      this.idByElement.set(entry.button, entry.id)
    }

    for (const stale of unusedOld) stale.button.remove()
    this.clusterButtons = nextMap
  }

  private createOverlayButton(kind: 'cardCluster' | 'smallPin', id: string, onActivate: () => void): HTMLButtonElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.tabIndex = -1
    button.className = kind === 'cardCluster' ? 'globe-marker globe-marker--cluster' : 'globe-marker globe-marker--pin'
    button.dataset.markerKind = kind
    button.dataset.markerId = id
    button.addEventListener('click', (event) => {
      event.stopPropagation()
      onActivate()
    })
    return button
  }

  private reconcileFocus(): void {
    const departed = this.focusedBeforeSync
    this.focusedBeforeSync = null
    if (!departed) return

    const active = document.activeElement
    const activeId = active ? this.idByElement.get(active) : undefined
    if (activeId && this.elementById.has(activeId)) {
      this.lastFocusedId = activeId
      return
    }

    // Do not steal focus if something outside the globe (e.g. an opened Event panel) intentionally took it.
    const focusDroppedOrInsideGlobe =
      active === null || active === document.body || this.container.contains(active)
    if (!focusDroppedOrInsideGlobe) return

    const replacement = recoverFocusTarget(this.markers, departed)
    if (replacement) {
      this.lastFocusedId = replacement.id
      this.elementById.get(replacement.id)?.focus({ preventScroll: true })
    } else {
      this.lastFocusedId = null
      this.setTabStop(this.canvas)
      this.canvas.focus({ preventScroll: true })
    }
  }

  private applyTabStops(screen: { width: number; height: number }): void {
    const active = document.activeElement
    const activeId = active ? this.idByElement.get(active) : undefined
    if (activeId) this.lastFocusedId = activeId

    const stopId = pickTabStop(this.markers, this.lastFocusedId, screen)
    this.setTabStop((stopId === null ? undefined : this.elementById.get(stopId)) ?? this.canvas)
  }

  /** Makes `next` the globe's one Tab stop, writing tabIndex only where it changes. */
  private setTabStop(next: HTMLElement): void {
    if (this.tabStop !== next) {
      if (this.tabStop.tabIndex !== -1) this.tabStop.tabIndex = -1
      this.tabStop = next
    }
    if (next.tabIndex !== 0) next.tabIndex = 0
  }

  private readonly onFocusIn = (event: FocusEvent): void => {
    const target = event.target instanceof Element ? event.target : null
    const id = target ? this.idByElement.get(target) : undefined
    if (!id) return
    this.lastFocusedId = id
    const button = this.elementById.get(id)
    if (button) this.setTabStop(button)
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.options.isReady()) return
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return

    const target = event.target instanceof Element ? event.target : null
    if (!target) return

    if (target === this.canvas) {
      if (isArrowDirection(event.key) || isZoomKey(event.key)) this.options.onStopOrbit()
      return
    }

    const currentId = this.idByElement.get(target)
    if (!currentId) return

    if (isArrowDirection(event.key)) {
      event.preventDefault()
      event.stopPropagation()
      const next = nextMarkerInDirection(this.markers, currentId, event.key)
      if (next) {
        this.lastFocusedId = next.id
        const nextButton = this.elementById.get(next.id)
        if (nextButton) {
          this.setTabStop(nextButton)
          nextButton.focus({ preventScroll: true })
        }
      } else {
        this.options.onStopOrbit()
        this.options.onPan(panOffsetForArrow(event.key))
      }
      return
    }

    if (event.key === '+' || event.key === '=') {
      event.preventDefault()
      event.stopPropagation()
      this.options.onZoomIn()
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault()
      event.stopPropagation()
      this.options.onZoomOut()
    }
  }
}

/** Labels, centers and sizes an overlay button, writing only what changed since the last frame. */
function updateOverlayButton(entry: OverlayEntry, label: string, x: number, y: number, diameter: number): void {
  const { button } = entry
  if (entry.label !== label) {
    button.setAttribute('aria-label', label)
    entry.label = label
  }
  // A transform moves the button without a layout; the second translate centers it on (x, y).
  const transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
  if (entry.transform !== transform) {
    button.style.transform = transform
    entry.transform = transform
  }
  const size = `${diameter}px`
  if (entry.size !== size) {
    button.style.width = size
    button.style.height = size
    entry.size = size
  }
}

function isZoomKey(key: string): boolean {
  return key === '+' || key === '=' || key === '-' || key === '_'
}
