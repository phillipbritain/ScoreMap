import { describe, expect, it } from 'vitest'
import { isPageSelectAll } from './selectAll'

const element = (inField: boolean) => ({ closest: () => (inField ? {} : null) }) as unknown as Element
const press = (key: string, keys: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>>, inField = false) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...keys,
  target: element(inField),
})

describe('isPageSelectAll', () => {
  it('is Ctrl+A or ⌘A outside a text field', () => {
    expect(isPageSelectAll(press('a', { ctrlKey: true }))).toBe(true)
    expect(isPageSelectAll(press('a', { metaKey: true }))).toBe(true)
    expect(isPageSelectAll(press('A', { ctrlKey: true }))).toBe(true)
  })

  it('leaves Select All in a text field alone', () => {
    expect(isPageSelectAll(press('a', { ctrlKey: true }, true))).toBe(false)
  })

  it('is not a plain A, or A with other keys', () => {
    expect(isPageSelectAll(press('a', {}))).toBe(false)
    expect(isPageSelectAll(press('a', { ctrlKey: true, shiftKey: true }))).toBe(false)
    expect(isPageSelectAll(press('a', { ctrlKey: true, altKey: true }))).toBe(false)
    expect(isPageSelectAll(press('b', { ctrlKey: true }))).toBe(false)
  })
})
