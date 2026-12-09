import { describe, expect, it } from 'vitest'
import { phoneMenuTourItems, railIcon, shownRailButtons } from './railButtons'

describe('shownRailButtons', () => {
  const names = (touch: boolean) => shownRailButtons(touch).map(({ name }) => name)

  it('keeps Home and leaves out the zoom buttons on a touchscreen', () => {
    expect(names(true)).toEqual(['Home', 'Settings', 'Feed', 'Top Events'])
  })

  it('shows every button with a mouse', () => {
    expect(names(false)).toEqual(['Zoom in', 'Zoom out', 'Home', 'Settings', 'Feed', 'Top Events'])
  })
})

describe('phone rail icons and tour items', () => {
  it('provides an icon for the phone Menu button', () => {
    expect(railIcon('Menu')).toBeTruthy()
  })

  it('lists the phone menu entries for Your controls, including Install app only when offered', () => {
    const withoutInstall = phoneMenuTourItems(false).map(({ name }) => name)
    const withInstall = phoneMenuTourItems(true).map(({ name }) => name)

    expect(withoutInstall).toEqual(['Home', 'Settings', 'Feed', 'Top Events', 'Orbit', 'Send feedback', 'Welcome tour'])
    expect(withInstall).toEqual(['Home', 'Settings', 'Feed', 'Top Events', 'Orbit', 'Send feedback', 'Install app', 'Welcome tour'])
  })
})
