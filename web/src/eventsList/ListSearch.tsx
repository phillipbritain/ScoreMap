import { useEffect, useRef } from 'react'

interface ListSearchProps {
  search: string
  onSearch: (search: string) => void
  /** Whether the list is showing, so "/" only searches it then. */
  shown: boolean
}

/**
 * The events list's search: a box across the list's head, always there, reached by "/" from anywhere on
 * the page too. Its × (while there's a search) or Escape clears it.
 */
export function ListSearch({ search, onSearch, shown }: ListSearchProps) {
  const input = useRef<HTMLInputElement>(null)
  // "/" searches, as on many sites, but not while typing elsewhere.
  useEffect(() => {
    if (!shown) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
      if ((event.target as Element | null)?.closest('input, textarea, select, [contenteditable]')) return
      event.preventDefault()
      input.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shown])
  return (
    <label className="list-search" data-tooltip="Search events (/)">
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
          // Escape clears a search, not whatever's open under it; with none, it goes on as ever.
          if (event.key !== 'Escape' || search === '') return
          event.stopPropagation()
          onSearch('')
        }}
      />
      {search !== '' && (
        <button
          type="button"
          className="list-search__close"
          aria-label="Clear search"
          onClick={() => {
            onSearch('')
            input.current?.focus()
          }}
        >
          ×
        </button>
      )}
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
