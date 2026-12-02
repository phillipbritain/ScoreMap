import { afterEach, describe, expect, it, vi } from 'vitest'
import { openingEvent, rememberEventPanel, replaceEventInAddress, sharedEventAddress } from './eventLink'

const page = 'https://scoremap.example/'
const event = 'nfl-401772938'

function browser(href: string, navigation: 'navigate' | 'reload') {
  const location = { href }
  const history = {
    state: { unrelated: true },
    replaceState: vi.fn((state, _unused, url?: URL) => {
      history.state = state
      if (url) location.href = url.href
    }),
  }
  const performance = { getEntriesByType: () => [{ type: navigation }] }
  vi.stubGlobal('window', { location, history })
  vi.stubGlobal('performance', performance)
  return { location, history, performance }
}

afterEach(() => vi.unstubAllGlobals())

describe('event links', () => {
  it('makes a shareable address with the event and demo board only', () => {
    expect(sharedEventAddress(`${page}?past=2026-10-13&event=old&demo#details`, event, false))
      .toBe(`${page}?event=${event}`)
    expect(sharedEventAddress(`${page}?past=2026-10-13`, event, true))
      .toBe(`${page}?demo=&event=${event}`)
  })

  it('replaces the current address and keeps the tab just for a real reload of that event', () => {
    const { location, history, performance } = browser(`${page}?past=2026-10-13`, 'navigate')
    replaceEventInAddress(event, { status: 'Final', detailsOpen: false })
    rememberEventPanel(event, { tab: 'Watch' })
    rememberEventPanel(event, { detailsOpen: true })
    expect(location.href).toBe(`${page}?past=2026-10-13&event=${event}`)
    expect(openingEvent()).toMatchObject({ id: event, reload: false, tab: undefined })
    performance.getEntriesByType = () => [{ type: 'reload' }]
    expect(openingEvent()).toMatchObject({ id: event, reload: true, tab: 'Watch', detailsOpen: true })

    replaceEventInAddress('nfl-2', { status: 'Final', detailsOpen: true })
    expect(openingEvent()).toMatchObject({ id: 'nfl-2', tab: undefined })
    replaceEventInAddress(null)
    expect(location.href).toBe(`${page}?past=2026-10-13`)
    expect(history.state).toEqual({ unrelated: true })
  })
})
