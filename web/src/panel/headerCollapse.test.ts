import { describe, expect, it } from 'vitest'
import { collapseDistance, collapseProgress } from './headerCollapse'

describe('collapseDistance', () => {
  it('is the height freed between expanded and collapsed states', () => {
    expect(collapseDistance(180, 52)).toBe(128)
  })

  it('never goes negative when the header is already short', () => {
    expect(collapseDistance(48, 52)).toBe(0)
    expect(collapseDistance(52, 52)).toBe(0)
  })
})

describe('collapseProgress', () => {
  it('is 0 at the top or during rubber-band overscroll above the top', () => {
    expect(collapseProgress(0, 120)).toBe(0)
    expect(collapseProgress(-24, 120)).toBe(0)
  })

  it('tracks scroll offset linearly across the collapse distance', () => {
    expect(collapseProgress(30, 120)).toBe(0.25)
    expect(collapseProgress(60, 120)).toBe(0.5)
    expect(collapseProgress(90, 120)).toBe(0.75)
  })

  it('clamps at 1 once scrolled past the collapse distance', () => {
    expect(collapseProgress(120, 120)).toBe(1)
    expect(collapseProgress(500, 120)).toBe(1)
  })

  it('stays 0 when there is no collapse distance', () => {
    expect(collapseProgress(80, 0)).toBe(0)
    expect(collapseProgress(80, -10)).toBe(0)
  })
})
