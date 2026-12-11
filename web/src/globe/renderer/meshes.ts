// The globe's static map as GPU-ready arrays on the unit sphere, read from the mesh files built ahead
// of time beside Natural Earth's (scripts/globeMeshes.ts): fills already triangulated and cut so they
// follow the sphere's curve, lines already split into short segments, drawn as instanced quads (see
// painter.ts). Loading one is a fetch, a pass turning places into points on the sphere, and an upload.
//
// A file stands in for one GeoJSON file. It holds a part for each set of properties its features
// have (land, a lake, a disputed border...), so a layer draws every part its filter passes, and the
// style's filters stay the one place saying which layer draws what.
//
// The format: a little-endian Uint32 giving the header's length in bytes, the header (JSON, padded with
// spaces to a whole number of Uint32s), then the body, Uint32s. Places are longitude and latitude in
// whole hundred-thousandths of a degree (about a meter), each list as its longitudes then its latitudes,
// and places and lines' lengths as differences from the value before; a triangle's corner is how far
// it is below one more than the highest corner so far, mostly 0 as corners are numbered as first
// used. Every value is zigzag-coded, so small numbers compress well (the build Brotli-compresses the
// file, see vite.config.ts).


/** How many units of the file's places make a degree. */
const scale = 1e5

/** A part of a mesh file as the build writes it: places as longitude, latitude pairs in units of `scale`. */
export interface MeshPart {
  properties: Record<string, unknown>
  /** Its polygons, triangulated: their corners, and three corners' indices a triangle, counterclockwise seen from outside. */
  fill?: { lngLats: Int32Array; triangles: Uint32Array }
  /** Its lines (polygons' outlines too): how many places each has, and the places, one line after another. */
  lines?: { counts: Uint32Array; lngLats: Int32Array }
}

interface Header {
  parts: { properties: Record<string, unknown>; fill?: { places: number; corners: number }; lines?: { lines: number; places: number } }[]
}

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

/** A mesh file as read: each part's fill and lines, ready for the GPU. */
export interface Meshes {
  parts: { properties: Record<string, unknown>; fill?: FillMesh; line?: LineMesh }[]
}

const zigzag = (v: number) => ((v << 1) ^ (v >> 31)) >>> 0
const unzigzag = (v: number) => (v >>> 1) ^ -(v & 1)

/** Writes these values as differences from the one before. */
function putDeltas(out: number[], values: ArrayLike<number>, from = 0, step = 1): void {
  let previous = 0
  for (let i = from; i < values.length; i += step) {
    out.push(zigzag(values[i] - previous))
    previous = values[i]
  }
}

/** Writes triangles' corners each as how far below one more than the highest corner so far it is. */
function putCorners(out: number[], corners: ArrayLike<number>): void {
  let highest = -1
  for (let i = 0; i < corners.length; i++) {
    out.push(zigzag(highest + 1 - corners[i]))
    highest = Math.max(highest, corners[i])
  }
}

/** The mesh file of these parts (see the format above). */
export function encodeMeshes(parts: readonly MeshPart[]): Uint8Array {
  const header: Header = {
    parts: parts.map(({ properties, fill, lines }) => ({
      properties,
      ...(fill && { fill: { places: fill.lngLats.length / 2, corners: fill.triangles.length } }),
      ...(lines && { lines: { lines: lines.counts.length, places: lines.lngLats.length / 2 } }),
    })),
  }
  const body: number[] = []
  const putPlaces = (lngLats: Int32Array) => {
    putDeltas(body, lngLats, 0, 2)
    putDeltas(body, lngLats, 1, 2)
  }
  for (const { fill, lines } of parts) {
    if (fill) {
      putPlaces(fill.lngLats)
      putCorners(body, fill.triangles)
    }
    if (lines) {
      putDeltas(body, lines.counts)
      putPlaces(lines.lngLats)
    }
  }
  let json = JSON.stringify(header)
  json += ' '.repeat((4 - (new TextEncoder().encode(json).length % 4)) % 4)
  const text = new TextEncoder().encode(json)
  const file = new Uint8Array(4 + text.length + body.length * 4)
  const view = new DataView(file.buffer)
  view.setUint32(0, text.length, true)
  file.set(text, 4)
  body.forEach((value, i) => view.setUint32(4 + text.length + i * 4, value, true))
  return file
}

