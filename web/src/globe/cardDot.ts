import type { ScreenOffset } from './cardLayout'
import type { Point } from './trailRoute'

/**
 * Where a card's trail meets it, in pixels from the card's top left, for the dot drawn there (the
 * page's CSS): the trail's start, given from the card's venue, as the card sits `offset` from its
 * venue (its bottom middle; see CardPlacement).
 */
export function cardDotAt(start: ScreenOffset, offset: ScreenOffset, { width, height }: { width: number; height: number }): Point {
  return { x: start.dx - offset.dx + width / 2, y: start.dy - offset.dy + height }
}

/** A score card's corners' radius, in pixels: its border's (scoreCard.css's .score-card). */
export const cardCornerRadius = 7

/**
 * The point on a card's outline, its corners rounded, where a trail leaving `from` on the edge of its box
 * meets it: `from` itself along a straight side, or, within a rounded corner, the point on the curve
 * toward it from the curve's center, so a trail leaving at a corner touches the card's border rather
 * than stopping short of it. The card is given by its center (x, y) and size.
 */
export function onCardOutline(from: Point, { x, y, width, height }: { x: number; y: number; width: number; height: number }): Point {
  const r = Math.min(cardCornerRadius, width / 2, height / 2)
  const centerX = Math.min(Math.max(from.x, x - width / 2 + r), x + width / 2 - r)
  const centerY = Math.min(Math.max(from.y, y - height / 2 + r), y + height / 2 - r)
  const dx = from.x - centerX
  const dy = from.y - centerY
  // Along a straight side, one of these is 0 and the point is on the outline already.
  if (dx === 0 || dy === 0) return from
  const length = Math.hypot(dx, dy)
  return { x: centerX + (dx / length) * r, y: centerY + (dy / length) * r }
}
