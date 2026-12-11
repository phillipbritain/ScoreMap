/**
 * Builds the meshes our globe renderer draws the land, lakes and lines from (ADR-0042), ahead of time,
 * so the page only fetches and uploads them: a mesh file beside each of the globe's map files in
 * `src/globe/naturalEarth/` (see src/globe/renderer/meshes.ts for what one holds). Fills are cut into
 * 2° cells and triangulated with earcut, and lines, polygons' outlines among them, split to 1°, as
 * MapLibre's tiles cut them, so no triangle or segment strays from the sphere's curve.
 * `npm run natural-earth` runs it after making the map; run it alone with `npm run globe-meshes` from `web/`.
 */
import { writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import earcut from 'earcut'
import type { Feature, Geometry, Position } from 'geojson'
import { encodeMeshes, type MeshPart } from '../src/globe/renderer/meshes.ts'

const folder = new URL('../src/globe/naturalEarth/', import.meta.url)

/** The map files meshes are built from, and the mesh file each is built into. */
export const meshFiles = ['land', 'borders', 'stateLines'].map((name) => ({
  json: new URL(`${name}.json`, folder),
  mesh: new URL(`${name}.mesh.bin`, folder),
}))

/** The longest a fill's triangle edge or a line's segment may be, in degrees, so chords stay on the curve (under a pixel at zoom 6). */
const maxEdge = 1

// Polygons are cut into pieces no bigger than this many degrees each way before they're triangulated,
// as MapLibre's tiles cut them, so no triangle is a long sliver whose edges leave the sphere's curve.
const cell = 2

/** Places in the mesh files' units: a hundred-thousandth of a degree (see meshes.ts). */
const unit = (degrees: number) => Math.round(degrees * 1e5)

type LngLat = [number, number]

/** The mesh file of these features. */
export function meshFile(features: readonly Feature[]): Uint8Array {
  return encodeMeshes(meshParts(features))
}

/** These features' fills and lines, a part for each set of properties they have. */
export function meshParts(features: readonly Feature[]): MeshPart[] {
  const groups = new Map<string, Feature[]>()
  for (const feature of features) {
    const key = JSON.stringify(feature.properties ?? {})
    const group = groups.get(key)
    if (group) group.push(feature)
    else groups.set(key, [feature])
  }
  return [...groups.values()].map((group) => {
    const part: MeshPart = { properties: group[0].properties ?? {}, lines: lines(group) }
    const fill = fillOf(group)
    if (fill.triangles.length > 0) part.fill = fill
    return part
  })
}

/** The polygons of these features, triangulated, each triangle counterclockwise seen from outside the globe. */
function fillOf(features: readonly Feature[]): NonNullable<MeshPart['fill']> {
  const lngLats: number[] = []
  const triangles: number[] = []
  // Each place once, shared by every triangle that meets there.
  const placed = new Map<number, number>()
  const vertex = (x: number, y: number): number => {
    const [ux, uy] = [unit(x), unit(y)]
    const key = ux * 1e8 + uy + 9e6
    let index = placed.get(key)
    if (index === undefined) {
      index = lngLats.length / 2
      lngLats.push(ux, uy)
      placed.set(key, index)
    }
    return index
  }
  const triangulate = (rings: LngLat[][]) => {
    const flat: number[] = []
    const holes: number[] = []
    for (const [i, ring] of rings.entries()) {
      if (i > 0) holes.push(flat.length / 2)
      for (let k = 0; k < ring.length; k++) {
        const [x0, y0] = ring[k]
        const [x1, y1] = ring[(k + 1) % ring.length]
        const pieces = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / maxEdge))
        for (let j = 0; j < pieces; j++) flat.push(x0 + ((x1 - x0) * j) / pieces, y0 + ((y1 - y0) * j) / pieces)
      }
    }
    const found = earcut(flat, holes, 2)
    for (let t = 0; t < found.length; t += 3) {
      const [a, b, c] = [found[t], found[t + 1], found[t + 2]]
      const [ax, ay, bx, by, cx, cy] = [flat[2 * a], flat[2 * a + 1], flat[2 * b], flat[2 * b + 1], flat[2 * c], flat[2 * c + 1]]
      // Counterclockwise in longitude and latitude (east, north) is counterclockwise seen from outside
      // the globe, so back-face culling drops the far side.
      const turn = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
      if (turn === 0) continue
      const [va, vb, vc] = [vertex(ax, ay), vertex(bx, by), vertex(cx, cy)]
      if (turn > 0) triangles.push(va, vb, vc)
      else triangles.push(va, vc, vb)
    }
  }
  const add = (polygon: Position[][]) => {
    const rings = polygon.map((ring) => ring.slice(0, -1).map(([x, y]) => [x, y] as LngLat))
    cut(rings, triangulate)
  }
  for (const feature of features) {
    const g = feature.geometry
    if (g.type === 'Polygon') add(g.coordinates)
    else if (g.type === 'MultiPolygon') for (const polygon of g.coordinates) add(polygon)
  }
  return { lngLats: Int32Array.from(lngLats), triangles: Uint32Array.from(triangles) }
}

