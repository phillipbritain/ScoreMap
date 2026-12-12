import { useLayoutEffect, useRef, type RefObject } from 'react'
import { collapseDistance, collapseProgress } from './headerCollapse'

/**
 * Drives the event panel's scroll-linked collapsing header without re-rendering React on scroll.
 * Measures the header's natural expanded height into `--header-expanded-height` and updates
 * `--header-collapse` (0..1) 1:1 with the scroll container's scrollTop across the collapse distance.
 */
export function useHeaderCollapse({
  enabled,
  hostRef,
  scrollRef,
  headerRef,
  resetKey,
  measureKey,
}: {
  enabled: boolean
  hostRef: RefObject<HTMLElement | null>
  scrollRef: RefObject<HTMLElement | null>
  headerRef: RefObject<HTMLElement | null>
  /** Changes when the scroll position should reset to the top (e.g. switching games or tabs). */
  resetKey: string
  /** Changes when the header's expanded height might change without a resize (e.g. a situation pill appearing). */
  measureKey: string
}) {
  const distanceRef = useRef(0)

  useLayoutEffect(() => {
    if (!enabled) return
    const scroller = scrollRef.current
    const host = hostRef.current
    if (!scroller || !host) return
    scroller.scrollTop = 0
    host.style.setProperty('--header-collapse', '0')
    delete host.dataset.headerScrolled
  }, [enabled, resetKey, hostRef, scrollRef])

  useLayoutEffect(() => {
    if (!enabled) return
    const host = hostRef.current
    const scroller = scrollRef.current
    const header = headerRef.current
    if (!host || !scroller || !header) return

    const syncProgress = () => {
      const progress = collapseProgress(scroller.scrollTop, distanceRef.current)
      host.style.setProperty('--header-collapse', progress.toFixed(4))
      if (progress > 0.001) host.dataset.headerScrolled = ''
      else delete host.dataset.headerScrolled
    }

    const measure = () => {
      const prevCollapse = host.style.getPropertyValue('--header-collapse')
      host.dataset.measuringHeader = ''
      host.style.setProperty('--header-collapse', '0')
      const expandedHeight = Math.ceil(header.getBoundingClientRect().height)
      const collapsedHeight = parseFloat(getComputedStyle(host).getPropertyValue('--header-collapsed-height')) || 0
      delete host.dataset.measuringHeader
      if (prevCollapse) host.style.setProperty('--header-collapse', prevCollapse)
      else host.style.removeProperty('--header-collapse')

      const distance = collapseDistance(expandedHeight, collapsedHeight)
      distanceRef.current = distance
      host.style.setProperty('--header-expanded-height', `${expandedHeight}px`)
      host.style.setProperty('--header-collapse-distance', `${distance}px`)
      syncProgress()
    }

    measure()

    let lastWidth = host.clientWidth
    let lastViewportHeight = window.innerHeight
    const onResize = () => {
      const width = host.clientWidth
      const viewportHeight = window.innerHeight
      if (width === lastWidth && viewportHeight === lastViewportHeight) return
      lastWidth = width
      lastViewportHeight = viewportHeight
      measure()
    }

    const observer = new ResizeObserver(onResize)
    observer.observe(host)
    window.addEventListener('resize', onResize)
    scroller.addEventListener('scroll', syncProgress, { passive: true })

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', onResize)
      scroller.removeEventListener('scroll', syncProgress)
    }
  }, [enabled, measureKey, hostRef, scrollRef, headerRef])
}
