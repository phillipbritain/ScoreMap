import { describe, expect, it } from 'vitest'
import { glassMenuLeaveDuration } from './glassMenu'
import {
  activePopoverButton,
  canZoom,
  isGlassPopover,
  isModalPopover,
  isPhoneSubPanel,
  menuPress,
  nextPopover,
  popoverForLayout,
  popoverHasHeader,
  popoverLabel,
  popoverLeaveDuration,
  popoverLeaveMs,
  railPopoverClassName,
  settingsPress,
} from './railPopover'

describe('canZoom', () => {
  const limits = { minZoom: 1, maxZoom: 6, startZoom: 3 }

  it('allows stepping in and out while between limits, and stops at either end', () => {
    expect(canZoom({ longitude: 0, latitude: 0, zoom: 3 }, limits)).toEqual({ in: true, out: true })
    expect(canZoom({ longitude: 0, latitude: 0, zoom: 6 }, limits)).toEqual({ in: false, out: true })
    expect(canZoom({ longitude: 0, latitude: 0, zoom: 1 }, limits)).toEqual({ in: true, out: false })
  })
})

describe('rail popover state and surface policy', () => {
  it('opens, switches, toggles, and closes popovers across Settings, Feed, Feedback, and phone Menu', () => {
    expect(nextPopover(null, settingsPress(null))).toBe('settings')
    expect(nextPopover('settings', settingsPress('settings'))).toBeNull()
    expect(nextPopover('feedback', settingsPress('feedback'))).toBeNull()
    expect(nextPopover('settings', { press: 'past' })).toBe('past')
    expect(nextPopover('past', 'escape')).toBeNull()
    expect(nextPopover('past', 'outside')).toBeNull()

    expect(nextPopover(null, menuPress(null))).toBe('menu')
    expect(nextPopover('menu', menuPress('menu'))).toBeNull()
    expect(nextPopover('settings', menuPress('settings'))).toBeNull()
  })

  it('drops the phone Menu popover when crossing to desktop while keeping sub-panels', () => {
    expect(popoverForLayout('menu', true)).toBe('menu')
    expect(popoverForLayout('menu', false)).toBeNull()
    expect(popoverForLayout('settings', false)).toBe('settings')
    expect(isPhoneSubPanel('menu')).toBe(false)
    expect(isPhoneSubPanel('settings')).toBe(true)
    expect(isPhoneSubPanel('past')).toBe(true)
    expect(isPhoneSubPanel('feedback')).toBe(true)
  })

  it('distinguishes glass menus from solid surfaces and maps active buttons, headers, labels, and modal mode', () => {
    // ADR-0018 & ADR-0023: Feed on desktop and the whole phone sheet are glass; Settings and Feedback on desktop are solid.
    expect(isGlassPopover('past', false)).toBe(true)
    expect(isGlassPopover('settings', false)).toBe(false)
    expect(isGlassPopover('feedback', false)).toBe(false)
    expect(isGlassPopover('settings', true)).toBe(true)
    expect(isGlassPopover('menu', true)).toBe(true)

    expect(popoverLeaveMs('past', false)).toBe(glassMenuLeaveDuration)
    expect(popoverLeaveMs('settings', false)).toBe(popoverLeaveDuration)
    expect(popoverLeaveMs('settings', true)).toBe(glassMenuLeaveDuration)

    expect(activePopoverButton('feedback', false)).toBe('settings')
    expect(activePopoverButton('past', false)).toBe('past')
    expect(activePopoverButton('settings', true)).toBe('menu')

    expect(isModalPopover('feedback')).toBe(true)
    expect(isModalPopover('settings')).toBe(false)
    expect(popoverHasHeader('settings')).toBe(true)
    expect(popoverHasHeader('past')).toBe(false)
    expect(popoverHasHeader('feedback')).toBe(false)
    expect(popoverLabel('past')).toBe('Feed')

    expect(railPopoverClassName('past', false, false)).toBe('rail__popover rail__popover--glass')
    expect(railPopoverClassName('settings', true, false)).toBe('rail__popover rail__popover--leaving')
    expect(railPopoverClassName('menu', true, true)).toBe('rail__popover rail__popover--phone rail__popover--glass rail__popover--leaving')
  })
})