/** Reads a mesh file (see the format above). */
export function decodeMeshes(file: ArrayBuffer): Meshes {
  const view = new DataView(file)
  const length = view.getUint32(0, true)
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, length))) as Header
  // Each body value in turn, read as a running sum of differences.
  let at = 4 + length
  const words = (count: number): Uint32Array => {
    const out = new Uint32Array(count)
    let value = 0
    for (let i = 0; i < count; i++) {
      value += unzigzag(view.getUint32(at, true))
      out[i] = value
      at += 4
    }
    return out
  }
  const corners = (count: number): Uint32Array => {
    const out = new Uint32Array(count)
    let highest = -1
    for (let i = 0; i < count; i++) {
      out[i] = highest + 1 - unzigzag(view.getUint32(at, true))
      highest = Math.max(highest, out[i])
      at += 4
    }
    return out
  }
  const places = (count: number): Float32Array => {
    const lngs = new Int32Array(words(count).buffer)
    const lats = new Int32Array(words(count).buffer)
    const points = new Float32Array(count * 3)
    // projection's toVec without its array for each place: this runs for every place on the globe as it loads.
    const radians = Math.PI / 180 / scale
    for (let i = 0; i < count; i++) {
      const l = lngs[i] * radians
      const p = lats[i] * radians
      const c = Math.cos(p)
      points[i * 3] = c * Math.sin(l)
      points[i * 3 + 1] = Math.sin(p)
      points[i * 3 + 2] = c * Math.cos(l)
    }
    return points
  }
  return {
    parts: header.parts.map((part) => {
      const read: Meshes['parts'][number] = { properties: part.properties }
      if (part.fill) {
        const positions = places(part.fill.places)
        read.fill = { positions, indices: corners(part.fill.corners) }
      }
      if (part.lines) {
        const counts = words(part.lines.lines)
        read.line = lineSegments(counts, places(part.lines.places))
      }
      return read
    }),
  }
}

/** Each line's consecutive points as segments, with how far along its line each starts. */
function lineSegments(counts: Uint32Array, points: Float32Array): LineMesh {
  const segments = counts.reduce((sum, count) => sum + Math.max(0, count - 1), 0)
  const out = new Float32Array(segments * 7)
  let o = 0
  let p = 0
  for (const count of counts) {
    let along = 0
    for (let i = 1; i < count; i++, p++) {
      const a = p * 3
      const b = a + 3
      out.set(points.subarray(a, b + 3), o)
      out[o + 6] = along
      along += Math.acos(Math.max(-1, Math.min(1, points[a] * points[b] + points[a + 1] * points[b + 1] + points[a + 2] * points[b + 2])))
      o += 7
    }
    p++
  }
  return { segments: out, count: segments }
}

/** A fill layer's mesh: the fills of every part its filter passes, as one. */
export function layerFill(meshes: Meshes, passes: (properties: Record<string, unknown>) => boolean): FillMesh {
  const fills = meshes.parts.filter((part) => part.fill && passes(part.properties)).map((part) => part.fill!)
  if (fills.length === 1) return fills[0]
  const positions = new Float32Array(fills.reduce((sum, fill) => sum + fill.positions.length, 0))
  const indices = new Uint32Array(fills.reduce((sum, fill) => sum + fill.indices.length, 0))
  let p = 0
  let i = 0
  for (const fill of fills) {
    positions.set(fill.positions, p)
    for (const index of fill.indices) indices[i++] = index + p / 3
    p += fill.positions.length
  }
  return { positions, indices }
}

/** A line layer's mesh: the lines of every part its filter passes, as one. */
export function layerLine(meshes: Meshes, passes: (properties: Record<string, unknown>) => boolean): LineMesh {
  const lines = meshes.parts.filter((part) => part.line && passes(part.properties)).map((part) => part.line!)
  if (lines.length === 1) return lines[0]
  const segments = new Float32Array(lines.reduce((sum, line) => sum + line.segments.length, 0))
  let s = 0
  for (const line of lines) {
    segments.set(line.segments, s)
    s += line.segments.length
  }
  return { segments, count: segments.length / 7 }
}
