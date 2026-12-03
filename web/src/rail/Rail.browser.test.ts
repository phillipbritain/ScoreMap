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
  gamesReady?: boolean
  orbit?: { active: boolean; toggle: () => void }
  onInstall?: () => void
  pastEvents?: { showing: boolean; toggle: () => void }
  telemetry?: { consent: 'accepted' | 'declined' | null; onChange: (consent: 'accepted' | 'declined') => void }
}

async function mountRail(options: MountOptions | boolean = {}, legacyCamera: Camera | null = null) {
  const {
    touring = false,
    tourControls = false,
    camera = null,
    leagues = [],
    settings = firstVisitSettings,
    gamesReady = true,
    orbit,
    onInstall,
    pastEvents,
    telemetry,
  } = typeof options === 'boolean' ? { touring: options, camera: legacyCamera } : options
  const onTourAgain = vi.fn()
  const onHome = vi.fn()
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  const render = (overrides: Partial<MountOptions> = {}) =>
    act(() => root!.render(createElement(Rail, {
      leagues: overrides.leagues ?? leagues,
      settings: overrides.settings ?? settings,
      onChange: vi.fn(),
      camera: 'camera' in overrides ? overrides.camera ?? null : camera,
      zoomSettings,
      onZoomIn: vi.fn(),
      onZoomOut: vi.fn(),
      onHome,
      orbit: 'orbit' in overrides ? overrides.orbit : orbit,
      touring: overrides.touring ?? touring,
      tourControls: overrides.tourControls ?? tourControls,
      gamesReady: overrides.gamesReady ?? gamesReady,
      pastEvents: 'pastEvents' in overrides ? overrides.pastEvents : pastEvents,
      feedbackContext: () => { throw new Error('not sent') },
      onTourAgain,
      onInstall: 'onInstall' in overrides ? overrides.onInstall : onInstall,
      telemetryConsent: telemetry?.consent,
      onTelemetryConsentChange: telemetry?.onChange,
    })))
  await render()
  return { onTourAgain, onHome, rerender: render }
}

const button = (label: string) => document.querySelector<HTMLButtonElement>(`.rail [aria-label^="${label}"]`)!
const popoverItem = (name: string) =>
  [...document.getElementById('rail-popover')!.querySelectorAll<HTMLButtonElement>('button')].find(
    (candidate) => !candidate.closest('[inert]') && (candidate.textContent?.includes(name) || candidate.getAttribute('aria-label')?.startsWith(name)),
  )!
const usable = (element: Element) => !element.closest('[inert]')

it('opens More as a glass menu over its button, the button gone under it, and keeps it as it closes until its glass is back in the button', async () => {
  await mountRail({ camera: { longitude: 0, latitude: 0, zoom: 5 } })
  const group = button('More').closest('.rail__group')!
  const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))

  await act(() => button('More').click())
  const menu = document.getElementById('rail-popover')!
  expect(menu.classList.contains('rail__popover--glass')).toBe(true)
  expect(menu.querySelector(':scope > .rail__popover-glass')).not.toBeNull()
  expect(group.classList.contains('rail__group--under')).toBe(true)

  await act(() => button('More').click())
  // Its button comes back as its glass shrinks into it, so the menu stays past a solid popover's way out.
  expect(group.classList.contains('rail__group--under')).toBe(false)
  await wait(popoverLeaveDuration + 30)
  expect(document.querySelector('.rail__popover--leaving')).not.toBeNull()
  await wait(glassMenuLeaveDuration - popoverLeaveDuration)
  expect(document.querySelector('.rail__popover')).toBeNull()

  // A panel (Leagues) isn't a glass menu, nor does its button go under it.
  await act(() => button('Leagues').click())
  expect(document.getElementById('rail-popover')!.classList.contains('rail__popover--glass')).toBe(false)
  expect(button('Leagues').closest('.rail__group')!.classList.contains('rail__group--under')).toBe(false)
})

