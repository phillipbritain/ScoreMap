/**
 * Makes the globe's map from Natural Earth (public domain), in place of map tiles (ADR-0041): the land
 * and lakes, whose outlines are the coastlines, the country borders, the US and Canadian state lines
 * (ADR-0026), and the countries' and states' names, each a file in `src/globe/naturalEarth/` (see
 * globeStyle). The shapes are Natural Earth's 1:50m ones (the state lines its 1:10m), simplified to
 * what the globe shows at its closest zoom; the names are where Natural Earth places them, each with
 * the zoom it starts showing at.
 * Run it with `npm run natural-earth` from `web/` to fetch them again and rewrite the files, which
 * also builds our renderer's meshes from them (scripts/globeMeshes.ts).
 */
import { mkdir, writeFile } from 'node:fs/promises'

const naturalEarth = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson'
const folder = new URL('../src/globe/naturalEarth/', import.meta.url)

/**
 * How far a simplified line may stray from Natural Earth's, in degrees (about 1 km), and how finely
 * positions are kept: about a pixel at the globe's closest zoom, 6, where one is about 0.01°.
 */
const tolerance = 0.01
const decimals = 2

/**
 * The globe's closest zoom (zoomSettings.json), past which no name is kept. Natural Earth gives each
 * name the zoom it starts showing at on 256-pixel tiles, one more than MapLibre's on its 512-pixel ones.
 */
const closestZoom = 6
const tileZoom = (naturalEarthZoom: number) => Math.max(0, naturalEarthZoom - 1)

type Position = [number, number]
type Geometry =
  | { type: 'LineString'; coordinates: Position[] }
  | { type: 'MultiLineString'; coordinates: Position[][] }
  | { type: 'Polygon'; coordinates: Position[][] }
  | { type: 'MultiPolygon'; coordinates: Position[][][] }
interface Feature<P> {
  properties: P
  geometry: Geometry | null
}

async function features<P>(name: string): Promise<Feature<P>[]> {
  const response = await fetch(`${naturalEarth}/${name}.geojson`)
  if (!response.ok) throw new Error(`Fetching Natural Earth's ${name} failed: ${response.status}`)
  return ((await response.json()) as { features: Feature<P>[] }).features
}

/** Douglas–Peucker: the fewest of a line's points that keep it within `tolerance` of where it was. */
function simplified(line: Position[]): Position[] {
  if (line.length <= 2) return line
  const [ax, ay] = line[0]
  const [bx, by] = line[line.length - 1]
  const length = Math.hypot(bx - ax, by - ay)
  let furthest = 0
  let at = 0
  for (let i = 1; i < line.length - 1; i++) {
    const [px, py] = line[i]
    const distance =
      length === 0 ? Math.hypot(px - ax, py - ay) : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length
    if (distance > furthest) {
      furthest = distance
      at = i
    }
  }
  if (furthest <= tolerance) return [line[0], line[line.length - 1]]
  return [...simplified(line.slice(0, at + 1)).slice(0, -1), ...simplified(line.slice(at))]
}

const rounded = ([x, y]: Position): Position => [Number(x.toFixed(decimals)), Number(y.toFixed(decimals))]

/** A line simplified and rounded, without the points rounding made the same as the one before. */
function line(points: Position[]): Position[] {
  return simplified(points)
    .map(rounded)
    .filter(([x, y], i, all) => i === 0 || x !== all[i - 1][0] || y !== all[i - 1][1])
}

/**
 * A ring (a polygon's outline or hole) simplified, split in two at its furthest point so that
 * simplifying it can't shrink it to a line; none if it's left with no area.
 */
function ring(points: Position[]): Position[] | null {
  const [sx, sy] = points[0]
  let at = 0
  let furthest = 0
  points.forEach(([x, y], i) => {
    const distance = Math.hypot(x - sx, y - sy)
    if (distance > furthest) {
      furthest = distance
      at = i
    }
  })
  const kept = [...line(points.slice(0, at + 1)), ...line(points.slice(at)).slice(1)]
  return kept.length >= 4 ? kept : null
}

/** A shape's polygons, each an outline and its holes, simplified: none that simplify away. */
function polygons(geometry: Geometry): Position[][][] {
  const shapes = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []
  return shapes.flatMap((rings) => {
    const [outline, ...holes] = rings.map(ring)
    return outline ? [[outline, ...holes.filter((hole): hole is Position[] => hole !== null)]] : []
  })
}

/** A shape's lines, simplified. */
function lines(geometry: Geometry): Position[][] {
  const all = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : []
  return all.map(line).filter((kept) => kept.length >= 2)
}

const feature = (properties: object, geometry: object) => ({ type: 'Feature', properties, geometry })

async function write(name: string, features: object[]) {
  const json = JSON.stringify({ type: 'FeatureCollection', features })
  await writeFile(new URL(`${name}.json`, folder), json + '\n')
  console.log(`Wrote ${name}.json: ${features.length} features, ${Math.round(json.length / 1024)} KB.`)
}

