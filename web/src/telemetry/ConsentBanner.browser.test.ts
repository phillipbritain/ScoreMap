import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConsentBanner } from './ConsentBanner'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
let root: Root | undefined

afterEach(async () => {
  await act(() => root?.unmount())
  document.body.replaceChildren()
})

async function mountBanner(onChoose: (consent: 'accepted' | 'declined') => void) {
  const container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(() => root!.render(createElement(ConsentBanner, { onChoose })))
}

describe('ConsentBanner', () => {
  it('offers Accept and Decline and reports Accept when clicked', async () => {
    const onChoose = vi.fn()
    await mountBanner(onChoose)

    const region = document.querySelector('[role="region"][aria-label="Cookie consent"]')
    expect(region).not.toBeNull()
    const accept = [...region!.querySelectorAll('button')].find((button) => button.textContent === 'Accept')!
    const decline = [...region!.querySelectorAll('button')].find((button) => button.textContent === 'Decline')!
    expect(accept).toBeDefined()
    expect(decline).toBeDefined()

    await act(() => accept.click())
    expect(onChoose).toHaveBeenCalledWith('accepted')
  })

  it('reports Decline when clicked', async () => {
    const onChoose = vi.fn()
    await mountBanner(onChoose)

    const decline = [...document.querySelectorAll('button')].find((button) => button.textContent === 'Decline')!
    await act(() => decline.click())
    expect(onChoose).toHaveBeenCalledWith('declined')
  })
})
