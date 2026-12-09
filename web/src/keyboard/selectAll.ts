/** Whether a key press is Select All (Ctrl+A, or ⌘A on a Mac) made outside a text field. */
export function isPageSelectAll(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'target'>): boolean {
  if (event.key.toLowerCase() !== 'a' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return false
  const target = event.target as Element | null
  return !target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
}

/**
 * Select All selects nothing on the page, which is an app rather than a document: the browser's
 * would light up every panel, card and label at once. In a text field it selects the field's text,
 * and text can still be selected by dragging over it, to copy it.
 */
export function stopPageSelectAll(target: Window = window): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (isPageSelectAll(event)) event.preventDefault()
  }
  target.addEventListener('keydown', onKeyDown)
  return () => target.removeEventListener('keydown', onKeyDown)
}
