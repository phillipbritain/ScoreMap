import { useEffect, useRef } from 'react'

/**
 * A row that scrolls sideways, made to scroll with a mouse wheel too: the wheel's up-and-down turns
 * into sideways scrolling while the row is too long to show whole. A trackpad's sideways swipe is left
 * alone.
 */
export function useScrollRow() {
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = row.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || element.scrollWidth <= element.clientWidth) return
      event.preventDefault()
      element.scrollLeft += event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [])
  return row
}
