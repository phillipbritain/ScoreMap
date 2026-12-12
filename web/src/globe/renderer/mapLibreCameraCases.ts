// The moves ScoreMap makes, each from a camera it could be at, as MapLibre's globe camera made them:
// recorded into mapLibreCamera.json before the switch to our renderer, and replayed on our camera
// (cameraMotion.test.ts). A desktop view and a phone's; the zoom limits are near what zoomLevels gives
// each. The recording script went with maplibre-gl (#625): to record a new case, restore
// web/scripts/recordMapLibreCamera.test.ts from ccde2745 with maplibre-gl 6.21.0 installed, as it says.

import type { Camera, Viewport } from './cameraMotion'


const desktop: Viewport = { width: 800, height: 600, minZoom: 1.6, maxZoom: 6 }
const phone: Viewport = { width: 390, height: 844, minZoom: 0.9, maxZoom: 6 }

interface Frame {
  /** How far through the move, by time: 0 to 1. */
  t: number
  lng: number
  lat: number
  zoom: number
}

/** What mapLibreCamera.json holds, case by case in the order below. */
export interface Recording {
  eases: { name: string; frames: Frame[]; zooming: boolean }[]
  flights: { name: string; duration: number; frames: Frame[] }[]
  coasts: { name: string; result: { center: [number, number]; duration: number } | null }[]
  keys: { name: string; duration: number; frames: Frame[] }[]
  bounds: { name: string; result: Camera | null }[]
  projections: { name: string; projected: number[][]; unprojected: number[][] }[]
}

/** When each move is read, as fractions of its duration. */
const times = Array.from({ length: 20 }, (_, i) => (i + 1) / 20)

