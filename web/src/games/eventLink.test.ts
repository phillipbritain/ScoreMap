import { afterEach, describe, expect, it, vi } from 'vitest'
import { openingEvent, rememberOpenEvent, sessionOpenEvents } from './eventLink'
import { memoryOpenEvents } from './openingEventLifecycle'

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

describe.each([
  ['in session storage', () => { sessionStorage(); return sessionOpenEvents }],
  ['in memory', () => memoryOpenEvents()],
])('the open event, kept for a refresh %s', (_, storage) => {
  it('opens nothing when no event panel was open', () => {
    expect(storage().load()).toEqual({ id: null, reload: false, tab: undefined, status: undefined })
  })

  it('keeps the open event with its tab and its status as it opened, and forgets it once closed', () => {
    const kept = storage()
    kept.remember(event, 'Live')
    kept.rememberTab(event, 'Watch')
    kept.remember(event, 'Final')
    expect(kept.load()).toMatchObject({ id: event, tab: 'Watch', status: 'Live' })

    kept.remember('nfl-2', 'Final')
    kept.rememberTab(event, 'Stats')
    expect(kept.load()).toMatchObject({ id: 'nfl-2', tab: undefined, status: 'Final' })

    kept.remember(null)
    expect(kept.load().id).toBeNull()
  })
})

describe('what an earlier page kept', () => {
  it('comes back from session storage', () => {
    sessionStorage()
    rememberOpenEvent(event, 'Live')
    expect(openingEvent()).toEqual({ id: event, reload: true, tab: undefined, status: 'Live' })
  })

  it('starts memory storage', () => {
    expect(memoryOpenEvents({ id: event, tab: 'Watch', status: 'Live' }).load()).toEqual({ id: event, reload: true, tab: 'Watch', status: 'Live' })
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
