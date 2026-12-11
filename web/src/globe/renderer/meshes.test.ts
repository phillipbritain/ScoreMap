import { describe, expect, it } from 'vitest'
import { decodeMeshes, encodeMeshes, layerFill, layerLine, type MeshPart } from './meshes'

const degrees = (...values: number[]) => Int32Array.from(values, (v) => Math.round(v * 1e5))

// A triangle on the equator, and a line from it north along the prime meridian, then another.
const parts: MeshPart[] = [
  { properties: { kind: 'land' }, fill: { lngLats: degrees(0, 0, 1, 0, 0, 1), triangles: Uint32Array.of(0, 1, 2) } },
  { properties: { kind: 'lake' }, fill: { lngLats: degrees(10, 10, 11, 10, 10, 11), triangles: Uint32Array.of(0, 1, 2) } },
  { properties: { kind: 'coast' }, lines: { counts: Uint32Array.of(3, 2), lngLats: degrees(0, 0, 0, 1, 0, 2, 5, 5, 5.5, 5.25) } },
]
const decoded = decodeMeshes(encodeMeshes(parts).buffer as ArrayBuffer)

describe('a mesh file', () => {
  it('gives back the fills it was made of, on the unit sphere', () => {
    const land = layerFill(decoded, (properties) => properties.kind === 'land')
    expect([...land.indices]).toEqual([0, 1, 2])
    // 0°, 0° is the unit sphere's z axis; 1°E is a little toward x; 1°N a little toward y.
    expect([...land.positions].map((v) => +v.toFixed(5))).toEqual([0, 0, 1, 0.01745, 0, 0.99985, 0, 0.01745, 0.99985])
  })

  it("draws a layer from every part its filter passes, each part's triangles still on its own corners", () => {
    const both = layerFill(decoded, (properties) => properties.kind === 'land' || properties.kind === 'lake')
    expect([...both.indices]).toEqual([0, 1, 2, 3, 4, 5])
    expect(both.positions.length).toBe(18)
  })

  it('makes no mesh for a layer whose filter passes no part', () => {
    expect(layerFill(decoded, () => false).indices.length).toBe(0)
    expect(layerLine(decoded, () => false).count).toBe(0)
  })

  it('gives each line its segments, measured along it from its start, and none joining one line to the next', () => {
    const coast = layerLine(decoded, (properties) => properties.kind === 'coast')
    expect(coast.count).toBe(3)
    const along = [0, 1, 2].map((i) => +coast.segments[7 * i + 6].toFixed(5))
    // One degree is 0.01745 radians; the second line starts again from 0.
    expect(along).toEqual([0, 0.01745, 0])
  })

  it('keeps places to about a meter', () => {
    const fine: MeshPart[] = [{ properties: {}, lines: { counts: Uint32Array.of(2), lngLats: degrees(-179.12345, -85.5, 189.98765, 66.00001) } }]
    const line = layerLine(decodeMeshes(encodeMeshes(fine).buffer as ArrayBuffer), () => true)
    const b = [...line.segments.subarray(3, 6)]
    const lat = (Math.asin(b[1]) * 180) / Math.PI
    const lng = (Math.atan2(b[0], b[2]) * 180) / Math.PI
    expect(lat).toBeCloseTo(66.00001, 4)
    expect(lng).toBeCloseTo(189.98765 - 360, 4)
  })
})
