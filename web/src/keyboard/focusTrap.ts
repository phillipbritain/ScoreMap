/** Selector for controls that can participate in Tab order. */
const tabbableSelector = 'button, input:not([type="hidden"]), select, textarea, a[href], video[controls], audio[controls], summary, [tabindex]'

/** Whether an element is still connected, visible on screen, and able to take focus. */
export function isUsableElement(element: HTMLElement): boolean {
  if (!element.isConnected) return false
  if (element.matches(':disabled') || element.closest('[inert]') || element.closest('[aria-hidden="true"]')) return false
  if (typeof element.checkVisibility === 'function' && !element.checkVisibility({ visibilityProperty: true })) return false
  const box = element.getBoundingClientRect()
  if (box.width <= 0 || box.height <= 0) return false
  return box.right > 0 && box.bottom > 0 && box.left < window.innerWidth && box.top < window.innerHeight
}

/** The elements inside `container` that Tab can land on, in DOM order. */
export function tabbableElements(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(tabbableSelector)].filter(
    (element) => element.tabIndex >= 0 && isUsableElement(element),
  )
}

/** Focuses the first usable tabbable element inside `container`, or `container` itself if focusable. */
export function focusInsideContainer(container: HTMLElement): boolean {
  const first = tabbableElements(container)[0]
  if (first) {
    first.focus({ preventScroll: true })
    return true
  }
  if (container.tabIndex >= -1 && isUsableElement(container)) {
    container.focus({ preventScroll: true })
    return document.activeElement === container
  }
  return false
}

type TabKeyEvent = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey' | 'preventDefault'>

/**
 * Keeps Tab and Shift+Tab inside a modal dialog (the video player and Feedback):
 * wraps from the last tabbable control to the first and vice versa, and from the dialog itself (where the player
 * puts focus on opening) back to the last.
 */
export function trapTab(event: TabKeyEvent, container: HTMLElement): void {
  if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return
  const tabbables = tabbableElements(container)
  if (tabbables.length === 0) {
    event.preventDefault()
    if (container.tabIndex >= -1) container.focus({ preventScroll: true })
    return
  }
  const first = tabbables[0]
  const last = tabbables[tabbables.length - 1]
  const active = document.activeElement
  if (event.shiftKey) {
    if (active === first || active === container || !container.contains(active)) {
      event.preventDefault()
      last.focus({ preventScroll: true })
    }
  } else if (active === last || !container.contains(active)) {
    event.preventDefault()
    first.focus({ preventScroll: true })
  }
}
