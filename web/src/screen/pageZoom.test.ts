import { describe, expect, it } from 'vitest'
import { stopPageZoom } from './pageZoom'

const gesture = (target: EventTarget, name: string) => {
  const event = new Event(name, { cancelable: true })
  target.dispatchEvent(event)
  return event.defaultPrevented
}

describe('stopPageZoom', () => {
  it("stops Safari's pinch on the page, and no longer once undone", () => {
    const page = new EventTarget()
    const undo = stopPageZoom(page)
    expect(gesture(page, 'gesturestart')).toBe(true)
    expect(gesture(page, 'gesturechange')).toBe(true)
    expect(gesture(page, 'touchmove')).toBe(false)
    undo()
    expect(gesture(page, 'gesturestart')).toBe(false)
  })
})