it("keeps More, its popover and the Feedback panel usable during the welcome tour, and nothing else on the rail", async () => {
  const { onTourAgain } = await mountRail(true)
  expect(usable(button('More'))).toBe(true)
  for (const label of ['Zoom in', 'Home', 'Leagues', 'Display Settings']) {
    expect(usable(button(label)), label).toBe(false)
  }

  await act(() => button('More').click())
  const more = document.getElementById('rail-popover')!
  expect(usable(more)).toBe(true)
  const item = (name: string) => [...document.getElementById('rail-popover')!.querySelectorAll('button')].find((candidate) => candidate.textContent?.includes(name))!
  await act(() => item('Send feedback').click())
  expect(document.getElementById('rail-popover')?.getAttribute('aria-label')).toBe('Feedback')

  await act(() => button('More').click())
  await act(() => button('More').click())
  await act(() => item('Welcome tour').click())
  expect(onTourAgain).toHaveBeenCalledOnce()
})

it('leaves every button usable once the tour is over', async () => {
  await mountRail(false)
  for (const label of ['Zoom in', 'Leagues', 'Display Settings', 'More']) expect(usable(button(label)), label).toBe(true)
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

it('gives Leagues and Display Settings a close button that closes them, and none to More', async () => {
  await mountRail(false)
  const close = () => document.querySelector<HTMLButtonElement>('#rail-popover .rail__popover-close')
  for (const label of ['Leagues', 'Display Settings']) {
    await act(() => button(label).click())
    expect(close()?.getAttribute('aria-label'), label).toBe(`Close ${label}`)
    // A click with no pointer, as a key press makes: keyboard focus goes back to the popover's button.
    await act(() => close()!.click())
    expect(document.getElementById('rail-popover'), label).toBeNull()
    expect(document.activeElement, label).toBe(button(label))
  }
  await act(() => button('More').click())
  expect(close()).toBeNull()
  await act(() => button('More').click())
})

it('lets the viewer change analytics cookie consent in Display Settings', async () => {
  const onChange = vi.fn()
  await mountRail({ telemetry: { consent: 'declined', onChange } })

  await act(() => button('Display Settings').click())
  const cookiesSwitch = [...document.querySelectorAll<HTMLButtonElement>('#rail-popover [role="switch"]')]
    .find((control) => control.textContent?.includes('Analytics cookies'))!
  expect(cookiesSwitch).toBeDefined()
  expect(cookiesSwitch.getAttribute('aria-checked')).toBe('false')

  await act(() => cookiesSwitch.click())
  expect(onChange).toHaveBeenCalledWith('accepted')

  await act(() => root?.unmount())
  document.body.replaceChildren()
  onChange.mockClear()
  await mountRail({ telemetry: { consent: 'accepted', onChange } })
  await act(() => button('Display Settings').click())
  const acceptedSwitch = [...document.querySelectorAll<HTMLButtonElement>('#rail-popover [role="switch"]')]
    .find((control) => control.textContent?.includes('Analytics cookies'))!
  expect(acceptedSwitch.getAttribute('aria-checked')).toBe('true')

  await act(() => acceptedSwitch.click())
  expect(onChange).toHaveBeenCalledWith('declined')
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
      gamesReady: true,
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
    await mountRail()

    expect(button('Menu')).toBeNull()
    for (const label of ['Home', 'Leagues', 'Display Settings', 'More']) {
      expect(button(label), label).not.toBeNull()
    }
  })

  it('lists Home, Leagues (with filter dot), Past events, Display Settings, a divider, and More entries without More', async () => {
    await page.viewport(390, 844)
    const leagues = [{ name: 'NFL', sport: 'Football', conferences: [] }]
    const onInstall = vi.fn()
    const orbit = { active: false, toggle: vi.fn() }
    await mountRail({
      camera: { longitude: 0, latitude: 0, zoom: 5 },
      leagues,
      settings: { ...firstVisitSettings, hiddenLeagues: ['NFL'] },
      gamesReady: true,
      orbit,
      onInstall,
      pastEvents: { showing: false, toggle: vi.fn() },
    })

    await act(() => button('Menu').click())
    expect(button('Menu').getAttribute('aria-expanded')).toBe('true')
    const popover = document.getElementById('rail-popover')!
    expect(popover.getAttribute('aria-label')).toBe('Menu')

    const labels = [...popover.querySelectorAll('.phone-menu__label')].map((el) => el.textContent?.trim())
    expect(labels).toEqual([
      'Home',
      'Leagues',
      'Past events',
      'Display Settings',
      'Start Orbit mode',
      'Send feedback',
      'Install app',
      'Welcome tour',
    ])
    expect(popover.querySelector('[role="separator"]')).not.toBeNull()
    expect(popoverItem('Leagues').querySelector('.phone-menu__dot')).not.toBeNull()
    expect(popoverItem('Leagues').getAttribute('aria-label')).toContain('events filtered')
  })

  it('runs Home, Orbit, Install app and Welcome tour and closes the menu', async () => {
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
      await act(() => popoverItem(label).click())
      expect(spy, label).toHaveBeenCalledOnce()
      expect(button('Menu').getAttribute('aria-expanded'), label).toBe('false')
    }
  })

  it('toggles Past events from the list, shown pressed while on, and closes the menu', async () => {
    await page.viewport(390, 844)
    const toggle = vi.fn()
    const { rerender } = await mountRail({
      camera: { longitude: 0, latitude: 0, zoom: 5 },
      pastEvents: { showing: false, toggle },
    })

    await act(() => button('Menu').click())
    expect(popoverItem('Past events').getAttribute('aria-pressed')).toBe('false')
    expect(popoverItem('Past events').querySelector('.phone-menu__dot')).toBeNull()
    await act(() => popoverItem('Past events').click())
    expect(toggle).toHaveBeenCalledOnce()
    expect(button('Menu').getAttribute('aria-expanded')).toBe('false')

    await rerender({ pastEvents: { showing: true, toggle } })
    await act(() => button('Menu').click())
    expect(popoverItem('Past events').getAttribute('aria-pressed')).toBe('true')
    expect(popoverItem('Past events').querySelector('.phone-menu__dot')).not.toBeNull()
    await act(() => popoverItem('Past events').click())
    expect(toggle).toHaveBeenCalledTimes(2)
    expect(button('Menu').getAttribute('aria-expanded')).toBe('false')
  })

  it('drills into Leagues, Display Settings and Send feedback with Back to return, and reopens at the list after closing', async () => {
    await page.viewport(390, 844)
    await mountRail({
      camera: { longitude: 0, latitude: 0, zoom: 5 },
      gamesReady: true,
    })

    await act(() => button('Menu').click())
    for (const [entry, title] of [
      ['Leagues', 'Leagues'],
      ['Display Settings', 'Display Settings'],
      ['Send feedback', 'Feedback'],
    ] as const) {
      await act(() => popoverItem(entry).click())
      expect(document.getElementById('rail-popover')?.getAttribute('aria-label'), entry).toBe(title)
      expect(button('Menu').getAttribute('aria-expanded'), entry).toBe('true')
      await act(() => popoverItem('Back').click())
      expect(document.getElementById('rail-popover')?.getAttribute('aria-label'), `back from ${entry}`).toBe('Menu')
    }

    // Closing from a drilled-in panel via Menu button always reopens at the list.
    await act(() => popoverItem('Leagues').click())
    expect(document.getElementById('rail-popover')?.getAttribute('aria-label')).toBe('Leagues')
    await act(() => button('Menu').click())
    expect(button('Menu').getAttribute('aria-expanded')).toBe('false')
    await act(() => button('Menu').click())
    expect(document.getElementById('rail-popover')?.getAttribute('aria-label')).toBe('Menu')
  })

  it('closes on clicking the globe (outside) and on Escape', async () => {
    await page.viewport(390, 844)
    await mountRail({ camera: { longitude: 0, latitude: 0, zoom: 5 } })

    await act(() => button('Menu').click())
    await act(() => popoverItem('Display Settings').click())
    await act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }))
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 5, clientY: 5 }))
    })
    expect(button('Menu').getAttribute('aria-expanded')).toBe('false')

    await act(() => button('Menu').click())
    await act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(button('Menu').getAttribute('aria-expanded')).toBe('false')
  })

  it('keeps Menu usable during the welcome tour with only Send feedback, Install app and Welcome tour enabled, and opens/closes the list for Your controls', async () => {
    await page.viewport(390, 844)
    const onInstall = vi.fn()
    const orbit = { active: false, toggle: vi.fn() }
    const { onTourAgain, rerender } = await mountRail({
      touring: true,
      tourControls: false,
      camera: { longitude: 0, latitude: 0, zoom: 5 },
      orbit,
      onInstall,
      pastEvents: { showing: false, toggle: vi.fn() },
    })

    expect(usable(button('Menu'))).toBe(true)
    await act(() => button('Menu').click())
    for (const disabledLabel of ['Home', 'Leagues', 'Past events', 'Display Settings', 'Start Orbit mode']) {
      expect(popoverItem(disabledLabel).disabled, disabledLabel).toBe(true)
    }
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
