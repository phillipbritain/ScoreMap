import { expect, it } from 'vitest'
import { splitZoom, zoomApart } from './clusterZoom'

it('zooms in only until the widest gap holding the cluster together reaches 24 px', () => {
  // At zoom 4 a tight pair 1 px apart and a third venue 6 px from them (on the map at zoom 0, each 16x
  // smaller): the 6 px gap splits it, two doublings on.
  const at4 = (x: number) => ({ x: x / 16, y: 0 })
  expect(splitZoom([at4(0), at4(1), at4(7)], 4, 18)).toBeCloseTo(6)
})

it('treats venues at the same spot as one, rather than zooming all the way to split them', () => {
  expect(splitZoom([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 6 / 16, y: 0 }], 4, 18)).toBeCloseTo(6)
})

it('zooms in at least half a level, but no further than the map can', () => {
  expect(splitZoom([{ x: 0, y: 0 }, { x: 30 / 16, y: 0 }], 4, 18)).toBe(4.5)
  expect(splitZoom([{ x: 0, y: 0 }, { x: 0.001, y: 0 }], 17.5, 18)).toBe(18)
})

it('splits venues that are close but not at the same spot, though under a pixel apart at the zoom it has', () => {
  // A stadium and its neighbor about 300 m apart: 0.004 px on the 512 px world at zoom 0, so 1 px at zoom 8.
  const neighbors = [{ x: 100, y: 100 }, { x: 100.004, y: 100 }]
  expect(splitZoom(neighbors, 8, 22)).toBeCloseTo(Math.log2(24 / 0.004))
})

it('gives nothing for a cluster all at one spot, which never splits', () => {
  expect(splitZoom([{ x: 50, y: 50 }, { x: 50, y: 50 }], 4, 18)).toBeNull()
})

it('zooms one venue in until it is 48 px from the nearest other in its cluster', () => {
  // 12 px from the nearest: two doublings make 48.
  expect(zoomApart({ x: 0, y: 0 }, [{ x: 12, y: 0 }, { x: 0, y: 40 }], 4, 18)).toBeCloseTo(6)
})

it('stays put for a venue already far enough apart, or with the others all at its spot', () => {
  expect(zoomApart({ x: 0, y: 0 }, [{ x: 100, y: 0 }], 4, 18)).toBe(4)
  expect(zoomApart({ x: 50, y: 50 }, [{ x: 50, y: 50 }], 4, 18)).toBe(4)
})

it('zooms one venue apart no further than the map can', () => {
  expect(zoomApart({ x: 0, y: 0 }, [{ x: 1, y: 0 }], 17.5, 18)).toBe(18)
})
