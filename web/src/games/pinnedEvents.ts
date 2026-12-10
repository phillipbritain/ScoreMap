/**
 * The viewer's pinned events (see GLOSSARY.md "Pinned event"), by game id in pin order, saved as they
 * change so they last across reloads. An event stays pinned until the viewer unpins it or it leaves the
 * globe (see GlobeScreen's pinnedOnGlobe, which retain is given).
 */
export interface PinnedEvents {
  games(): readonly string[]
  subscribe(listener: () => void): () => void
  toggle(gameId: string): void
  /** Keeps only the pins among these games, in their order. */
  retain(gameIds: ReadonlySet<string>): void
}

/** Pinned events starting from those saved, saving each change (see SettingsStore.savePinnedEvents). */
export function pinnedEvents(saved: readonly string[] = [], save: (gameIds: readonly string[]) => void = () => {}): PinnedEvents {
  let games: readonly string[] = saved
  const listeners = new Set<() => void>()
  const update = (next: readonly string[]) => {
    games = next
    save(next)
    for (const listener of listeners) listener()
  }
  return {
    games: () => games,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    toggle(gameId) {
      update(games.includes(gameId) ? games.filter(id => id !== gameId) : [...games, gameId])
    },
    retain(gameIds) {
      const remaining = games.filter(id => gameIds.has(id))
      if (remaining.length !== games.length) update(remaining)
    },
  }
}
