import { readFileSync } from 'node:fs'
import type { Feature } from 'geojson'
import { describe, expect, it } from 'vitest'
import { meshFile, meshFiles, meshParts } from './globeMeshes.ts'

const polygon = (properties: object, ...rings: [number, number][][]): Feature => ({
  type: 'Feature',
  properties,
  geometry: { type: 'Polygon', coordinates: rings.map((ring) => [...ring, ring[0]]) },
})
const line = (properties: object, ...points: [number, number][]): Feature => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: points } })

/** A fill's triangles as their corners in degrees. */
function triangles(fill: NonNullable<ReturnType<typeof meshParts>[number]['fill']>): [number, number][][] {
  const corner = (i: number): [number, number] => [fill.lngLats[2 * i] / 1e5, fill.lngLats[2 * i + 1] / 1e5]
  const out: [number, number][][] = []
  for (let t = 0; t < fill.triangles.length; t += 3) out.push([corner(fill.triangles[t]), corner(fill.triangles[t + 1]), corner(fill.triangles[t + 2])])
  return out
}
/** Twice a triangle's signed area in square degrees: positive when it turns counterclockwise (east, then north). */
const turn = ([[ax, ay], [bx, by], [cx, cy]]: [number, number][]) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)

describe("the globe's meshes", () => {
  it('fill a polygon, less its holes, with triangles facing out of the globe', () => {
    const square: [number, number][] = [[0, 0], [5, 0], [5, 5], [0, 5]]
    const hole: [number, number][] = [[1, 1], [1, 2], [2, 2], [2, 1]]
    const [part] = meshParts([polygon({ kind: 'land' }, square, hole)])
    const all = triangles(part.fill!)
    expect(all.every((t) => turn(t) > 0)).toBe(true)
    expect(all.reduce((sum, t) => sum + turn(t) / 2, 0)).toBeCloseTo(25 - 1, 6)
  })

  it('cut a fill into pieces no more than 2° each way, so its triangles follow the curve of the globe', () => {
    const [part] = meshParts([polygon({}, [[0, 0], [9, 0], [9, 7], [0, 7]])])
    for (const t of triangles(part.fill!)) {
      const xs = t.map(([x]) => x)
      const ys = t.map(([, y]) => y)
      expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(2)
      expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(2)
    }
  })

  it('split lines, and polygons as their outlines, into segments of a degree or less', () => {
    const [part] = meshParts([line({}, [0, 0], [3, 0], [3, 0.5])])
    expect([...part.lines!.counts]).toEqual([5])
    expect([...part.lines!.lngLats].map((v) => v / 1e5)).toEqual([0, 0, 1, 0, 2, 0, 3, 0, 3, 0.5])
    const [outlined] = meshParts([polygon({}, [[0, 0], [1, 0], [1, 1]])])
    expect([...outlined.lines!.counts]).toEqual([5])
  })

  it('put features with the same properties in one part, so a layer filters parts, not features', () => {
    const parts = meshParts([line({ disputed: false }, [0, 0], [1, 1]), line({ disputed: true }, [0, 0], [1, 1]), line({ disputed: false }, [2, 2], [3, 3])])
    expect(parts.map((part) => [part.properties, part.lines!.counts.length])).toEqual([
      [{ disputed: false }, 2],
      [{ disputed: true }, 1],
    ])
    expect(parts[0].fill).toBeUndefined()
  })

  it("are made from the globe's map as it is (run `npm run natural-earth`, or `npm run globe-meshes`, after changing it)", () => {
    for (const { json, mesh } of meshFiles) {
      const map = JSON.parse(readFileSync(json, 'utf8')) as { features: Feature[] }
      expect(Buffer.from(meshFile(map.features)).equals(readFileSync(mesh)), `${mesh.pathname} is out of date`).toBe(true)
    }
  })
})
