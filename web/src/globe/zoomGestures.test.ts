import { Point } from './renderer/geometry'
import { describe, expect, it } from 'vitest'
import { TapZooms, type Finger } from './zoomGestures'

const finger = (id: number, x: number, y = 300): Finger => ({ id, point: new Point(x, y) })

/** A tap with these fingers, from `time` for `held` milliseconds; what it zooms. */
function tap(taps: TapZooms, time: number, fingers: Finger[], held = 100) {
  taps.start(time, fingers)
  return taps.end(time + held, 0)
}

describe('TapZooms', () => {
  it('zooms in around the second of two nearby taps with one finger', () => {
    const taps = new TapZooms()
    expect(tap(taps, 0, [finger(0, 400)])).toBeUndefined()

    expect(tap(taps, 300, [finger(0, 410)])).toEqual({ zoom: 1, point: new Point(410, 300) })
  })

  it('zooms out around the middle of a tap with two fingers', () => {
    expect(tap(new TapZooms(), 0, [finger(0, 300), finger(1, 500)])).toEqual({ zoom: -1, point: new Point(400, 300) })
  })

  it('takes a two-finger tap whose fingers land one after the other', () => {
    const taps = new TapZooms()
    taps.start(0, [finger(0, 300)])
    taps.start(50, [finger(0, 300), finger(1, 500)])
    expect(taps.end(150, 1)).toBeUndefined()

    expect(taps.end(160, 0)).toEqual({ zoom: -1, point: new Point(400, 300) })
  })

  it('starts a new double tap from a tap too far from the one before', () => {
    const taps = new TapZooms()
    tap(taps, 0, [finger(0, 400)])
    expect(tap(taps, 200, [finger(0, 420)])).toBeUndefined()

    expect(tap(taps, 400, [finger(0, 430)])).toEqual({ zoom: 1, point: new Point(430, 300) })
  })

  it('takes no double tap from taps too far apart in time', () => {
    const taps = new TapZooms()
    tap(taps, 0, [finger(0, 400)])

    expect(tap(taps, 700, [finger(0, 400)])).toBeUndefined()
  })

  it('takes no tap from a touch held too long or moved too far', () => {
    const held = new TapZooms()
    tap(held, 0, [finger(0, 400)])
    expect(tap(held, 200, [finger(0, 400)], 600)).toBeUndefined()

    const moved = new TapZooms()
    tap(moved, 0, [finger(0, 400)])
    moved.start(200, [finger(0, 400)])
    moved.move([finger(0, 440)])
    expect(moved.end(300, 0)).toBeUndefined()
  })

  it('takes no tap from three fingers, or a touch the browser took over', () => {
    expect(tap(new TapZooms(), 0, [finger(0, 300), finger(1, 400), finger(2, 500)])).toBeUndefined()

    const cancelled = new TapZooms()
    tap(cancelled, 0, [finger(0, 400)])
    cancelled.cancel()
    expect(tap(cancelled, 200, [finger(0, 400)])).toBeUndefined()
  })
})