export const cases = {
  times,
  // Orbit (center and zoom), the rail's zoom (zoom alone), a double-click's zoom (around a place),
  // panBy and the keyboard's arrows on a marker (offset), and a coast after a drag (center alone).
  eases: [
    { name: 'orbit to the next stop', viewport: desktop, start: { lng: -75, lat: 40, zoom: 1.9 }, target: { center: [10, 48] as [number, number], zoom: 2 } },
    { name: 'orbit across the Pacific', viewport: desktop, start: { lng: 150, lat: -30, zoom: 1.7 }, target: { center: [-120, 35] as [number, number], zoom: 1.9 } },
    { name: 'zoom in a step', viewport: desktop, start: { lng: 2, lat: 48, zoom: 3 }, target: { zoom: 4 } },
    { name: 'zoom out a step', viewport: phone, start: { lng: -80, lat: 25, zoom: 4 }, target: { zoom: 3 } },
    { name: 'zoom in around a place', viewport: desktop, start: { lng: 0, lat: 45, zoom: 3 }, target: { zoom: 4, around: [8, 50] as [number, number] } },
    { name: 'zoom out around a place', viewport: phone, start: { lng: 10, lat: -20, zoom: 4 }, target: { zoom: 3, around: [12, -18] as [number, number] } },
    { name: 'pan right 100 pixels', viewport: desktop, start: { lng: 20, lat: 30, zoom: 4 }, target: { center: [20, 30] as [number, number], offset: [-100, 0] as [number, number] } },
    { name: 'pan up 100 pixels', viewport: phone, start: { lng: -3, lat: 55, zoom: 3 }, target: { center: [-3, 55] as [number, number], offset: [0, 100] as [number, number] } },
    { name: 'coast east', viewport: desktop, start: { lng: 0, lat: 10, zoom: 2.5 }, target: { center: [-14, 12] as [number, number] } },
    { name: 'coast toward the pole', viewport: desktop, start: { lng: 30, lat: 70, zoom: 4 }, target: { center: [31, 75] as [number, number] } },
  ],
  // Home from far away (MapLibre's duration), a venue flight, one with a panel's offset, and one that
  // only zooms.
  flights: [
    { name: 'home across the world', viewport: desktop, start: { lng: 139, lat: 35, zoom: 3 }, target: { center: [-98, 39] as [number, number], zoom: 1.7 } },
    { name: 'home nearby', viewport: phone, start: { lng: -0.1, lat: 51.5, zoom: 5 }, target: { center: [2, 47] as [number, number], zoom: 1.4 } },
    { name: 'venue flight', viewport: desktop, start: { lng: -40, lat: 30, zoom: 1.8 }, target: { center: [-73.97, 40.75] as [number, number], zoom: 6, duration: 700 } },
    { name: 'flight beside a panel', viewport: desktop, start: { lng: 100, lat: 10, zoom: 2 }, target: { center: [151.2, -33.9] as [number, number], zoom: 4, offset: [-150, 0] as [number, number] } },
    { name: 'flight that only zooms', viewport: desktop, start: { lng: 5, lat: 5, zoom: 2 }, target: { center: [5, 5] as [number, number], zoom: 5 } },
  ],
  // A drag's last moments: each sample is a frame's movement in pixels at a time in milliseconds,
  // and `now` is when it let go.
  coasts: [
    { name: 'a fling at the equator', viewport: desktop, start: { lng: 0, lat: 0, zoom: 2 }, now: 116, samples: [0, 16, 33, 50, 66, 83, 100, 116].map((time) => ({ time, dx: 24, dy: -6 })) },
    { name: 'a fling far north, zoomed in', viewport: desktop, start: { lng: 20, lat: 60, zoom: 5 }, now: 66, samples: [0, 16, 33, 50, 66].map((time) => ({ time, dx: -40, dy: 15 })) },
    { name: 'faster than the top speed', viewport: phone, start: { lng: -60, lat: -20, zoom: 3 }, now: 50, samples: [0, 16, 33, 50].map((time) => ({ time, dx: 120, dy: 0 })) },
    { name: 'a slow drag', viewport: desktop, start: { lng: 10, lat: 40, zoom: 3 }, now: 300, samples: [0, 50, 100, 150, 200, 250, 300].map((time) => ({ time, dx: 2, dy: 1 })) },
    { name: 'held still before letting go', viewport: desktop, start: { lng: 10, lat: 40, zoom: 3 }, now: 200, samples: [0, 16, 33, 50, 100].map((time) => ({ time, dx: 20, dy: 0 })) },
    { name: 'held still too long', viewport: desktop, start: { lng: 10, lat: 40, zoom: 3 }, now: 300, samples: [0, 16, 33, 50, 100].map((time) => ({ time, dx: 20, dy: 0 })) },
  ],
  keys: [
    { name: 'ArrowRight', viewport: desktop, start: { lng: 20, lat: 30, zoom: 3 }, key: 'ArrowRight', shiftKey: false },
    { name: 'ArrowUp near the top', viewport: desktop, start: { lng: 20, lat: 80, zoom: 3 }, key: 'ArrowUp', shiftKey: false },
    { name: 'ArrowDown on a phone', viewport: phone, start: { lng: -100, lat: 40, zoom: 4 }, key: 'ArrowDown', shiftKey: false },
    { name: '+', viewport: desktop, start: { lng: 20, lat: 30, zoom: 3 }, key: '+', shiftKey: false },
    { name: 'Shift -', viewport: desktop, start: { lng: 20, lat: 30, zoom: 5 }, key: '-', shiftKey: true },
  ],
  // Fitting the venues of events that share a pin (globeMap's venue flight), with its 15% padding.
  bounds: [
    { name: 'two London venues', viewport: desktop, start: { lng: 0, lat: 40, zoom: 2 }, bounds: [[-0.29, 51.48], [-0.07, 51.56]] as [[number, number], [number, number]], padding: { top: 90, bottom: 90, left: 120, right: 120 }, maxZoom: 6 },
    { name: 'across the antimeridian', viewport: desktop, start: { lng: 170, lat: -20, zoom: 2 }, bounds: [[175, -45], [-175, -15]] as [[number, number], [number, number]], padding: { top: 90, bottom: 90, left: 120, right: 120 }, maxZoom: 6 },
    { name: 'a wide box on a phone', viewport: phone, start: { lng: -90, lat: 35, zoom: 2 }, bounds: [[-122, 30], [-71, 47]] as [[number, number], [number, number]], padding: { top: 127, bottom: 127, left: 59, right: 59 }, maxZoom: 6 },
    { name: 'held by maxZoom', viewport: desktop, start: { lng: 0, lat: 0, zoom: 2 }, bounds: [[2.29, 48.85], [2.3, 48.86]] as [[number, number], [number, number]], padding: { top: 90, bottom: 90, left: 120, right: 120 }, maxZoom: 5.2 },
    { name: 'no padding', viewport: desktop, start: { lng: 0, lat: 0, zoom: 2 }, bounds: [[-10, 35], [30, 60]] as [[number, number], [number, number]], padding: { top: 0, bottom: 0, left: 0, right: 0 }, maxZoom: 6 },
  ],
  // Points on the globe only: one in the sky is #621's.
  projections: [
    { name: 'desktop zoomed out', viewport: desktop, start: { lng: -40, lat: 25, zoom: 1.8 }, places: [[-40, 25], [0, 51.5], [-74, 40.7], [-58, -34.6], [30, 0]] as [number, number][], points: [[400, 300], [250, 200], [550, 420], [400, 120]] as [number, number][] },
    { name: 'phone zoomed in', viewport: phone, start: { lng: 139.7, lat: 35.7, zoom: 5.5 }, places: [[139.7, 35.7], [135.5, 34.7], [141.3, 43.1]] as [number, number][], points: [[195, 422], [20, 40], [380, 800]] as [number, number][] },
  ],
}
