import { describe, expect, it } from 'vitest'
import { furthestOutZoom, maxZoom, minZoom } from '../globe/zoomLevels'
import { canZoom, isPhoneSubPanel, menuPress, nextPopover, popoverForLayout, settingsPress } from './railControls'

describe('canZoom', () => {
  it('zooms either way between the limits', () => {
    expect(canZoom({ longitude: 0, latitude: 0, zoom: 5 })).toEqual({ in: true, out: true })
  })

  it('stops zooming in at the furthest in the globe goes', () => {
    expect(canZoom({ longitude: 0, latitude: 0, zoom: maxZoom }).in).toBe(false)
  })

  it('stops zooming out at the furthest out the globe goes at the view’s latitude', () => {
    const latitude = 60
    expect(canZoom({ longitude: 0, latitude, zoom: furthestOutZoom(latitude) }).out).toBe(false)
    // The furthest out is measured at the equator: the globe goes further out this far north.
    expect(canZoom({ longitude: 0, latitude, zoom: minZoom }).out).toBe(true)
  })

  it('stops at the zoom limits it is given', () => {
    const limits = { minZoom: 1, startZoom: 1, maxZoom: 8, satelliteMaxZoom: 10 }
    expect(canZoom({ longitude: 0, latitude: 0, zoom: 8 }, limits).in).toBe(false)
    expect(canZoom({ longitude: 0, latitude: 0, zoom: 1 }, limits).out).toBe(false)
    expect(canZoom({ longitude: 0, latitude: 0, zoom: maxZoom - 1 }, limits).in).toBe(false)
    expect(canZoom({ longitude: 0, latitude: 0, zoom: 1.5 }, limits).out).toBe(true)
  })

  it('counts a zoom a hair off a limit as at it', () => {
    expect(canZoom({ longitude: 0, latitude: 0, zoom: maxZoom - 0.001 }).in).toBe(false)
    expect(canZoom({ longitude: 0, latitude: 0, zoom: furthestOutZoom(0) + 0.001 }).out).toBe(false)
  })
})

describe('nextPopover', () => {
  it('opens a popover from its button', () => {
    expect(nextPopover(null, { press: 'settings' })).toBe('settings')
  })

  it('closes a popover from its own button', () => {
    expect(nextPopover('settings', { press: 'settings' })).toBeNull()
  })

  it('opens one popover at a time: opening one closes the other', () => {
    expect(nextPopover('settings', { press: 'past' })).toBe('past')
    expect(nextPopover('past', { press: 'settings' })).toBe('settings')
  })

  it('closes on Escape or a click outside', () => {
    expect(nextPopover('settings', 'escape')).toBeNull()
    expect(nextPopover('past', 'outside')).toBeNull()
    expect(nextPopover(null, 'outside')).toBeNull()
  })
})

describe('the Settings button', () => {
  it('opens Settings, closing any other popover', () => {
    expect(nextPopover(null, settingsPress(null))).toBe('settings')
    expect(nextPopover('past', settingsPress('past'))).toBe('settings')
  })

  it('opens the Feedback panel from Settings, in its place', () => {
    expect(nextPopover('settings', { press: 'feedback' })).toBe('feedback')
  })

  it('closes Settings, or the Feedback panel opened from it', () => {
    expect(nextPopover('settings', settingsPress('settings'))).toBeNull()
    expect(nextPopover('feedback', settingsPress('feedback'))).toBeNull()
  })
})

describe('the phone Menu button', () => {
  it('opens the Menu list when closed', () => {
    expect(nextPopover(null, menuPress(null))).toBe('menu')
  })

  it('closes the Menu list or any drilled-in panel, and reopens at the list', () => {
    for (const open of ['menu', 'settings', 'past', 'feedback'] as const) {
      const closed = nextPopover(open, menuPress(open))
      expect(closed, open).toBeNull()
      expect(nextPopover(closed, menuPress(closed)), `reopen after ${open}`).toBe('menu')
    }
  })

  it('opens a panel from the list in its place', () => {
    for (const panel of ['settings', 'past', 'feedback'] as const) {
      expect(nextPopover('menu', { press: panel }), panel).toBe(panel)
      expect(isPhoneSubPanel(panel), panel).toBe(true)
    }
    expect(isPhoneSubPanel('menu')).toBe(false)
    expect(isPhoneSubPanel(null)).toBe(false)
  })

  it('adapts the open popover when resizing between phone and desktop layouts', () => {
    expect(popoverForLayout('menu', false)).toBeNull()
    expect(popoverForLayout('settings', false)).toBe('settings')
    expect(popoverForLayout('settings', true)).toBe('settings')
    expect(popoverForLayout('feedback', true)).toBe('feedback')
    expect(popoverForLayout(null, true)).toBeNull()
    expect(popoverForLayout(null, false)).toBeNull()
  })
})
