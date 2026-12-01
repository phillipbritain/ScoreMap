// Unofficial stream links (ADR-0002: hobby v1 only). Remove this file, the stream link rendering in GameDetailsPanel.tsx
// and Game.streamLinks together with the server's stream finder before any public launch.
import type { StreamLink } from '../games/game'

/** The one site whose stream links the event panel shows. */
const shownSite = 'streameast'

/**
 * The unofficial stream links the event panel shows for a game: the server's links from StreamEast
 * (its site's name in any case), keeping only web addresses since they come from scraped pages.
 * Empty when the finder found nothing there.
 */
export function streamLinks(links: StreamLink[]): StreamLink[] {
  return links.filter((link) => link.site.toLowerCase() === shownSite && isWebAddress(link.url))
}

function isWebAddress(url: string): boolean {
  try {
    const { protocol } = new URL(url)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}
