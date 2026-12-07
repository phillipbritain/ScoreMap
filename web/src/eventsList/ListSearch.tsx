import { useEffect, useRef, useState } from 'react'

interface ListSearchProps {
  search: string
  onSearch: (search: string) => void
  /** Whether the list is showing, so "/" only searches it then. */
  shown: boolean
}

/**
 * The events list's search: an icon that opens a box across the rest of the list's head, or "/" from
 * anywhere on the page. The box closes with its ×, Escape or leaving it empty, clearing the search.
 */
export function ListSearch({ search, onSearch, shown }: ListSearchProps) {
  const [opened, setOpened] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const open = opened || search !== ''
  const openBox = () => {
    setOpened(true)
    requestAnimationFrame(() => input.current?.focus())
  }
  const latestOpen = useRef(openBox)
  useEffect(() => {
    latestOpen.current = openBox
  })
  // "/" searches, as on many sites, but not while typing elsewhere.
  useEffect(() => {
    if (!shown) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
      if ((event.target as Element | null)?.closest('input, textarea, select, [contenteditable]')) return
      event.preventDefault()
      latestOpen.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shown])
  const close = () => {
    onSearch('')
    setOpened(false)
  }
  if (!open) {
    return (
      <button type="button" className="list-head-button" aria-label="Search events" data-tooltip="Search events (/)" onClick={openBox}>
        <SearchIcon />
      </button>
    )
  }
  return (
    <label className="list-search">
      <SearchIcon />
      <input
        ref={input}
        type="search"
        className="list-search__input"
        placeholder="Teams, leagues, places"
        aria-label="Search events"
        value={search}
        onChange={(event) => onSearch(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          // Escape here closes the search, not whatever's open under it.
          event.stopPropagation()
          close()
        }}
        onBlur={() => search === '' && setOpened(false)}
      />
      <button
        type="button"
        className="list-search__close"
        aria-label={search ? 'Clear search' : 'Close search'}
        // Kept from taking focus, so the box doesn't close on its blur before the click.
        onMouseDown={(event) => event.preventDefault()}
        onClick={close}
      >
        ×
      </button>
    </label>
  )
}

function SearchIcon() {
  return (
    <svg className="list-head-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  )
}
