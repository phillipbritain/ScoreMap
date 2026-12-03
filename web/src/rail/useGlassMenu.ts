import { useLayoutEffect, type RefObject } from 'react'
import { buttonFade, closing, contentIn, contentOut, glassPath, handOff, opening } from './glassMenu'

interface GlassMenu {
  /** The menu on the page, while it's shown (leaving too). */
  menu: RefObject<HTMLElement | null>
  /** The rail (or top rail) its button is on. */
  rail: RefObject<HTMLElement | null>
  /** Its button's data-popover-button. The button's group is its look, which fades under the menu while it's open (.rail__group--under). */
  button: string
  /** Whether what's shown is a glass menu: other popovers open and close as the CSS has them. */
  active: boolean
  leaving: boolean
  /** New each time the menu is opened afresh (useLeaving's key). */
  openedAs: number
  /** Where the menu is placed, when that's worked out after it's drawn (More's top), so it grows out of the button from there. */
  placedAt?: number
}

/**
 * Plays a glass menu's morph (see glassMenu): opening, its glass grows out of its button's shape,
 * springing a little past its size, while its contents, unscaled, fade in once the glass has nearly
 * reached them, and the button fades out under it; closing, its contents fade first, then its glass
 * shrinks back into the button, and the button fades back in as the glass fades out over it. With
 * reduce motion it doesn't: the menu fades in place and goes at once.
 */
export function useGlassMenu({ menu, rail, button: name, active, leaving, openedAs, placedAt }: GlassMenu) {
  useLayoutEffect(() => {
    const panel = menu.current
    const button = rail.current?.querySelector(`[data-popover-button="${name}"]`)?.closest<HTMLElement>('.rail__group')
    const glass = panel?.querySelector<HTMLElement>(':scope > .rail__popover-glass')
    if (!active || !panel || !button || !glass) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const played = leaving ? close(panel, glass, button) : open(panel, glass, button)
    return () => played.forEach((animation) => animation.cancel())
  }, [menu, rail, name, active, leaving, openedAs, placedAt])
}

const contentsOf = (menu: HTMLElement, glass: HTMLElement) =>
  [...menu.children].filter((child) => child !== glass)

/** The button's corner radius in px: half its height for a round one. */
function radiusOf(button: HTMLElement): number {
  const { width, height } = button.getBoundingClientRect()
  return Math.min(Math.min(width, height) / 2, parseFloat(getComputedStyle(button).borderTopLeftRadius) || 0)
}

function open(menu: HTMLElement, glass: HTMLElement, button: HTMLElement): Animation[] {
  const path = glassPath(menu.getBoundingClientRect(), button.getBoundingClientRect(), radiusOf(button), opening.steps.map((p) => 1 - p))
  const timing: KeyframeAnimationOptions = { duration: opening.duration, easing: 'linear' }
  return [
    glass.animate(path.moves, timing),
    glass.animate(path.corners, timing),
    ...contentsOf(menu, glass).map((content) =>
      content.animate([{ opacity: 0 }, { opacity: 1 }], { ...contentIn, easing: 'ease-out', fill: 'backwards' }),
    ),
    // Its group's own fade, rather than the button's, takes its glass with it; after it, .rail__group--under keeps it hidden.
    button.animate([{ opacity: 1 }, { opacity: 0 }], { duration: buttonFade, easing: 'ease-out' }),
  ]
}

function close(menu: HTMLElement, glass: HTMLElement, button: HTMLElement): Animation[] {
  // The glass waits for its contents to go, so none shows outside it as it shrinks.
  const path = glassPath(menu.getBoundingClientRect(), button.getBoundingClientRect(), radiusOf(button), closing.steps)
  const timing: KeyframeAnimationOptions = { duration: closing.duration, delay: contentOut.wait, easing: 'linear', fill: 'both' }
  const back = handOff / (handOff + buttonFade)
  return [
    ...contentsOf(menu, glass).map((content) =>
      content.animate([{ opacity: 1 }, { opacity: 0 }], { duration: contentOut.duration, easing: 'ease-in', fill: 'forwards' }),
    ),
    glass.animate(path.moves, timing),
    glass.animate(path.corners, timing),
    // The glass fades itself, not the menu: the menu fading would cut the glass off from what it blurs.
    glass.animate([{ opacity: 1 }, { opacity: 0 }], { duration: buttonFade, delay: handOff, easing: 'ease-in', fill: 'forwards' }),
    // The button's look stays gone until the glass is a circle nearly its size, then comes back under it.
    button.animate([{ opacity: 0 }, { opacity: 0, offset: back }, { opacity: 1 }], { duration: handOff + buttonFade, easing: 'ease-out' }),
  ]
}
