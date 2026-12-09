import { describe, expect, it } from 'vitest'
import { closing, glassMenuLeaveDuration, glassPath, handOff, menuRadius, opening, springSteps, type Box } from './glassMenu'

/** Where a frame puts the glass on the page, and its corners there, from the menu's own box. */
function placed(menu: Box, move: Keyframe, corners: Keyframe) {
  const numbers = (text: unknown) => [...String(text).matchAll(/-?[\d.]+(?:e-?\d+)?/g)].map((match) => Number(match[0]))
  const [x, y, sx, sy] = numbers(move.transform)
  const [rx, ry] = numbers(corners.borderRadius)
  return {
    left: menu.left + x,
    top: menu.top + y,
    width: menu.width * sx,
    height: menu.height * sy,
    radius: { x: rx * sx, y: ry * sy },
  }
}

/** The glass at `u` of the way from a menu to its button. */
function at(menu: Box, button: Box, buttonRadius: number, u: number) {
  const path = glassPath(menu, button, buttonRadius, [0, u])
  return placed(menu, path.moves[1], path.corners[1])
}

// Scenario's menu on the top rail, from the round button's top left; Past events' on the rail, from its top right.
const scenarioButton: Box = { left: 12, top: 12, width: 44, height: 44 }
const scenarioMenu: Box = { left: 12, top: 12, width: 220, height: 130 }
const moreButton: Box = { left: 1224, top: 200, width: 44, height: 44 }
const moreMenu: Box = { left: 1030, top: 200, width: 238, height: 180 }

describe('glassPath', () => {
  it('starts as the menu, with its corners', () => {
    const glass = at(scenarioMenu, scenarioButton, 22, 0)
    expect(glass).toMatchObject({ left: 12, top: 12 })
    expect(glass.width).toBeCloseTo(220)
    expect(glass.height).toBeCloseTo(130)
    expect(glass.radius.x).toBeCloseTo(menuRadius)
    expect(glass.radius.y).toBeCloseTo(menuRadius)
  })

  it('ends as the button, round as it is', () => {
    const glass = at(scenarioMenu, scenarioButton, 22, 1)
    expect(glass.left).toBeCloseTo(12)
    expect(glass.top).toBeCloseTo(12)
    expect(glass.width).toBeCloseTo(44)
    expect(glass.height).toBeCloseTo(44)
    expect(glass.radius.x).toBeCloseTo(22)
    expect(glass.radius.y).toBeCloseTo(22)
  })

  it('is a circle for the last fifth of the way into a round button, never an oval', () => {
    for (const u of [0.8, 0.9]) {
      const glass = at(scenarioMenu, scenarioButton, 22, u)
      expect(glass.width, `at ${u}`).toBeCloseTo(glass.height)
      expect(glass.radius.x, `at ${u}`).toBeCloseTo(glass.width / 2)
      expect(glass.radius.y, `at ${u}`).toBeCloseTo(glass.height / 2)
    }
  })

  it('keeps its corners round, the same across as down, all the way', () => {
    for (let u = 0; u <= 1; u += 0.1) {
      const glass = at(moreMenu, moreButton, 22, u)
      expect(glass.radius.x, `at ${u}`).toBeCloseTo(glass.radius.y)
    }
  })

  it('keeps the corner the menu and its button share: the top right on the rail', () => {
    for (let u = 0; u <= 1; u += 0.25) {
      const glass = at(moreMenu, moreButton, 22, u)
      expect(glass.left + glass.width, `at ${u}`).toBeCloseTo(1268)
      expect(glass.top, `at ${u}`).toBeCloseTo(200)
    }
  })

  it('keeps the top left on the top rail', () => {
    for (let u = 0; u <= 1; u += 0.25) {
      const glass = at(scenarioMenu, scenarioButton, 22, u)
      expect(glass.left, `at ${u}`).toBeCloseTo(12)
      expect(glass.top, `at ${u}`).toBeCloseTo(12)
    }
  })

  it('ends with a square button’s corners for a square one', () => {
    const glass = at(moreMenu, moreButton, 8, 1)
    expect(glass.radius.x).toBeCloseTo(8)
    expect(glass.radius.y).toBeCloseTo(8)
  })

  it('gives a keyframe for each step, evenly spaced', () => {
    const path = glassPath(scenarioMenu, scenarioButton, 22, [0, 0.5, 1])
    expect(path.moves.map((frame) => frame.offset)).toEqual([0, 0.5, 1])
    expect(path.corners.map((frame) => frame.offset)).toEqual([0, 0.5, 1])
  })
})

describe('the springs', () => {
  it('end where they’re going', () => {
    expect(opening.steps.at(-1)).toBe(1)
    expect(closing.steps.at(-1)).toBe(1)
    expect(opening.steps[0]).toBeCloseTo(0)
    expect(closing.steps[0]).toBeCloseTo(0)
  })

  it('open a little past the menu’s size, and close straight into the button', () => {
    expect(Math.max(...opening.steps)).toBeGreaterThan(1)
    expect(Math.max(...closing.steps)).toBeLessThanOrEqual(1)
  })

  it('settle in about the time a spring that stiff takes', () => {
    expect(springSteps(1, 0.32).duration).toBeCloseTo((4.6 / ((2 * Math.PI) / 0.32)) * 1000)
  })
})

it('keeps a closing menu on the page until its glass has faded out over its button', () => {
  expect(handOff).toBeLessThan(glassMenuLeaveDuration)
  expect(glassMenuLeaveDuration).toBeGreaterThanOrEqual(handOff + 120)
})
