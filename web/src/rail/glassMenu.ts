/**
 * A glass menu's morph: its glass grows out of its button as it opens, as iOS's menus do, and shrinks
 * back into it as it closes (the rail's Past events, the phone Menu and the top rail's Scenario; see
 * useGlassMenu). The path and timing are worked out here, apart from the page, so they can be tested.
 */

/**
 * A spring's progress, 0 to 1 (past 1 as it overshoots), sampled evenly over its duration: `damping` is
 * its damping ratio (below 1 overshoots), `response` its period in seconds.
 */
export function springSteps(damping: number, response: number, samples = 36): { steps: number[]; duration: number } {
  const omega = (2 * Math.PI) / response
  const duration = Math.min(1.2, 4.6 / (damping * omega))
  const ringing = omega * Math.sqrt(Math.max(1e-6, 1 - damping * damping))
  const steps = Array.from({ length: samples + 1 }, (_, i) => {
    const t = (i / samples) * duration
    return 1 - Math.exp(-damping * omega * t) * (Math.cos(ringing * t) + ((damping * omega) / ringing) * Math.sin(ringing * t))
  })
  steps[samples] = 1
  return { steps, duration: duration * 1000 }
}

/** Opening springs a little past the menu's size; closing goes straight back into the button. */
export const opening = springSteps(0.78, 0.45)
export const closing = springSteps(1, 0.32)

/** A glass menu's corners, in px, as `.rail__popover--glass` has them. */
export const menuRadius = 26

/** How long a glass menu's contents take to fade in, and how long after it starts opening, in ms. */
export const contentIn = { duration: 160, delay: 170 }

/** How long its contents take to fade out as it closes, its glass waiting for them before it shrinks, in ms. */
export const contentOut = { duration: 70, wait: 50 }

/** How long the button takes to fade out under the opening glass, or back in under the closing glass, in ms. */
export const buttonFade = 120

/**
 * When, closing, the button's look comes back: once the glass is a circle nearly its size (see
 * glassPath), in ms from the close.
 */
export const handOff = contentOut.wait + closing.duration * 0.8

/** How long a glass menu takes to close, in ms: until its glass has faded out over its button. */
export const glassMenuLeaveDuration = Math.ceil(handOff + buttonFade)

/** A box on the page, as getBoundingClientRect gives it. */
export interface Box {
  left: number
  top: number
  width: number
  height: number
}

/**
 * The glass's path between its menu and its button, frame by frame along a spring: `toward` is how far
 * along each frame is from the menu (0) to the button (1). It grows round before it reaches the button:
 * its box turns the button's shape by 60% of the way, and its corners as round as the button's, for its
 * size, by 80%, so its last stretch is a circle shrinking into a round button (or, opening, growing out
 * of it). Its size goes evenly between the two; the corner they share (top left on the top rail, top
 * right on the rail) stays on both.
 *
 * Two sets of keyframes on the same steps, to be played with the same timing: the glass's transform
 * (from the menu's own box), which iOS Safari moves on the GPU as plain keyframes eased linearly, and its
 * corner radii, which can't move there, each undoing its frame's scale so the corners stay round.
 */
export function glassPath(menu: Box, button: Box, buttonRadius: number, toward: readonly number[]) {
  const at = (a: number, b: number, p: number) => a + (b - a) * p
  const clamp = (p: number) => Math.min(1, Math.max(0, p))
  const menuRight = menu.left + menu.width
  const buttonRight = button.left + button.width
  const fromLeft = Math.abs(menu.left - button.left) <= Math.abs(menuRight - buttonRight)
  const roundness = buttonRadius / (Math.min(button.width, button.height) / 2)
  const frames = toward.map((u, i) => {
    const offset = i / (toward.length - 1)
    const size = at(Math.sqrt(menu.width * menu.height), Math.sqrt(button.width * button.height), u)
    const aspect = at(menu.width / menu.height, button.width / button.height, clamp(u / 0.6))
    const width = size * Math.sqrt(aspect)
    const height = size / Math.sqrt(aspect)
    const radius = at(menuRadius, (Math.min(width, height) / 2) * roundness, clamp((u - 0.2) / 0.6))
    const top = at(menu.top, button.top, u)
    const left = fromLeft ? at(menu.left, button.left, u) : at(menuRight, buttonRight, u) - width
    const sx = width / menu.width
    const sy = height / menu.height
    return {
      move: { offset, transform: `translate(${left - menu.left}px, ${top - menu.top}px) scale(${sx}, ${sy})` },
      corners: { offset, borderRadius: `${radius / sx}px / ${radius / sy}px` },
    }
  })
  return { moves: frames.map((frame) => frame.move), corners: frames.map((frame) => frame.corners) }
}
