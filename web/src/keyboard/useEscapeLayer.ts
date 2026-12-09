import { createContext, useContext, useId, useLayoutEffect, useRef } from 'react'
import { siteEscapeStack } from './escapeStack'

/** Provides the enclosing Escape layer's id so child layers mounted in the same pass stack above it. */
export const EscapeLayerParentContext = createContext<string | undefined>(undefined)

interface UseEscapeLayerOptions {
  /** Whether this layer is currently open and on the Escape stack. */
  open: boolean
  /** Optional explicit layer id (defaults to a stable React id). */
  id?: string
  /** Optional key that changes when a surface switches layers in place (e.g. Settings -> Feedback), pushing the new one to the top. */
  layerKey?: string
  /** Closes this layer when Escape pops it. */
  close: () => void
  /** The opener control to focus on Escape if still on screen and usable. */
  opener?: () => HTMLElement | null
  /** This layer's root element, used as a focus fallback if a layer above closes without a usable opener. */
  container?: () => HTMLElement | null
}

/** Registers an open UI layer on the site's single Escape stack for as long as `open` is true. */
export function useEscapeLayer({ open, id, layerKey, close, opener, container }: UseEscapeLayerOptions): string {
  const generatedId = useId()
  const baseId = id ?? generatedId
  const layerId = layerKey ? `${baseId}:${layerKey}` : baseId
  const parentId = useContext(EscapeLayerParentContext)
  const latest = useRef({ close, opener, container })

  useLayoutEffect(() => {
    latest.current = { close, opener, container }
    if (open) {
      siteEscapeStack.update({
        id: layerId,
        parentId,
        close: () => latest.current.close(),
        opener: () => latest.current.opener?.() ?? null,
        container: () => latest.current.container?.() ?? null,
      })
    }
  })

  useLayoutEffect(() => {
    if (!open) return
    return siteEscapeStack.push({
      id: layerId,
      parentId,
      close: () => latest.current.close(),
      opener: () => latest.current.opener?.() ?? null,
      container: () => latest.current.container?.() ?? null,
    })
  }, [open, layerId, parentId])

  return layerId
}
