import { focusInsideContainer, isUsableElement } from './focusTrap'

export interface FocusableElement {
  focus(options?: { preventScroll?: boolean }): void
}

/**
 * One dismissible UI surface on the Escape stack ("layer" is a code-only concept):
 * video player, Feedback, score card menu, rail popovers, top rail popover,
 * scenario pill list, open event details, event panel, or welcome tour.
 */
export interface EscapeLayer<E extends FocusableElement = HTMLElement> {
  /** Stable identifier for this layer instance. */
  id: string
  /** Optional parent layer id: ensures a parent mounted in the same pass sits below its child. */
  parentId?: string
  /** Closes this layer. */
  close: () => void
  /** The control that opened this layer, to focus again on Escape if still on screen and usable. */
  opener?: () => E | null
  /** This layer's root element, used as a focus destination when a layer above it closes without a usable opener. */
  container?: () => E | null
}

export interface EscapeStackEnvironment<E extends FocusableElement> {
  isUsable: (element: E) => boolean
  focus: (element: E) => void
  focusInside: (container: E) => boolean
  activeElement: () => E | null
  contains: (container: E, node: E | null) => boolean
  blurToPage: () => void
  onChange?: (size: number) => void
}

export interface EscapeStack<E extends FocusableElement = HTMLElement> {
  push: (layer: EscapeLayer<E>) => () => void
  update: (layer: EscapeLayer<E>) => void
  handleEscape: () => boolean
  size: () => number
  clear: () => void
}

/**
 * One site-wide Escape stack: Escape closes the most recently opened layer wherever focus is,
 * returning focus to its opener if usable, else the next layer down, else the page.
 */
export function createEscapeStack<E extends FocusableElement = HTMLElement>(
  env: EscapeStackEnvironment<E>,
): EscapeStack<E> {
  const layers: EscapeLayer<E>[] = []

  const notify = () => env.onChange?.(layers.length)

  const remove = (id: string) => {
    const index = layers.findIndex((layer) => layer.id === id)
    if (index === -1) return
    layers.splice(index, 1)
    notify()
  }

  return {
    push(layer) {
      const existing = layers.findIndex((entry) => entry.id === layer.id)
      if (existing !== -1) layers.splice(existing, 1)
      // React runs child effects before parent effects when both mount together (e.g. EventPanel
      // opening with details already expanded): place the parent directly beneath its earliest child.
      const firstChild = layers.findIndex((entry) => entry.parentId === layer.id)
      if (firstChild !== -1) layers.splice(firstChild, 0, layer)
      else layers.push(layer)
      notify()
      return () => remove(layer.id)
    },

    update(layer) {
      const index = layers.findIndex((entry) => entry.id === layer.id)
      if (index !== -1) layers[index] = layer
    },

    handleEscape() {
      const top = layers.pop()
      if (!top) return false
      notify()
      const closingContainer = top.container?.() ?? null
      const opener = top.opener?.() ?? null
      top.close()

      if (opener && env.isUsable(opener)) {
        env.focus(opener)
        return true
      }

      for (let i = layers.length - 1; i >= 0; i -= 1) {
        const container = layers[i].container?.() ?? null
        if (container && env.focusInside(container)) return true
      }

      const active = env.activeElement()
      if (active && ((closingContainer && env.contains(closingContainer, active)) || !env.isUsable(active))) {
        env.blurToPage()
      }
      return true
    },

    size: () => layers.length,

    clear() {
      if (layers.length === 0) return
      layers.length = 0
      notify()
    },
  }
}

let listening = false

function onWindowKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
  // Do not stop propagation so Tooltips still sees the same Escape and dismisses any tooltip.
  if (siteEscapeStack.handleEscape()) event.preventDefault()
}

function syncWindowListener(size: number) {
  if (typeof window === 'undefined') return
  if (size > 0 && !listening) {
    // Capture phase intercepts Escape before native <dialog> cancel or <input type="search"> clear.
    window.addEventListener('keydown', onWindowKeyDown, true)
    listening = true
  } else if (size === 0 && listening) {
    window.removeEventListener('keydown', onWindowKeyDown, true)
    listening = false
  }
}

/** The single Escape stack shared by every layer on the site. */
export const siteEscapeStack: EscapeStack<HTMLElement> = createEscapeStack<HTMLElement>({
  isUsable: isUsableElement,
  focus: (element) => element.focus({ preventScroll: true }),
  focusInside: focusInsideContainer,
  activeElement: () => (document.activeElement instanceof HTMLElement ? document.activeElement : null),
  contains: (container, node) => node !== null && container.contains(node),
  blurToPage: () => {
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      document.activeElement.blur()
    }
  },
  onChange: syncWindowListener,
})
