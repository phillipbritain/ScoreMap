import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it } from 'vitest'
import { useLeaving } from './useLeaving'

let root: Root | undefined
let host: HTMLElement | undefined

afterEach(async () => {
  await act(async () => root?.unmount())
  host?.remove()
})

/** A sheet and a panel in it, the panel's leaving worked out from what the sheet shows, as Rail has them. */
function Sheet({ open }: { open: string | null }) {
  const sheet = useLeaving(open, 1000)
  const panel = useLeaving(sheet.shown, 1000)
  return createElement('p', { 'data-sheet': String(sheet.shown), 'data-leaving': String(sheet.leaving), 'data-panel-key': panel.key })
}

it('shows what is taken away as leaving from the render it goes in, so what follows it never sees it gone', async () => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root!.render(createElement(Sheet, { open: 'past' })))
  const shown = () => host!.querySelector('p')!
  const keyOpen = shown().dataset.panelKey

  await act(async () => root!.render(createElement(Sheet, { open: null })))
  expect(shown().dataset.sheet).toBe('past')
  expect(shown().dataset.leaving).toBe('true')
  // The panel isn't opened afresh as its sheet goes.
  expect(shown().dataset.panelKey).toBe(keyOpen)
})
