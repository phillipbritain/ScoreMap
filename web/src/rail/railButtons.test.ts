import { describe, expect, it } from 'vitest'
import { railIcon, shownRailButtons } from './railButtons'

describe('shownRailButtons', () => {
  const names = (touch: boolean) => shownRailButtons(touch).map(({ name }) => name)

  it('keeps Home and leaves out the zoom buttons on a touchscreen', () => {
    expect(names(true)).toEqual(['Home', 'Settings', 'Feed', 'Top Events'])
  })

  it('shows every button with a mouse', () => {
    expect(names(false)).toEqual(['Zoom in', 'Zoom out', 'Home', 'Settings', 'Feed', 'Top Events'])
  })
})

describe('phone rail icons', () => {
  it('provides an icon for the phone Menu button', () => {
    expect(railIcon('Menu')).toBeTruthy()
  })
})
