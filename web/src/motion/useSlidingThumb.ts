import { useLayoutEffect, useState, type RefObject } from 'react'

/** Where a thumb sliding between a row's buttons is to lie: the chosen one's offset and width. */
export interface ThumbPlace {
  left: number
  width: number
}

/**
 * Where the chosen button of a row lies in it (the first match of `chosen` in the container, which is its
 * offset parent), for a thumb that slides to it: measured after each change of `key`, and again as the
 * row's size changes (a font loading, a narrower panel). Null until first measured, and while none is
 * chosen.
 */
export function useSlidingThumb(container: RefObject<HTMLElement | null>, chosen: string, key: unknown): ThumbPlace | null {
  const [place, setPlace] = useState<ThumbPlace | null>(null)
  useLayoutEffect(() => {
    const element = container.current
    if (!element) return
    const measure = () => {
      const button = element.querySelector<HTMLElement>(chosen)
      setPlace((last) => {
        if (!button) return null
        return last?.left === button.offsetLeft && last.width === button.offsetWidth
          ? last
          : { left: button.offsetLeft, width: button.offsetWidth }
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [container, chosen, key])
  return place
}
