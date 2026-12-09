import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { WhenChoices } from './WhenChoices'
import '../index.css'

let root: Root | undefined
let host: HTMLElement | undefined

async function render(element: ReturnType<typeof createElement>) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root!.render(element))
}

afterEach(async () => {
  await act(async () => root?.unmount())
  host?.remove()
})

const buttonNamed = (name: string) => [...host!.querySelectorAll('button')].find((button) => button.getAttribute('aria-label') === name || button.textContent?.trim() === name)!

it('picks live or a recent day, checking the one that shows', async () => {
  const onPick = vi.fn()
  const onLive = vi.fn()
  const choices = (past: { showing: boolean; day: string | null }) =>
    createElement(WhenChoices, { past: { ...past, today: '2026-11-30' }, onPick, onLive })
  await render(choices({ showing: false, day: null }))
  expect(host!.querySelector('[aria-checked="true"]')?.textContent).toBe('Live now')

  await act(async () => buttonNamed('Yesterday').click())
  expect(onPick).toHaveBeenCalledWith('2026-11-29')

  await act(async () => root!.render(choices({ showing: true, day: '2026-11-28' })))
  expect(host!.querySelector('[aria-checked="true"]')?.textContent).toBe('Sat, Nov 28')
  await act(async () => buttonNamed('Live now').click())
  expect(onLive).toHaveBeenCalledOnce()
})

it("picks another day from Another day…'s calendar at a tap", async () => {
  const onPick = vi.fn()
  await render(createElement(WhenChoices, { past: { showing: false, day: null, today: '2026-11-30' }, onPick, onLive: vi.fn() }))
  await act(async () => buttonNamed('Another day…').click())
  // It opens on today's month, today ringed and focused, with no month after it.
  expect(host!.querySelector('.day-calendar__month')?.textContent).toBe('November 2026')
  expect(document.activeElement).toBe(host!.querySelector('[data-day="2026-11-30"]'))
  expect(host!.querySelector('[aria-current="date"]')?.getAttribute('data-day')).toBe('2026-11-30')
  expect(buttonNamed('Month after').disabled).toBe(true)

  await act(async () => buttonNamed('Month before').click())
  expect(host!.querySelector('.day-calendar__month')?.textContent).toBe('October 2026')
  await act(async () => host!.querySelector<HTMLButtonElement>('[data-day="2026-10-12"]')!.click())
  expect(onPick).toHaveBeenCalledExactlyOnceWith('2026-10-12')
})

it('keeps the calendar to days up to today, moves by the arrow keys, and goes Back to the days', async () => {
  const onPick = vi.fn()
  await render(createElement(WhenChoices, { past: { showing: true, day: '2026-11-10', today: '2026-11-30' }, onPick, onLive: vi.fn() }))
  await act(async () => buttonNamed('Another day…').click())
  // It opens on the day showing, lit as picked.
  expect(host!.querySelector('[aria-pressed="true"]')?.getAttribute('data-day')).toBe('2026-11-10')
  expect(document.activeElement).toBe(host!.querySelector('[data-day="2026-11-10"]'))

  const key = (name: string) =>
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
  await act(async () => key('ArrowDown'))
  expect(document.activeElement?.getAttribute('data-day')).toBe('2026-11-17')
  await act(async () => key('ArrowUp'))
  await act(async () => key('ArrowUp'))
  expect(document.activeElement?.getAttribute('data-day')).toBe('2026-11-03')
  // Still in the calendar: its own arrow keys moved nothing else.
  expect(host!.querySelector('.day-calendar')).not.toBeNull()

  // Nothing after today, on the page or by the keys.
  expect(host!.querySelector<HTMLButtonElement>('[data-day="2026-12-01"]')).toBeNull()
  await act(async () => key('PageDown'))
  await act(async () => key('ArrowRight'))
  expect(document.activeElement?.getAttribute('data-day')).toBe('2026-11-30')
  expect(onPick).not.toHaveBeenCalled()

  await act(async () => buttonNamed('Back').click())
  expect(host!.querySelector('.day-calendar')).toBeNull()
  expect(document.activeElement).toBe(buttonNamed('Another day…'))
})
