// PROTOTYPE (?globeProto=1): ScoreMap's own globe renderer, measured against MapLibre. Throwaway.
//
// The globe's static map made once into GPU-ready arrays on the unit sphere: fills triangulated
// (earcut, in longitude and latitude) and cut into small triangles so they follow the sphere's curve,
// lines into short segments drawn as instanced quads (see renderer.ts).

import earcut from 'earcut'
import type { Feature, Geometry, Position } from 'geojson'
import { toVec } from './projection'

/** The longest a fill's triangle edge or a line's segment may be, in degrees, so chords stay on the curve (under a pixel at zoom 6). */
const maxEdge = 1

export interface FillMesh {
  positions: Float32Array
  indices: Uint32Array
}

/** Per line segment: its ends on the unit sphere and how far along its line it starts, in radians. */
export interface LineMesh {
  /** 7 floats a segment: a.xyz, b.xyz, distance at a. */
  segments: Float32Array
  count: number
}

/** The polygons of these features, triangulated on the sphere, each triangle facing outward. */
export function fillMesh(features: readonly Feature[]): FillMesh {
  const positions: number[] = []
  const indices: number[] = []
  // Each place once, shared by every triangle that meets there.
  const placed = new Map<number, number>()
  const vertex = (x: number, y: number): number => {
    const key = Math.round(x * 1e5) * 1e8 + Math.round(y * 1e5) + 9e6
    let index = placed.get(key)
    if (index === undefined) {
      index = positions.length / 3
      const [vx, vy, vz] = toVec(x, y)
      positions.push(vx, vy, vz)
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
    const triangles = earcut(flat, holes, 2)
    for (let t = 0; t < triangles.length; t += 3) {
      const [a, b, c] = [triangles[t], triangles[t + 1], triangles[t + 2]]
      const [ax, ay, bx, by, cx, cy] = [flat[2 * a], flat[2 * a + 1], flat[2 * b], flat[2 * b + 1], flat[2 * c], flat[2 * c + 1]]
      // Counterclockwise in longitude and latitude (east, north) is counterclockwise seen from outside
      // the globe, so back-face culling drops the far side.
      const turn = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
      if (turn === 0) continue
      const [va, vb, vc] = [vertex(ax, ay), vertex(bx, by), vertex(cx, cy)]
      if (turn > 0) indices.push(va, vb, vc)
      else indices.push(va, vc, vb)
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
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) }
}

type LngLat = [number, number]

// Polygons are cut into pieces no bigger than this many degrees each way before they're triangulated,
// as MapLibre's tiles cut them, so no triangle is a long sliver whose edges leave the sphere's curve.
const cell = 2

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

/** The lines of these features (polygons' rings too, as their outlines), cut into short segments. */
export function lineMesh(features: readonly Feature[]): LineMesh {
  const out: number[] = []
  const addLine = (line: Position[]) => {
    let along = 0
    for (let i = 1; i < line.length; i++) {
      const [x0, y0] = line[i - 1]
      const [x1, y1] = line[i]
      const pieces = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / maxEdge))
      let from = toVec(x0, y0)
      for (let k = 1; k <= pieces; k++) {
        const t = k / pieces
        const to = toVec(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)
        out.push(...from, ...to, along)
        along += Math.acos(Math.max(-1, Math.min(1, from[0] * to[0] + from[1] * to[1] + from[2] * to[2])))
        from = to
      }
    }
  }
  const addGeometry = (g: Geometry) => {
    if (g.type === 'LineString') addLine(g.coordinates)
    else if (g.type === 'MultiLineString') g.coordinates.forEach(addLine)
    else if (g.type === 'Polygon') g.coordinates.forEach(addLine)
    else if (g.type === 'MultiPolygon') g.coordinates.forEach((polygon) => polygon.forEach(addLine))
    else if (g.type === 'GeometryCollection') g.geometries.forEach(addGeometry)
  }
  for (const feature of features) addGeometry(feature.geometry)
  return { segments: new Float32Array(out), count: out.length / 7 }
}