/** How near the antimeridian a point is on it, in degrees (about 100 m): Natural Earth's cuts are off by as much. */
const slack = 0.001
const onMeridian = (x: number) => Math.abs(Math.abs(x) - 180) < slack
const atSouthPole = (y: number) => y <= -89.99

/**
 * The land's outlines, its shapes cut at the antimeridian (Russia's far east, Wrangel Island, Fiji's
 * islands) joined up again, so a line drawn round each outline is only coast. Natural Earth cuts each
 * at 180°: the pieces east of it are moved 360° east, past 180°, which the globe draws where they belong,
 * and each piece's outline, less its run along the meridian, is a chain from the meridian back to it.
 * From a chain's end, the outline goes on along the meridian, as far as the piece's run did, to the
 * nearest chain starting that way: one starting where it ends where land lies on both sides, or
 * further along where the meridian is coast with land on one side only. Antarctica, cut at the South Pole too, is left as
 * it is (see coastOf).
 */
function joinedAtMeridian(outlines: Position[][]): Position[][] {
  const kept: Position[][] = []
  /** Each chain, the way its run along the meridian goes from its end, and how far: to its piece's next chain. */
  const chains: { points: Position[]; heading: number; reach: number }[] = []
  for (const outline of outlines) {
    const ring = outline.slice(0, -1)
    const east = Math.max(...ring.map(([x]) => x)) <= 0
    const points = east ? ring.map(([x, y]): Position => [x + 360, y]) : ring
    const along = points.map((point, i) => onMeridian(point[0]) && onMeridian(points[(i + 1) % points.length][0]))
    if (!along.includes(true)) {
      kept.push(outline)
      continue
    }
    // From just after a run along the meridian, round to it again: each chain, and which way its run goes.
    const start = (along.indexOf(true) + 1) % points.length
    const pieceChains: { points: Position[]; heading: number; reach: number }[] = []
    let chain: Position[] = [points[start]]
    for (let step = 0; step < points.length; step++) {
      const i = (start + step) % points.length
      const next = points[(i + 1) % points.length]
      if (!along[i]) chain.push(next)
      else {
        if (chain.length > 1) pieceChains.push({ points: chain, heading: Math.sign(next[1] - points[i][1]), reach: 0 })
        chain = [next]
      }
    }
    pieceChains.forEach((piece, k) => {
      piece.reach = Math.abs(pieceChains[(k + 1) % pieceChains.length].points[0][1] - piece.points[piece.points.length - 1][1])
    })
    chains.push(...pieceChains)
  }
  const unused = new Set(chains)
  while (unused.size > 0) {
    const [first] = unused
    unused.delete(first)
    const joined = [...first.points]
    let { heading, reach } = first
    for (;;) {
      const [, end] = joined[joined.length - 1]
      const ahead = (chain: { points: Position[] }) => (chain.points[0][1] - end) * heading
      const candidates = [...unused, first].filter((chain) => ahead(chain) >= -slack && ahead(chain) <= reach + slack)
      const next = candidates.sort((a, b) => ahead(a) - ahead(b))[0]
      if (!next || next === first) break
      unused.delete(next)
      joined.push(...next.points)
      ;({ heading, reach } = next)
    }
    joined.push(joined[0])
    kept.push(joined)
  }
  return kept
}

/**
 * Antarctica's coast: its outline less its runs along the antimeridian and the South Pole, where
 * Natural Earth cuts it, as lines.
 */
function coastOf(outline: Position[]): Position[][] {
  const coasts: Position[][] = [[]]
  outline.forEach((point, i) => {
    const previous = outline[i - 1]
    const cut = previous && ((onMeridian(previous[0]) && onMeridian(point[0])) || (atSouthPole(previous[1]) && atSouthPole(point[1])))
    if (cut) coasts.push([point])
    else coasts[coasts.length - 1].push(point)
  })
  return coasts.filter((coast) => coast.length >= 2)
}

/** Whether a point is on land: inside one of these outlines (none has holes worth keeping). */
function onLand(outlines: { ring: Position[]; box: [number, number, number, number] }[], [x, y]: Position): boolean {
  return outlines.some(({ ring, box: [west, south, east, north] }) => {
    if (x < west || x > east || y < south || y > north) return false
    let inside = false
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }
    return inside
  })
}

await mkdir(folder, { recursive: true })

