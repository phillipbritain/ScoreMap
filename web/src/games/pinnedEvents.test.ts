import { expect, it, vi } from 'vitest'
import { pinnedEvents } from './pinnedEvents'

it('keeps pins in order and forgets games that leave the globe', () => {
  const pins = pinnedEvents()
  const changed = vi.fn()
  const unsubscribe = pins.subscribe(changed)

  pins.toggle('a')
  pins.toggle('b')
  pins.toggle('a')
  pins.toggle('a')
  expect(pins.games()).toEqual(['b', 'a'])
  expect(pinnedEvents().games()).toEqual([])

  const before = pins.games()
  pins.retain(new Set(['a', 'b', 'c']))
  expect(pins.games()).toBe(before)
  expect(changed).toHaveBeenCalledTimes(4)

  pins.retain(new Set(['c', 'b']))
  expect(pins.games()).toEqual(['b'])
  expect(changed).toHaveBeenCalledTimes(5)
  unsubscribe()
  pins.toggle('b')
  expect(changed).toHaveBeenCalledTimes(5)
})

it('starts from the saved pins and saves each change', () => {
  const save = vi.fn()
  const pins = pinnedEvents(['a', 'b'], save)

  expect(pins.games()).toEqual(['a', 'b'])
  pins.toggle('c')
  expect(save).toHaveBeenLastCalledWith(['a', 'b', 'c'])
  pins.retain(new Set(['c']))
  expect(save).toHaveBeenLastCalledWith(['c'])
  pins.retain(new Set(['c']))
  expect(save).toHaveBeenCalledTimes(2)
})
