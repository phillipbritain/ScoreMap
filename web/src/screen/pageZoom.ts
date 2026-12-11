/**
 * The page never zooms on a touch screen, as a map app's doesn't: a pinch zooms only the globe, which
 * takes its own touches (MapLibre). Zoomed in, the page could get stuck there: on a phone the event panel
 * and the globe take every touch for their own swipes and pinches, leaving nowhere to pinch it back out.
 *
 * Safari on an iPhone ignores a viewport that forbids zooming, and the page's `touch-action` (see
 * base.css) only where nothing scrolls of its own, such as the events list: so its pinch gesture, which
 * only Safari sends, is stopped here. The globe's pinch is made of touch events, which go on as they are.
 */
export function stopPageZoom(target: Pick<Document, 'addEventListener' | 'removeEventListener'> = document): () => void {
  const stop = (event: Event) => event.preventDefault()
  const events = ['gesturestart', 'gesturechange'] as const
  for (const name of events) target.addEventListener(name, stop, { passive: false })
  return () => {
    for (const name of events) target.removeEventListener(name, stop)
  }
}
