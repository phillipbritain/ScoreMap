import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { page } from 'vitest/browser'
import type { Camera } from '../globe/camera'
import { zoomSettings } from '../globe/zoomLevels'
import { firstVisitSettings, type League, type ViewerSettings } from '../settings/viewerSettings'
import { touchPointer } from '../welcomeTour/welcomeTour'
import { glassMenuLeaveDuration } from './glassMenu'
import { Rail } from './Rail'
import { popoverLeaveDuration } from './railControls'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let root: Root | undefined

afterEach(async () => {
  await act(() => root?.unmount())
  document.body.replaceChildren()
  await page.viewport(1024, 768)
})

interface MountOptions {
  touring?: boolean
  tourControls?: boolean
  camera?: Camera | null
  leagues?: readonly League[]
  settings?: ViewerSettings
  orbit?: { active: boolean; toggle: () => void }
  onInstall?: () => void
  pastEvents?: boolean
  viewToggle?: { view: 'globe' | 'split'; onChange: (view: 'globe' | 'split') => void }
}

async function mountRail(options: MountOptions | boolean = {}, legacyCamera: Camera | null = null) {
  const {
    touring = false,
    tourControls = false,
    camera = null,
    leagues = [],
    settings = firstVisitSettings,
    orbit,
    onInstall,
    pastEvents = false,
    viewToggle,
  } = typeof options === 'boolean' ? { touring: options, camera: legacyCamera } : options
  const onTourAgain = vi.fn()
  const onHome = vi.fn()
  const onChange = vi.fn()
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const render = (overrides: Partial<MountOptions> = {}) =>
    act(() => root!.render(createElement(Rail, {
      leagues: overrides.leagues ?? leagues,
      settings: overrides.settings ?? settings,
      onChange,
      camera: 'camera' in overrides ? overrides.camera ?? null : camera,
      zoomSettings,
      onZoomIn: vi.fn(),
      onZoomOut: vi.fn(),
      onHome,
      orbit: 'orbit' in overrides ? overrides.orbit : orbit,
      touring: overrides.touring ?? touring,
      tourControls: overrides.tourControls ?? tourControls,
      feedbackContext: () => { throw new Error('not sent') },
      onTourAgain,
      onInstall: 'onInstall' in overrides ? overrides.onInstall : onInstall,
      viewToggle,
      pastEvents: pastEvents ? { past: { showing: false, day: null, today: '2026-12-08' }, ready: true, onPick: vi.fn(), onLive: vi.fn() } : undefined,
    })))
  await render()
  return { onTourAgain, onHome, onChange, rerender: render }
}

const button = (label: string) => document.querySelector<HTMLButtonElement>(`.rail [aria-label^="${label}"]`)!
const popoverItem = (name: string) =>
  [...document.getElementById('rail-popover')!.querySelectorAll<HTMLButtonElement>('button')].find(
    (candidate) => !candidate.closest('[inert]') && (candidate.textContent?.includes(name) || candidate.getAttribute('aria-label')?.startsWith(name)),
  )!
const usable = (element: Element) => !element.closest('[inert]')

it('opens Feed as a glass menu over its button, the button gone under it, and keeps it as it closes until its glass is back in the button', async () => {
  await mountRail({ camera: { longitude: 0, latitude: 0, zoom: 5 }, pastEvents: true })
  // Feed shares its group with Settings and Top Events, so the button alone goes under its menu.
  const under = () => button('Feed').classList.contains('rail__button--under')
  const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))

  await act(() => button('Feed').click())
  const menu = document.getElementById('rail-popover')!
  expect(menu.classList.contains('rail__popover--glass')).toBe(true)
  expect(menu.querySelector(':scope > .rail__popover-glass')).not.toBeNull()
  expect(under()).toBe(true)
  expect(button('Feed').closest('.rail__group')!.classList.contains('rail__group--under')).toBe(false)

  await act(() => button('Feed').click())
  // Its button comes back as its glass shrinks into it, so the menu stays past a solid popover's way out.
  expect(under()).toBe(false)
  await wait(popoverLeaveDuration + 30)
  expect(document.querySelector('.rail__popover--leaving')).not.toBeNull()
  await wait(glassMenuLeaveDuration - popoverLeaveDuration)
  expect(document.querySelector('.rail__popover')).toBeNull()

  // A panel (Settings) isn't a glass menu, nor does its button go under it.
  await act(() => button('Settings').click())
  expect(document.getElementById('rail-popover')!.classList.contains('rail__popover--glass')).toBe(false)
  expect(button('Settings').closest('.rail__group')!.classList.contains('rail__group--under')).toBe(false)
})

