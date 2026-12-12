/**
 * How far the event panel's header can shrink as the tab content scrolls: from its full height
 * down to its minimal collapsed bar. Zero when the header is already as short as its collapsed
 * height (e.g., on a short landscape screen).
 */
export function collapseDistance(expandedHeight: number, collapsedHeight: number): number {
  return Math.max(0, expandedHeight - collapsedHeight)
}

/**
 * How far the header has collapsed for a given scroll offset, from 0 (fully expanded) to 1
 * (minimal collapsed bar). Tracks scrollTop 1:1 over the collapse distance so the header's bottom
 * edge moves at the exact same speed as the scrolling content beneath it.
 */
export function collapseProgress(scrollTop: number, distance: number): number {
  if (distance <= 0 || scrollTop <= 0) return 0
  return Math.min(1, scrollTop / distance)
}
