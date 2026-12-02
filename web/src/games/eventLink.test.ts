import { afterEach, describe, expect, it, vi } from 'vitest'
import { openingEvent, rememberEventPanel, rememberOpenEvent } from './eventLink'

const event = 'nfl-401772938'

function sessionStorage() {
  const items = new Map<string, string>()
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
  vi.stubGlobal('sessionStorage', storage)
  return items
}

afterEach(() => vi.unstubAllGlobals())

describe('the open event, kept for a refresh', () => {
  it('opens nothing when no event panel was open', () => {
    sessionStorage()
    expect(openingEvent()).toEqual({ id: null, reload: false, tab: undefined, status: undefined })
  })

  it('keeps the open event with its tab and its status as it opened, and forgets it once closed', () => {
    sessionStorage()
    rememberOpenEvent(event, 'Live')
    rememberEventPanel(event, { tab: 'Watch' })
    rememberOpenEvent(event, 'Final')
    expect(openingEvent()).toEqual({ id: event, reload: true, tab: 'Watch', status: 'Live' })

    rememberOpenEvent('nfl-2', 'Final')
    rememberEventPanel(event, { tab: 'Stats' })
    expect(openingEvent()).toEqual({ id: 'nfl-2', reload: true, tab: undefined, status: 'Final' })

    rememberOpenEvent(null)
    expect(openingEvent().id).toBeNull()
  })

  it('opens nothing when the browser blocks storage', () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => { throw new DOMException('The operation is insecure.', 'SecurityError') },
      setItem: () => { throw new DOMException('The operation is insecure.', 'SecurityError') },
      removeItem: () => {},
    })
    expect(() => rememberOpenEvent(event, 'Live')).not.toThrow()
    expect(openingEvent().id).toBeNull()
  })
})
