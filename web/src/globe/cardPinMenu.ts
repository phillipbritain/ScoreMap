import type { PinnedEvents } from '../games/pinnedEvents'
import { siteEscapeStack } from '../keyboard/escapeStack'
import { moveByArrows } from '../menus/arrowKeys'

let nextMenuId = 0

/** Right-click, long-press, and keyboard access to this globe's score-card actions. */
export function cardPinMenu(container: HTMLElement, pins: PinnedEvents, zoomToVenue: (gameId: string) => void): () => void {
  const menu = document.createElement('div')
  menu.className = 'card-pin-menu'
  menu.hidden = true
  document.body.append(menu)
  const layerId = `card-pin-menu-${++nextMenuId}`
  let leaveEscapeStack: (() => void) | undefined
  const controller = new AbortController()
  const capture = { capture: true, signal: controller.signal }
  let origin: HTMLElement | undefined
  let menuFrame = 0
  let hold: { card: HTMLElement; id: number; x: number; y: number; timer: number } | undefined
  const cardAt = (event: Event) => {
    const card = event.target instanceof Element ? event.target.closest<HTMLElement>('.score-card[data-pinnable]') : null
    return card && container.contains(card) && !card.closest('[inert]') ? card : null
  }
  const cancelHold = () => {
    if (!hold) return
    window.clearTimeout(hold.timer)
    if (hold.card !== origin) hold.card.removeAttribute('data-pin-press')
    hold = undefined
  }
  const close = (restoreFocus = false) => {
    const hadFocus = menu.contains(document.activeElement)
    cancelAnimationFrame(menuFrame)
    leaveEscapeStack?.()
    leaveEscapeStack = undefined
    menu.hidden = true
    if (restoreFocus && hadFocus) origin?.focus({ preventScroll: true })
    origin?.removeAttribute('data-pin-press')
    origin = undefined
  }
  const addAction = (label: string, run: (gameId: string) => void) => {
    const button = document.createElement('button')
    button.className = 'card-pin-menu__action'
    button.type = 'button'
    button.textContent = label
    button.addEventListener('click', () => {
      const gameId = origin?.dataset.gameId
      close(true)
      if (gameId) run(gameId)
    })
    menu.append(button)
    return button
  }
  const pinAction = addAction('Pin Card', gameId => pins.toggle(gameId))
  addAction('Zoom to venue', zoomToVenue)
  menu.addEventListener('keydown', (event) => moveByArrows(event, menu), { signal: controller.signal })
  menu.addEventListener('focusout', (event) => {
    const next = event.relatedTarget
    if (next instanceof Node && !menu.contains(next)) close()
  }, { signal: controller.signal })
  let pointer = { reach: 0, inset: 0 }
  const measurePointer = () => {
    const style = getComputedStyle(menu)
    const size = parseFloat(style.getPropertyValue('--card-pin-menu-pointer-size')) || 0
    pointer = { reach: size / Math.SQRT2, inset: parseFloat(style.borderTopLeftRadius) + size / Math.SQRT2 }
  }
  /** Above the card, or below it where there's no room, with the menu's pointer at the card's center. */
  const placeAbove = (card: HTMLElement) => {
    const box = card.getBoundingClientRect()
    const gap = 5.5 + pointer.reach
    const left = Math.max(4, Math.min(box.left + (box.width - menu.offsetWidth) / 2, innerWidth - menu.offsetWidth - 4))
    const top = box.top - menu.offsetHeight - gap
    const above = top >= 4
    menu.style.left = `${left}px`
    menu.style.top = `${above ? top : Math.max(4, Math.min(box.bottom + gap, innerHeight - menu.offsetHeight - 4))}px`
    menu.dataset.side = above ? 'above' : 'below'
    const pointerX = Math.max(pointer.inset, Math.min(box.left + box.width / 2 - left, menu.offsetWidth - pointer.inset))
    menu.style.setProperty('--card-pin-menu-pointer-x', `${pointerX}px`)
  }
  const followCard = () => {
    if (!origin?.checkVisibility({ visibilityProperty: true }) || origin.closest('[inert]')) {
      close()
      return
    }
    placeAbove(origin)
    menuFrame = requestAnimationFrame(followCard)
  }
  const open = (card: HTMLElement, fromKeyboard = false) => {
    if (origin && origin !== card) close()
    origin = card
    pinAction.textContent = pins.games().includes(card.dataset.gameId!) ? 'Unpin Card' : 'Pin Card'
    menu.toggleAttribute('data-keyboard', fromKeyboard)
    menu.hidden = false
    measurePointer()
    leaveEscapeStack = siteEscapeStack.push({
      id: layerId,
      close: () => close(false),
      opener: () => card,
      container: () => menu,
    })
    cancelAnimationFrame(menuFrame)
    followCard()
    if (fromKeyboard) pinAction.focus({ preventScroll: true })
  }
  const completeHold = () => {
    if (!hold) return
    const { card } = hold
    if (card.isConnected) open(card)
    cancelHold()
  }
  document.addEventListener('contextmenu', event => {
    const card = cardAt(event)
    if (!card) return
    event.preventDefault()
    event.stopPropagation()
    if (hold?.card === card) {
      completeHold()
    } else {
      cancelHold()
      open(card)
    }
  }, capture)
  document.addEventListener('pointerdown', event => {
    if (event.target instanceof Node && !menu.contains(event.target)) close()
    const card = cardAt(event)
    if (!card || event.pointerType !== 'touch' || !event.isPrimary) return
    cancelHold()
    card.setAttribute('data-pin-press', '')
    const { pointerId, clientX, clientY } = event
    hold = { card, id: pointerId, x: clientX, y: clientY, timer: window.setTimeout(completeHold, 500) }
  }, capture)
  document.addEventListener('pointermove', event => {
    if (hold?.id === event.pointerId && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > 10) cancelHold()
  }, capture)
  const endHold = (event: PointerEvent) => {
    if (hold?.id === event.pointerId) cancelHold()
  }
  document.addEventListener('pointerup', endHold, capture)
  document.addEventListener('pointercancel', endHold, capture)
  document.addEventListener('wheel', () => close(), { ...capture, passive: true })
  document.addEventListener('click', event => {
    if (!menu.hidden && cardAt(event) === origin) {
      event.preventDefault()
      event.stopPropagation()
    }
  }, capture)
  document.addEventListener('keydown', event => {
    const card = cardAt(event)
    if (!card || !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) return
    event.preventDefault()
    open(card, true)
  }, capture)
  return () => {
    controller.abort()
    cancelHold()
    close()
    menu.remove()
  }
}
