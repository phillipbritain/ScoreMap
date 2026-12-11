import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import type { LeagueList } from '../settings/leagues'
import { firstVisitSettings, isLeagueOn, type ViewerSettings } from '../settings/viewerSettings'
import { WelcomeTourScreen } from './WelcomeTourScreen'
import '../index.css'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const leagues = [
  { name: 'NFL', sport: 'Football', conferences: [] },
  { name: 'NCAA Football', sport: 'Football', conferences: ['SEC', 'ACC'] },
  { name: 'NBA', sport: 'Basketball', conferences: [] },
]

const readyLeagues: LeagueList = { status: 'ready', leagues, retry: () => {} }

let root: Root | undefined
let host: HTMLElement | undefined

afterEach(async () => {
  await act(() => root?.unmount())
  root = undefined
  host?.remove()
  host = undefined
})

async function mountTour({
  leagueList = readyLeagues,
  settings = firstVisitSettings,
  onChange = vi.fn<(next: ViewerSettings) => void>(),
  onFinish = vi.fn<() => void>(),
}: {
  leagueList?: LeagueList
  settings?: ViewerSettings
  onChange?: (next: ViewerSettings) => void
  onFinish?: () => void
} = {}) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(() =>
    root!.render(createElement(WelcomeTourScreen, { leagueList, settings, onChange, onFinish })),
  )
  return { onChange, onFinish }
}

const button = (label: string) =>
  [...host!.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === label)

const tab = (label: string) =>
  [...host!.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((b) => b.textContent?.includes(label))!

describe('WelcomeTourScreen', () => {
  it('walks through all four slides via Next, Back, and slide tabs', async () => {
    await page.viewport(1024, 768)
    await mountTour()

    expect(host!.querySelector('h2')?.textContent).toBe("Every live event, where it's played")
    expect(tab('Live Globe').getAttribute('aria-selected')).toBe('true')
    expect(button('Back')).toBeUndefined()

    await act(() => button('Next')!.click())
    expect(host!.querySelector('h2')?.textContent).toBe('Open full stats, or scan every event')
    expect(tab('Deep Details').getAttribute('aria-selected')).toBe('true')

    await act(() => button('Next')!.click())
    expect(host!.querySelector('h2')?.textContent).toBe('Past events, Top Events & Orbit')
    expect(tab('Your Controls').getAttribute('aria-selected')).toBe('true')

    await act(() => button('Next')!.click())
    expect(host!.querySelector('h2')?.textContent).toBe('What would you like to see first?')
    expect(tab('Pick Sports').getAttribute('aria-selected')).toBe('true')
    expect(button('Next')).toBeUndefined()

    await act(() => button('Back')!.click())
    expect(tab('Your Controls').getAttribute('aria-selected')).toBe('true')

    await act(() => tab('Live Globe').click())
    expect(tab('Live Globe').getAttribute('aria-selected')).toBe('true')
  })

  it('closes and finishes the tour from Skip tour, the close button, and Escape', async () => {
    await page.viewport(1024, 768)

    const skip = await mountTour()
    await act(() => button('Skip tour')!.click())
    expect(skip.onFinish).toHaveBeenCalledOnce()

    await act(() => root?.unmount())
    host?.remove()

    const close = await mountTour()
    await act(() => host!.querySelector<HTMLButtonElement>('[aria-label="Close tour"]')!.click())
    expect(close.onFinish).toHaveBeenCalledOnce()

    await act(() => root?.unmount())
    host?.remove()

    const escape = await mountTour()
    await act(() => userEvent.keyboard('{Escape}'))
    expect(escape.onFinish).toHaveBeenCalledOnce()
  })

  it('applies Top Events or Everything from Pick Sports and finishes the tour', async () => {
    await page.viewport(1024, 768)
    const onChange = vi.fn<(next: ViewerSettings) => void>()
    const onFinish = vi.fn<() => void>()
    await mountTour({ onChange, onFinish })

    await act(() => tab('Pick Sports').click())
    const topEvents = [...host!.querySelectorAll<HTMLButtonElement>('.welcome-tour__choice')].find((b) =>
      b.textContent?.includes('Top Events'),
    )!
    await act(() => topEvents.click())

    expect(onChange).toHaveBeenCalledOnce()
    expect(onChange.mock.calls[0][0].topEventsOnly).toBe(true)
    expect(onFinish).toHaveBeenCalledOnce()
  })

  it('lets My Leagues pick leagues and conferences before applying them', async () => {
    await page.viewport(1024, 768)
    const onChange = vi.fn<(next: ViewerSettings) => void>()
    const onFinish = vi.fn<() => void>()
    await mountTour({ onChange, onFinish })

    await act(() => tab('Pick Sports').click())
    const myLeagues = [...host!.querySelectorAll<HTMLButtonElement>('.welcome-tour__choice')].find((b) =>
      b.textContent?.includes('My Leagues'),
    )!
    await act(() => myLeagues.click())

    // Nothing picked yet: submit button is disabled and settings haven't changed.
    expect(button('Show these')!.disabled).toBe(true)
    expect(onChange).not.toHaveBeenCalled()

    await act(() => button('NCAA Football')!.click())
    const confToggle = host!.querySelector<HTMLButtonElement>('.leagues-league button[aria-expanded]')!
    await act(() => confToggle.click())
    await act(() => button('SEC')!.click())

    const submit = button('Show 1 selected')!
    expect(submit.disabled).toBe(false)
    await act(() => submit.click())

    expect(onChange).toHaveBeenCalledOnce()
    const applied = onChange.mock.calls[0][0]
    expect(applied.topEventsOnly).toBe(false)
    expect(isLeagueOn(applied, 'NCAA Football')).toBe(true)
    expect(isLeagueOn(applied, 'NFL')).toBe(false)
    expect(applied.chosenConferences).toEqual({ 'NCAA Football': ['SEC'] })
    expect(onFinish).toHaveBeenCalledOnce()
  })
})