/** Cuts a polygon's rings in halves, again and again, until each piece is no bigger than a cell. */
function cut(rings: LngLat[][], emit: (rings: LngLat[][]) => void): void {
  const outer = rings[0]
  if (!outer || outer.length < 3) return
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of outer) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  if (maxX - minX <= cell && maxY - minY <= cell) {
    emit(rings)
    return
  }
  const axis = maxX - minX >= maxY - minY ? 0 : 1
  const [low, high] = axis === 0 ? [minX, maxX] : [minY, maxY]
  // On a whole number of cells, so neighboring pieces meet on the same lines.
  const at = Math.round((low + high) / 2 / cell) * cell
  const middle = at > low && at < high ? at : (low + high) / 2
  for (const below of [true, false]) {
    const side = rings.map((ring) => clip(ring, axis, middle, below))
    if (side[0].length >= 3) cut([side[0], ...side.slice(1).filter((ring) => ring.length >= 3)], emit)
  }
}

/** The part of a ring on one side of a line of longitude (axis 0) or latitude (axis 1): Sutherland–Hodgman. */
function clip(ring: LngLat[], axis: 0 | 1, at: number, below: boolean): LngLat[] {
  const out: LngLat[] = []
  const inside = (p: LngLat) => (below ? p[axis] <= at : p[axis] >= at)
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]
    const q = ring[(i + 1) % ring.length]
    const pIn = inside(p)
    const qIn = inside(q)
    if (pIn) out.push(p)
    if (pIn !== qIn) {
      const t = (at - p[axis]) / (q[axis] - p[axis])
      out.push(axis === 0 ? [at, p[1] + (q[1] - p[1]) * t] : [p[0] + (q[0] - p[0]) * t, at])
    }
  }
  return out
}

/** The lines of these features (polygons' rings too, as their outlines), each split into pieces of a degree or less. */
function lines(features: readonly Feature[]): NonNullable<MeshPart['lines']> {
  const counts: number[] = []
  const lngLats: number[] = []
  const addLine = (line: Position[]) => {
    if (line.length < 2) return
    const start = lngLats.length
    lngLats.push(unit(line[0][0]), unit(line[0][1]))
    for (let i = 1; i < line.length; i++) {
      const [x0, y0] = line[i - 1]
      const [x1, y1] = line[i]
      const pieces = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / maxEdge))
      for (let k = 1; k <= pieces; k++) lngLats.push(unit(x0 + ((x1 - x0) * k) / pieces), unit(y0 + ((y1 - y0) * k) / pieces))
    }
    counts.push((lngLats.length - start) / 2)
  }
  const addGeometry = (g: Geometry) => {
    if (g.type === 'LineString') addLine(g.coordinates)
    else if (g.type === 'MultiLineString') g.coordinates.forEach(addLine)
    else if (g.type === 'Polygon') g.coordinates.forEach(addLine)
    else if (g.type === 'MultiPolygon') g.coordinates.forEach((polygon) => polygon.forEach(addLine))
    else if (g.type === 'GeometryCollection') g.geometries.forEach(addGeometry)
  }
  for (const feature of features) addGeometry(feature.geometry)
  return { counts: Uint32Array.from(counts), lngLats: Int32Array.from(lngLats) }
}

if (import.meta.main) {
  for (const { json, mesh } of meshFiles) {
    const map = JSON.parse(readFileSync(json, 'utf8')) as { features: Feature[] }
    const file = meshFile(map.features)
    await writeFile(mesh, file)
    console.log(`Wrote ${mesh.pathname.split('/').pop()}: ${Math.round(file.length / 1024)} KB.`)
  }
}
