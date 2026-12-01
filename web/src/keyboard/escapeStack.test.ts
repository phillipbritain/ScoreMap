import { describe, expect, it, vi } from 'vitest'
import { createEscapeStack, type FocusableElement } from './escapeStack'

function fakeElement(name: string, { usable = true, inside }: { usable?: boolean; inside?: FakeElement } = {}): FakeElement {
  const element: FakeElement = {
    name,
    usable,
    focused: false,
    children: [],
    focus() {
      this.focused = true
    },
    contains(other) {
      if (other === this) return true
      return this.children.some((child) => child.contains(other))
    },
  }
  inside?.children.push(element)
  return element
}

interface FakeElement extends FocusableElement {
  name: string
  usable: boolean
  focused: boolean
  children: FakeElement[]
  contains(other: FocusableElement | null): boolean
}

function makeStack() {
  let active: FakeElement | null = null
  const blurred = vi.fn(() => {
    active = null
  })
  const stack = createEscapeStack<FakeElement>({
    isUsable: (element) => element.usable,
    focus: (element) => {
      element.focus()
      active = element
    },
    focusInside: (container) => {
      const target = container.children.find((child) => child.usable) ?? (container.usable ? container : null)
      if (!target) return false
      target.focus()
      active = target
      return true
    },
    activeElement: () => active,
    contains: (container, node) => container.contains(node),
    blurToPage: blurred,
  })
  return {
    stack,
    blurred,
    active: () => active,
    setActive: (element: FakeElement | null) => {
      active = element
    },
  }
}

describe('escapeStack', () => {
  it('does nothing when no layer is open', () => {
    const { stack, blurred } = makeStack()
    expect(stack.handleEscape()).toBe(false)
    expect(blurred).not.toHaveBeenCalled()
  })

  it('closes the most recently opened layer first and returns focus to its opener', () => {
    const { stack, active } = makeStack()
    const order: string[] = []
    const opener1 = fakeElement('panel-opener')
    const opener2 = fakeElement('popover-opener')

    stack.push({ id: 'panel', close: () => order.push('panel'), opener: () => opener1 })
    stack.push({ id: 'popover', close: () => order.push('popover'), opener: () => opener2 })

    expect(stack.handleEscape()).toBe(true)
    expect(order).toEqual(['popover'])
    expect(active()).toBe(opener2)

    expect(stack.handleEscape()).toBe(true)
    expect(order).toEqual(['popover', 'panel'])
    expect(active()).toBe(opener1)

    expect(stack.handleEscape()).toBe(false)
  })

  it('falls back to the next layer down when the opener is no longer usable', () => {
    const { stack, active } = makeStack()
    const panelContainer = fakeElement('panel-container')
    const panelClose = fakeElement('panel-close', { inside: panelContainer })
    const goneOpener = fakeElement('gone-opener', { usable: false })

    stack.push({ id: 'panel', close: vi.fn(), container: () => panelContainer })
    stack.push({ id: 'dialog', close: vi.fn(), opener: () => goneOpener })

    expect(stack.handleEscape()).toBe(true)
    expect(active()).toBe(panelClose)
  })

  it('falls back to the page when the opener is unusable and no layer remains below', () => {
    const { stack, active, setActive, blurred } = makeStack()
    const layerContainer = fakeElement('layer')
    const insideButton = fakeElement('inside', { inside: layerContainer })
    const goneOpener = fakeElement('gone', { usable: false })
    setActive(insideButton)

    stack.push({ id: 'only', close: vi.fn(), opener: () => goneOpener, container: () => layerContainer })

    expect(stack.handleEscape()).toBe(true)
    expect(blurred).toHaveBeenCalledOnce()
    expect(active()).toBeNull()
  })

  it('inserts a parent layer below its child when the child registered first in the same mount', () => {
    const { stack } = makeStack()
    const closed: string[] = []

    stack.push({ id: 'details', parentId: 'panel', close: () => closed.push('details') })
    stack.push({ id: 'panel', close: () => closed.push('panel') })

    stack.handleEscape()
    stack.handleEscape()
    expect(closed).toEqual(['details', 'panel'])
  })

  it('updates a layer in place without changing its position in the stack', () => {
    const { stack, active } = makeStack()
    const closed: string[] = []
    const openerA = fakeElement('a')
    const openerB = fakeElement('b')
    const updatedOpenerA = fakeElement('a-updated')

    stack.push({ id: 'first', close: () => closed.push('first-old'), opener: () => openerA })
    stack.push({ id: 'second', close: () => closed.push('second'), opener: () => openerB })
    stack.update({ id: 'first', close: () => closed.push('first-new'), opener: () => updatedOpenerA })

    stack.handleEscape()
    expect(closed).toEqual(['second'])
    expect(active()).toBe(openerB)

    stack.handleEscape()
    expect(closed).toEqual(['second', 'first-new'])
    expect(active()).toBe(updatedOpenerA)
  })

  it('removes a layer cleanly when closed by means other than Escape', () => {
    const { stack } = makeStack()
    const closed: string[] = []

    stack.push({ id: 'bottom', close: () => closed.push('bottom') })
    const removeTop = stack.push({ id: 'top', close: () => closed.push('top') })
    removeTop()

    stack.handleEscape()
    expect(closed).toEqual(['bottom'])
  })
})