it("keeps Settings, only Extra's entries at its foot, and the Feedback panel usable during the welcome tour, and nothing else on the rail", async () => {
  const { onTourAgain } = await mountRail({ touring: true, camera: { longitude: 0, latitude: 0, zoom: 5 }, orbit: { active: false, toggle: vi.fn() } })
  expect(usable(button('Settings'))).toBe(true)
  for (const label of ['Zoom in', 'Home', 'Top Events', 'My Leagues']) {
    expect(usable(button(label)), label).toBe(false)
  }

  await act(() => button('Settings').click())
  const sections = [...document.getElementById('rail-popover')!.querySelectorAll('.settings-section')]
  expect(sections.map((section) => usable(section))).toEqual([false, false, true])
  const item = (name: string) => [...document.getElementById('rail-popover')!.querySelectorAll('button')].find((candidate) => candidate.textContent?.includes(name))
  expect(item('Orbit')).toBeUndefined()
  await act(() => item('Send feedback')!.click())
  expect(document.getElementById('rail-popover')?.getAttribute('aria-label')).toBe('Feedback')
  expect(button('Settings').getAttribute('aria-expanded')).toBe('true')

  // Settings' button closes the Feedback panel it opened, then opens Settings again.
  await act(() => button('Settings').click())
  expect(document.getElementById('rail-popover')).toBeNull()
  await act(() => button('Settings').click())
  await act(() => item('Welcome tour')!.click())
  expect(onTourAgain).toHaveBeenCalledOnce()
})

it('leaves every button usable once the tour is over', async () => {
  await mountRail(false)
  for (const label of ['Zoom in', 'Settings', 'Top Events', 'My Leagues']) expect(usable(button(label)), label).toBe(true)
})

it('offers Home on a touchscreen with only gesture-based manual zoom', async () => {
  const matchMedia = window.matchMedia.bind(window)
  const touch = vi.spyOn(window, 'matchMedia').mockImplementation(query => matchMedia(query === touchPointer ? '(min-width: 0px)' : query))
  onTestFinished(() => { touch.mockRestore() })
  const { onHome } = await mountRail(false, { longitude: 0, latitude: 0, zoom: 16 })

  expect(button('Zoom in')).toBeNull()
  expect(button('Zoom out')).toBeNull()
  await act(() => button('Home').click())
  expect(onHome).toHaveBeenCalledOnce()
})

it('picks Top Events or My Leagues from the two halves of one button, last on the rail, the one showing pressed at once', async () => {
  const { onChange, rerender } = await mountRail(false)
  const groups = [...document.querySelectorAll('.rail .rail__group')]
  expect(groups.indexOf(button('Top Events').closest('.rail__group')!)).toBe(groups.length - 1)
  expect(button('Top Events').closest('.rail__button')).toBe(button('My Leagues').closest('.rail__button'))
  const pressed = () => ['Top Events', 'My Leagues'].filter((name) => button(name).getAttribute('aria-pressed') === 'true')
  expect(pressed()).toEqual(['My Leagues'])

  await act(() => button('My Leagues').click())
  expect(onChange).not.toHaveBeenCalled()

  await act(() => button('Top Events').click())
  expect(pressed()).toEqual(['Top Events'])
  await vi.waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ ...firstVisitSettings, topEventsOnly: true }))

  await rerender({ settings: { ...firstVisitSettings, topEventsOnly: true } })
  expect(pressed()).toEqual(['Top Events'])
  await act(() => button('My Leagues').click())
  expect(pressed()).toEqual(['My Leagues'])
  await vi.waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ ...firstVisitSettings, topEventsOnly: false }))
})

