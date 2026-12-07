import { useRef, useState } from 'react'
import { useEscapeLayer } from '../keyboard/useEscapeLayer'
import { useClickAway } from './clickAway'

/**
 * A menu dropping from its button (the events list's When chip and sport filter): open or not, closing on
 * Escape, which gives focus back to its button, and on a click away from it (see useClickAway). `box`
 * holds the button and the menu, `button` is the button and `menu` the menu.
 */
export function useDropMenu() {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const close = () => setOpen(false)
  useEscapeLayer({ open, close, opener: () => button.current, container: () => menu.current })
  useClickAway(open, (target) => !!box.current?.contains(target), close)
  return { open, setOpen, close, box, button, menu }
}
