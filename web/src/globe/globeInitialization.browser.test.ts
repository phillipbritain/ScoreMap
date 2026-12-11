import { createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { MapLibreMapClass } from './renderer/mapLibre'
import { noneJustHappened } from '../games/justHappened'
import { Globe } from './Globe'
import { globeDisplay } from './globeDisplay'
import { type LoadingStage } from './globeMap'
import { zoomSettings } from './zoomLevels'
import { LoadingScreen } from '../loading/LoadingScreen'
import { loadingPhrases } from '../loading/loadingPhrases'
import '../index.css'

let root: Root | undefined
let container: HTMLDivElement

function open(startZoom = 2) {
  container = document.createElement('div')
  container.style.cssText = 'position: relative; width: 800px; height: 600px'
  document.body.append(container)
  root = createRoot(container)
  root.render(createElement(LoadingGlobe, { startZoom }))
}

// Hosts the production components at their public stage/retry seam, as App does.
function LoadingGlobe({ startZoom }: { startZoom: number }) {
  const [stage, setStage] = useState<LoadingStage>('waitingForGames')
  const [attempt, setAttempt] = useState(0)
  const [gone, setGone] = useState(false)
  return createElement('div', null,
    createElement(Globe, {
      key: `globe-${attempt}`,
      display: globeDisplay({ zoomSettings: { ...zoomSettings, minZoom: 2 } }),
      games: [], justHappened: noneJustHappened, selectedGameId: null,
      panel: { current: null }, onSelectGame: () => {},
      startCamera: { longitude: 0, latitude: 0, zoom: startZoom },
      onCameraMove: () => {}, onStage: setStage,
    }),
    !gone && createElement(LoadingScreen, {
      key: `loading-${attempt}`, stage,
      onGone: () => setGone(true),
      onRetry: () => {
        setStage('waitingForGames')
        setAttempt((value) => value + 1)
      },
    }),
  )
}

const retry = () => container.querySelector<HTMLButtonElement>('.loading-screen__retry')
const message = () => container.querySelector('[role="alert"]')?.textContent
const ready = () => {
  expect(container.querySelectorAll('canvas.maplibregl-canvas')).toHaveLength(1)
  expect(window.scoremap?.stage()).toBe('ready')
  expect(container.querySelector('.loading-screen')).toBeNull()
}

async function waitForError(text: string) {
  await vi.waitFor(() => expect(message()).toContain(text))
  expect(retry()?.textContent).toBe('Try again')
}

afterEach(() => {
  root?.unmount()
  root = undefined
  container?.remove()
  vi.restoreAllMocks()
})

it('explains WebGL failure and can start once WebGL becomes available', async () => {
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  open()
  await waitForError(loadingPhrases.constructionError.hint!)
  expect(container.querySelector('canvas.maplibregl-canvas')).toBeNull()
  getContext.mockRestore()
  retry()!.click()
  await vi.waitFor(ready, { timeout: 15_000 })
  expect(container.querySelectorAll('canvas.maplibregl-canvas')).toHaveLength(1)
})

it('cleans up a partial map when initialization throws after map construction', async () => {
  const remove = vi.spyOn(MapLibreMapClass.prototype, 'remove')
  const setStyle = vi.spyOn(MapLibreMapClass.prototype, 'setStyle').mockImplementationOnce(() => {
    throw new Error('Style setup failed')
  })
  open()
  await waitForError(loadingPhrases.constructionError.hint!)
  expect(remove).toHaveBeenCalledOnce()
  setStyle.mockRestore()
  retry()!.click()
  await vi.waitFor(ready, { timeout: 15_000 })
  root!.unmount()
  root = undefined
  expect(remove).toHaveBeenCalledTimes(2)
})

it('keeps a usable globe ready after a map source error', async () => {
  open()
  await vi.waitFor(ready, { timeout: 15_000 })
  // MapLibre forwards source/tile errors through this documented event boundary.
  const mapLibre = window.scoremap!.map as unknown as InstanceType<typeof MapLibreMapClass>
  mapLibre.fire('error', { error: new Error('Tile unavailable'), sourceId: 'land' })
  expect(window.scoremap!.stage()).toBe('ready')
  ready()
  expect(retry()).toBeNull()
})

it('cleans up each failed retry before creating the next globe', async () => {
  const addListener = vi.spyOn(window, 'addEventListener')
  const removeListener = vi.spyOn(window, 'removeEventListener')
  const remove = vi.spyOn(MapLibreMapClass.prototype, 'remove')
  // The globe's own style fails to set up twice; MapLibre's setting of its own isn't the globe's.
  const setUp = MapLibreMapClass.prototype.setStyle
  let failures = 2
  const setStyle = vi.spyOn(MapLibreMapClass.prototype, 'setStyle').mockImplementation(function (this: InstanceType<typeof MapLibreMapClass>, ...args) {
    if (args[0] && failures-- > 0) throw new Error('Style setup failed')
    return setUp.apply(this, args)
  })
  open()
  await waitForError(loadingPhrases.constructionError.hint!)
  expect(remove).toHaveBeenCalledTimes(1)
  retry()!.click()
  await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(2))
  await waitForError(loadingPhrases.constructionError.hint!)
  setStyle.mockRestore()
  retry()!.click()
  await vi.waitFor(ready, { timeout: 10_000 })
  root!.unmount()
  root = undefined
  expect(remove).toHaveBeenCalledTimes(3)
  const added = addListener.mock.calls.filter(([type]) => type === 'pagehide')
  const removed = removeListener.mock.calls.filter(([type]) => type === 'pagehide')
  expect(added.length).toBeGreaterThan(0)
  for (const [, listener] of added) expect(removed.some(([, cleared]) => cleared === listener)).toBe(true)
})