// The land, and its outlines but Antarctica's, joined up at the antimeridian; the lakes, which the
// globe colors as the sea; and Antarctica's coast. The sea is the globe's background.
const landOutlines = (await features<object>('ne_50m_land')).flatMap(({ geometry }) =>
  geometry?.type === 'Polygon' ? [geometry.coordinates[0]] : geometry?.type === 'MultiPolygon' ? geometry.coordinates.map((p) => p[0]) : [],
)
// Antarctica's coast is kept north of 85°S (its Ross Ice Shelf's inner edge dips past it, by up to
// 50 km): kept from MapLibre's globe, which drew no further south than that and stretched the last
// of it out to the pole, so sea there would have shown as a wedge across the land (ADR-0042).
const antarctica = landOutlines
  .filter((outline) => outline.some(([, y]) => atSouthPole(y)))
  .map((outline) => outline.map(([x, y]): Position => [x, atSouthPole(y) ? y : Math.max(y, -85)]))
const land = joinedAtMeridian(landOutlines.filter((outline) => !outline.some(([, y]) => atSouthPole(y))))
const shapes = (outlines: Position[][]) =>
  outlines.flatMap((outline) => polygons({ type: 'Polygon', coordinates: [outline] }))
const lakes = (await features<object>('ne_50m_lakes')).flatMap(({ geometry }) => (geometry ? polygons(geometry) : []))
await write('land', [
  ...shapes(land).map((polygon) => feature({ kind: 'land' }, { type: 'Polygon', coordinates: polygon })),
  ...shapes(antarctica).map((polygon) => feature({ kind: 'land', cut: true }, { type: 'Polygon', coordinates: polygon })),
  feature({ kind: 'coast' }, { type: 'MultiLineString', coordinates: antarctica.flatMap(coastOf).map(line).filter((kept) => kept.length >= 2) }),
  ...lakes.map((polygon) => feature({ kind: 'lake' }, { type: 'Polygon', coordinates: polygon })),
])

// The United States' and Canada's state and province lines (ADR-0026), those Natural Earth shows by
// zoom 5, of every kind it sorts them into (the US's "meta bounds", say, are state lines that also
// part census regions), cut where they leave the land the globe draws: they'd run out across bays.
interface StateLine {
  MIN_ZOOM: number
  ADM0_NAME: string
}
const drawnLand = shapes(land).map(([ring]) => ({
  ring,
  box: [
    Math.min(...ring.map(([x]) => x)),
    Math.min(...ring.map(([, y]) => y)),
    Math.max(...ring.map(([x]) => x)),
    Math.max(...ring.map(([, y]) => y)),
  ] as [number, number, number, number],
}))
const stateLines = (await features<StateLine>('ne_10m_admin_1_states_provinces_lines'))
  .filter(({ properties }) => ['United States of America', 'Canada'].includes(properties.ADM0_NAME) && properties.MIN_ZOOM <= 5)
  .flatMap(({ geometry }) => (geometry?.type === 'LineString' ? [geometry.coordinates] : geometry?.type === 'MultiLineString' ? geometry.coordinates : []))
  .flatMap((points) => {
    const runs: Position[][] = [[]]
    for (const point of points) {
      if (onLand(drawnLand, point)) runs[runs.length - 1].push(point)
      else if (runs[runs.length - 1].length > 0) runs.push([])
    }
    return runs
  })
  .map(line)
  .filter((kept) => kept.length >= 2)
await write('stateLines', [feature({}, { type: 'MultiLineString', coordinates: stateLines })])

// Country borders on land, and the disputed ones, marked so (see globeStyle).
const borders = (await features<object>('ne_50m_admin_0_boundary_lines_land')).flatMap(({ geometry }) => (geometry ? lines(geometry) : []))
const disputed = (await features<object>('ne_50m_admin_0_boundary_lines_disputed_areas')).flatMap(({ geometry }) =>
  geometry ? lines(geometry) : [],
)
await write('borders', [
  feature({ disputed: false }, { type: 'MultiLineString', coordinates: borders }),
  feature({ disputed: true }, { type: 'MultiLineString', coordinates: disputed }),
])

/** A place's name, where it's written, the zoom it starts showing at, and its rank: the lower, the more it matters. */
const name = (name: string, longitude: number, latitude: number, minZoom: number, rank: number) =>
  feature({ name, minZoom, rank }, { type: 'Point', coordinates: rounded([longitude, latitude]) })

interface Country {
  NAME_EN: string
  LABEL_X: number
  LABEL_Y: number
  MIN_LABEL: number
  LABELRANK: number
}
const countries = (await features<Country>('ne_50m_admin_0_countries'))
  .map(({ properties: p }) => name(p.NAME_EN, p.LABEL_X, p.LABEL_Y, tileZoom(p.MIN_LABEL), p.LABELRANK))
  .filter(({ properties }) => properties.minZoom <= closestZoom)
await write('countries', countries)

interface State {
  name: string
  name_en: string | null
  longitude: number
  latitude: number
  min_label: number
  labelrank: number
}
const states = (await features<State>('ne_10m_admin_1_states_provinces'))
  .map(({ properties: p }) => name(p.name_en || p.name, p.longitude, p.latitude, tileZoom(p.min_label), p.labelrank))
  .filter(({ properties }) => properties.minZoom <= closestZoom && properties.name)
await write('states', states)
