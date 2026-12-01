import { describe, expect, it } from 'vitest'
import { isHexColor, mixColors } from './palette'

describe('palette helpers', () => {
  it('recognizes #rrggbb hex colors only', () => {
    expect(isHexColor('#0f1115')).toBe(true)
    expect(isHexColor('#ABCDEF')).toBe(true)
    expect(isHexColor('#fff')).toBe(false)
    expect(isHexColor('rgba(255, 255, 255, 0.5)')).toBe(false)
  })

  it('mixes two #rrggbb colors linearly in sRGB', () => {
    expect(mixColors('#000000', '#ffffff', 0)).toBe('#000000')
    expect(mixColors('#000000', '#ffffff', 1)).toBe('#ffffff')
    expect(mixColors('#000000', '#804020', 0.5)).toBe('#402010')
  })
})