it('ends with Globe view / List view on desktop and tablets, but not in the phone rail', async () => {
  const onChange = vi.fn()
  await mountRail({ viewToggle: { view: 'globe', onChange } })
  const groups = [...document.querySelectorAll('.rail .rail__group')]
  expect(groups.indexOf(button('Show List view').closest('.rail__group')!)).toBe(groups.length - 1)
  await act(() => button('Show List view').click())
  expect(onChange).toHaveBeenCalledWith('split')

  await act(() => root?.unmount())
  await page.viewport(390, 844)
  await mountRail({ viewToggle: { view: 'globe', onChange } })
  expect(button('Show List view')).toBeNull()
})

it("picks leagues in Settings while Top Events shows, without switching to My Leagues", async () => {
  const leagues = [{ name: 'NFL', sport: 'Football', conferences: [] }]
  const { onChange } = await mountRail({ leagues, settings: { ...firstVisitSettings, topEventsOnly: true } })
  await act(() => button('Settings').click())
  const chip = [...document.querySelectorAll<HTMLButtonElement>('#rail-popover .rail-sport .rail-chip')].find((c) => c.textContent?.includes('NFL'))!
  expect(usable(chip)).toBe(true)
  await act(() => chip.click())
  expect(onChange).toHaveBeenLastCalledWith({ ...firstVisitSettings, topEventsOnly: true, hiddenLeagues: ['NFL'] })
})

it("lists Extra's entries at the foot of Settings, Orbit's dot on Settings' button while it's on", async () => {
  const orbit = { active: true, toggle: vi.fn() }
  const onInstall = vi.fn()
  await mountRail({ camera: { longitude: 0, latitude: 0, zoom: 5 }, orbit, onInstall })
  expect(button('Settings').getAttribute('aria-label')).toBe('Settings (Orbit on)')
  await act(() => button('Settings').click())
  const sections = [...document.querySelectorAll('#rail-popover .settings-section')]
  expect(sections.map((section) => section.querySelector('h3')?.textContent)).toEqual(['Display', 'Leagues', 'Extra'])
  const entries = [...sections[2].querySelectorAll('button')].map((entry) => entry.textContent)
  expect(entries).toEqual(['End Orbit mode', 'Install app', 'Welcome tour', 'Send feedback'])
  await act(() => sections[2].querySelector('button')!.click())
  expect(orbit.toggle).toHaveBeenCalledOnce()
  expect(document.getElementById('rail-popover')).toBeNull()
})

it('gives Settings a close button that closes it, and none to Feed', async () => {
  await mountRail({ pastEvents: true })
  const close = () => document.querySelector<HTMLButtonElement>('#rail-popover .rail__popover-close')
  for (const label of ['Settings']) {
    await act(() => button(label).click())
    expect(close()?.getAttribute('aria-label'), label).toBe(`Close ${label}`)
    // A click with no pointer, as a key press makes: keyboard focus goes back to the popover's button.
    await act(() => close()!.click())
    expect(document.getElementById('rail-popover'), label).toBeNull()
    expect(document.activeElement, label).toBe(button(label))
  }
  await act(() => button('Feed').click())
  expect(close()).toBeNull()
  await act(() => button('Feed').click())
})

