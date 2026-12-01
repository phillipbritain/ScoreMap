/** A focusable marker on the globe: a score card, a card cluster, or a small pin (never a venue cluster). */
export type MarkerKind = 'card' | 'cardCluster' | 'smallPin'

export interface GlobeMarker {
  /** Stable identifier for this marker across frames. */
  id: string
  kind: MarkerKind
  /** Screen position of the marker's center, in pixels relative to the globe container. */
  x: number
  y: number
  /** Event ids represented by this marker (one for a card or small pin; two or more for a card cluster). */
  gameIds: readonly string[]
}

export type ArrowDirection = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'

const directionVectors: Record<ArrowDirection, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/**
 * Picks which marker holds the globe's single Tab stop: the last focused marker if it is still on
 * screen, otherwise the marker nearest the middle of the screen, or null when no markers are on screen.
 */
export function pickTabStop(
  markers: readonly GlobeMarker[],
  lastFocusedId: string | null,
  screen: { width: number; height: number },
): string | null {
  if (markers.length === 0) return null
  if (lastFocusedId !== null && markers.some((marker) => marker.id === lastFocusedId)) return lastFocusedId
  return nearestTo(markers, screen.width / 2, screen.height / 2)?.id ?? null
}

/**
 * Finds the nearest marker on screen in the pressed arrow's direction, or null when none lies that way
 * (so the globe pans in that direction instead). Markers more than ~56° off the pressed direction are
 * ignored so pressing Right does not jump straight down; aligned markers beat off-axis ones.
 */
export function nextMarkerInDirection(
  markers: readonly GlobeMarker[],
  currentId: string,
  direction: ArrowDirection,
): GlobeMarker | null {
  const from = markers.find((marker) => marker.id === currentId)
  if (!from) return null
  const [ux, uy] = directionVectors[direction]
  let best: GlobeMarker | null = null
  let bestScore = Number.POSITIVE_INFINITY
  for (const candidate of markers) {
    if (candidate.id === currentId) continue
    const dx = candidate.x - from.x
    const dy = candidate.y - from.y
    const along = dx * ux + dy * uy
    if (along <= 1) continue
    const cross = Math.abs(dx * -uy + dy * ux)
    if (cross > along * 1.5) continue
    const score = Math.hypot(along, cross * 2)
    if (score < bestScore || (score === bestScore && best !== null && candidate.id < best.id)) {
      best = candidate
      bestScore = score
    }
  }
  return best
}

/**
 * Picks where focus goes when the focused marker leaves the screen:
 * - if a score card or small pin joins a card cluster, moves to that cluster (or its revealed card/pin);
 * - if a card cluster splits into score cards, moves to the revealed card nearest where it was (or its merged cluster);
 * - otherwise moves to the marker nearest where it was, or null (bare globe) if none remain.
 */
export function recoverFocusTarget(
  markers: readonly GlobeMarker[],
  departed: GlobeMarker,
): GlobeMarker | null {
  if (markers.length === 0) return null

  if (departed.kind === 'card' || departed.kind === 'smallPin') {
    const gameId = departed.gameIds[0]
    if (gameId) {
      const sameGame = markers.find((marker) => marker.gameIds.includes(gameId))
      if (sameGame) return sameGame
    }
  } else {
    const departedIds = new Set(departed.gameIds)
    const revealedCards = markers.filter((marker) => marker.kind === 'card' && marker.gameIds.some((id) => departedIds.has(id)))
    if (revealedCards.length > 0) return nearestTo(revealedCards, departed.x, departed.y)
    let bestCluster: GlobeMarker | null = null
    let bestOverlap = 0
    let bestDist = Number.POSITIVE_INFINITY
    for (const marker of markers) {
      if (marker.kind !== 'cardCluster') continue
      const overlap = marker.gameIds.filter((id) => departedIds.has(id)).length
      if (overlap === 0) continue
      const dist = Math.hypot(marker.x - departed.x, marker.y - departed.y)
      if (overlap > bestOverlap || (overlap === bestOverlap && dist < bestDist)) {
        bestCluster = marker
        bestOverlap = overlap
        bestDist = dist
      }
    }
    if (bestCluster) return bestCluster
  }

  return nearestTo(markers, departed.x, departed.y)
}

/** Screen pixel offset to pan the globe when pressing an arrow key with no marker in that direction. */
export function panOffsetForArrow(direction: ArrowDirection, step = 100): [number, number] {
  const [ux, uy] = directionVectors[direction]
  return [ux * step, uy * step]
}

export function isArrowDirection(key: string): key is ArrowDirection {
  return key in directionVectors
}

function nearestTo(markers: readonly GlobeMarker[], x: number, y: number): GlobeMarker | null {
  let best: GlobeMarker | null = null
  let bestDist = Number.POSITIVE_INFINITY
  for (const marker of markers) {
    const dist = Math.hypot(marker.x - x, marker.y - y)
    if (dist < bestDist || (dist === bestDist && best !== null && marker.id < best.id)) {
      best = marker
      bestDist = dist
    }
  }
  return best
}