describe('on phones', () => {
  it.each([
    ['portrait phone (390×844)', 390, 844],
    ['landscape phone (844×390)', 844, 390],
  ] as const)('shows a single Menu button with no badge or dot on %s', async (_, width, height) => {
    await page.viewport(width, height)
    const leagues = [{ name: 'NFL', sport: 'Football', conferences: [] }]
    await mountRail({
      camera: { longitude: 0, latitude: 0, zoom: 5 },
      leagues,
      settings: { ...firstVisitSettings, hiddenLeagues: ['NFL'] },
    })

    const buttons = [...document.querySelectorAll<HTMLButtonElement>('.rail__button')]
    expect(buttons).toHaveLength(1)
    expect(buttons[0].getAttribute('aria-label')).toBe('Menu')
    expect(buttons[0].querySelector('.rail__badge')).toBeNull()
    expect(buttons[0].querySelector('.rail__dot')).toBeNull()
    expect(buttons[0].getAttribute('aria-expanded')).toBe('false')
  })

  it('keeps the rail column on tablets (768×1024)', async () => {
    await page.viewport(768, 1024)
    await mountRail({ pastEvents: true })

    expect(button('Menu')).toBeNull()
    for (const label of ['Home', 'Settings', 'Feed']) {
      expect(button(label), label).not.toBeNull()
    }
  })

  it("lists Home, Settings (with the leagues filter dot) and the Top Events / My Leagues choice, Extra's entries left to Settings' foot", async () => {
    await page.viewport(390, 844)
    const leagues = [{ name: 'NFL', sport: 'Football', conferences: [] }]
    const onInstall = vi.fn()
    const orbit = { active: false, toggle: vi.fn() }
    await mountRail({
      camera: { longitude: 0, latitude: 0, zoom: 5 },
      leagues,
      settings: { ...firstVisitSettings, hiddenLeagues: ['NFL'] },
      orbit,
      onInstall,
    })

    await act(() => button('Menu').click())
    expect(button('Menu').getAttribute('aria-expanded')).toBe('true')
    const popover = document.getElementById('rail-popover')!
    expect(popover.getAttribute('aria-label')).toBe('Menu')

    const labels = [...popover.querySelectorAll('.phone-menu__label')].map((el) => el.textContent?.trim())
    expect(labels).toEqual(['Home', 'Settings', 'Top Events', 'My Leagues'])
    expect(popover.querySelector('.phone-menu > li:last-child .top-events-choice')).not.toBeNull()
    expect(popover.querySelector('[role="separator"]')).toBeNull()
    expect(popoverItem('Settings').querySelector('.phone-menu__dot')).not.toBeNull()
    expect(popoverItem('Settings').getAttribute('aria-label')).toContain('events filtered')

    await act(() => popoverItem('Settings').click())
    const extra = [...document.querySelectorAll('#rail-popover .settings-section--extra .more__item')].map((el) => el.textContent?.trim())
    expect(extra).toEqual(['Start Orbit mode', 'Install app', 'Welcome tour', 'Send feedback'])
  })

  it('picks Top Events from its row in the Menu, checked at once, keeping the Menu open', async () => {
    await page.viewport(390, 844)
    const { onChange } = await mountRail({ camera: { longitude: 0, latitude: 0, zoom: 5 } })
    await act(() => button('Menu').click())
    expect(popoverItem('My Leagues').getAttribute('aria-pressed')).toBe('true')
    const entry = popoverItem('Top Events')
    expect(entry.getAttribute('aria-pressed')).toBe('false')
    await act(() => entry.click())
    expect(entry.getAttribute('aria-pressed')).toBe('true')
    expect(entry.querySelector('.top-events-choice__check')).not.toBeNull()
    await vi.waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ ...firstVisitSettings, topEventsOnly: true }))
    expect(document.getElementById('rail-popover')?.getAttribute('aria-label')).toBe('Menu')
  })

  it("runs Home from the Menu, and Orbit, Install app and Welcome tour from Settings' foot, each closing the menu", async () => {
    await page.viewport(390, 844)
    const onInstall = vi.fn()
    const orbit = { active: false, toggle: vi.fn() }
    const { onHome, onTourAgain } = await mountRail({
      camera: { longitude: 0, latitude: 0, zoom: 5 },
      orbit,
      onInstall,
    })

    for (const [label, spy] of [
      ['Home', onHome],
      ['Start Orbit mode', orbit.toggle],
      ['Install app', onInstall],
      ['Welcome tour', onTourAgain],
    ] as const) {
      await act(() => button('Menu').click())
      if (label !== 'Home') await act(() => popoverItem('Settings').click())
      await act(() => popoverItem(label).click())
      expect(spy, label).toHaveBeenCalledOnce()
      expect(button('Menu').getAttribute('aria-expanded'), label).toBe('false')
    }
  })

  it('opens Settings in the Menu\'s place, and Send feedback from its foot in Settings\' place, each closed by its close button, and reopens at the list after closing', async () => {
    await page.viewport(390, 844)
    await mountRail({
      camera: { longitude: 0, latitude: 0, zoom: 5 },
    })

    await act(() => button('Menu').click())
    for (const [entry, title] of [
      ['Settings', 'Settings'],
      ['Send feedback', 'Feedback'],
    ] as const) {
      if (entry === 'Send feedback') await act(() => popoverItem('Settings').click())
      await act(() => popoverItem(entry).click())
      expect(document.getElementById('rail-popover')?.getAttribute('aria-label'), entry).toBe(title)
      expect(button('Menu').getAttribute('aria-expanded'), entry).toBe('true')
      await act(() => popoverItem(`Close ${title}`).click())
      expect(button('Menu').getAttribute('aria-expanded'), `closed from ${entry}`).toBe('false')
      await act(() => button('Menu').click())
      expect(document.getElementById('rail-popover')?.getAttribute('aria-label'), `reopened after ${entry}`).toBe('Menu')
    }

    // Closing from a drilled-in panel via Menu button always reopens at the list.
    await act(() => popoverItem('Settings').click())
    expect(document.getElementById('rail-popover')?.getAttribute('aria-label')).toBe('Settings')
    await act(() => button('Menu').click())
    expect(button('Menu').getAttribute('aria-expanded')).toBe('false')
    await act(() => button('Menu').click())
    expect(document.getElementById('rail-popover')?.getAttribute('aria-label')).toBe('Menu')
  })

  it('closes on clicking the globe (outside) and on Escape', async () => {
    await page.viewport(390, 844)
    await mountRail({ camera: { longitude: 0, latitude: 0, zoom: 5 } })

    await act(() => button('Menu').click())
    await act(() => popoverItem('Settings').click())
    await act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }))
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 5, clientY: 5 }))
    })
    expect(button('Menu').getAttribute('aria-expanded')).toBe('false')

    await act(() => button('Menu').click())
    await act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(button('Menu').getAttribute('aria-expanded')).toBe('false')
  })

  it("keeps Menu usable during the welcome tour with only Settings enabled, only Extra's entries at its foot in reach, and opens/closes the list for Your controls", async () => {
    await page.viewport(390, 844)
    const onInstall = vi.fn()
    const orbit = { active: false, toggle: vi.fn() }
    const { onTourAgain, rerender } = await mountRail({
      touring: true,
      tourControls: false,
      camera: { longitude: 0, latitude: 0, zoom: 5 },
      orbit,
      onInstall,
    })

    expect(usable(button('Menu'))).toBe(true)
    await act(() => button('Menu').click())
    for (const disabledLabel of ['Home', 'Top Events', 'My Leagues']) {
      expect(popoverItem(disabledLabel).disabled, disabledLabel).toBe(true)
    }
    expect(popoverItem('Settings').disabled).toBe(false)
    await act(() => popoverItem('Settings').click())
    const sections = [...document.querySelectorAll('#rail-popover .phone-sheet__panel .settings-section')]
    expect(sections.map((section) => usable(section))).toEqual([false, false, true])
    expect(popoverItem('Start Orbit mode')).toBeUndefined()
    for (const enabledLabel of ['Send feedback', 'Install app', 'Welcome tour']) {
      expect(popoverItem(enabledLabel).disabled, enabledLabel).toBe(false)
    }
    await act(() => popoverItem('Welcome tour').click())
    expect(onTourAgain).toHaveBeenCalledOnce()

    // Entering Your controls automatically opens the Menu list, and leaving closes it.
    await rerender({ touring: true, tourControls: true })
    expect(document.getElementById('rail-popover')?.getAttribute('aria-label')).toBe('Menu')
    expect(document.getElementById('rail-popover')?.hasAttribute('data-tour-showcase')).toBe(true)
    await rerender({ touring: true, tourControls: false })
    expect(button('Menu').getAttribute('aria-expanded')).toBe('false')
  })
})
