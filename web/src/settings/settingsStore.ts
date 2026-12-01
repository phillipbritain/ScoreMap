import type { Camera } from '../globe/camera'
import { isTelemetryConsent, type TelemetryConsent } from '../telemetry/telemetryConsent'
import { isTourProgress, progressAfterReload, type TourProgress } from '../welcomeTour/welcomeTour'
import { firstVisitSettings, isCardCount, isCardPositionPriority, isMapType, isView, type ViewerSettings } from './viewerSettings'

/** The part of the browser's localStorage the store uses. */
export type SettingsStorage = Pick<Storage, 'getItem' | 'setItem'>

export interface SettingsStore {
  load(): ViewerSettings
  save(settings: ViewerSettings): void
  /** Where the viewer left the globe, or null on a first visit. */
  loadCamera(): Camera | null
  saveCamera(camera: Camera): void
  /**
   * How far the viewer has got through the welcome tour: Welcome on a first visit (nothing saved),
   * finished for a viewer with settings saved before the tour existed.
   */
  loadTourProgress(): TourProgress
  saveTourProgress(progress: TourProgress): void
  /** Whether the event panel's details were left open, so the next panel opens them too: minimized on a first visit. */
  loadDetailsOpen(): boolean
  saveDetailsOpen(open: boolean): void
  /** The viewer's cookie choice for telemetry (ADR-0036), or null until they answer. */
  loadTelemetryConsent(): TelemetryConsent | null
  saveTelemetryConsent(consent: TelemetryConsent): void
  /** The viewer's pinned events, by id in pin order (see PinnedEvents): none on a first visit. */
  loadPinnedEvents(): readonly string[]
  savePinnedEvents(gameIds: readonly string[]): void
}

const key = 'scoremap.settings'
// Kept apart from the settings because it is saved every time the globe stops moving.
const cameraKey = 'scoremap.camera'
// Kept apart from the settings, so settings saved before the tour existed can be told from a first visit.
const tourKey = 'scoremap.welcomeTour'
// Kept apart from the settings: it's how the page is laid out, not what the globe shows.
const detailsOpenKey = 'scoremap.detailsOpen'
// Kept apart from the settings: it's the device's cookie consent choice, not what the globe shows.
const telemetryConsentKey = 'scoremap.telemetryConsent'
// Kept apart from the settings: it changes with the events on the globe, not with what the viewer chose to see.
const pinnedEventsKey = 'scoremap.pinnedEvents'

/**
 * Saves viewer settings in browser storage. Storage is reached through a function because merely
 * reading `window.localStorage` can throw when the browser blocks it; the store then falls back to
 * first-visit settings and quietly skips saving, so the app still works.
 */
export function settingsStore(storage: () => SettingsStorage): SettingsStore {
  return {
    load() {
      try {
        const saved = storage().getItem(key)
        return saved === null ? firstVisitSettings : fromSaved(JSON.parse(saved))
      } catch {
        return firstVisitSettings
      }
    },
    save(settings) {
      try {
        storage().setItem(key, JSON.stringify(settings))
      } catch {
        // Settings just won't be remembered in this browser.
      }
    },
    loadCamera() {
      try {
        const saved = storage().getItem(cameraKey)
        return saved === null ? null : cameraFromSaved(JSON.parse(saved))
      } catch {
        return null
      }
    },
    saveCamera(camera) {
      try {
        storage().setItem(cameraKey, JSON.stringify(camera))
      } catch {
        // The globe will just open on the viewer's region next time.
      }
    },
    loadTourProgress() {
      let saved: string | null
      try {
        saved = storage().getItem(tourKey)
        // No progress saved: a first visit, or a viewer from before the tour existed.
        if (saved === null) return storage().getItem(key) === null ? 'welcome' : 'finished'
      } catch {
        // Nothing can be remembered, so every visit is a first one.
        return 'welcome'
      }
      return tourProgressFromSaved(saved)
    },
    saveTourProgress(progress) {
      try {
        storage().setItem(tourKey, JSON.stringify(progress))
      } catch {
        // The tour will just show again from Welcome next time.
      }
    },
    loadDetailsOpen() {
      try {
        return storage().getItem(detailsOpenKey) === 'true'
      } catch {
        return false
      }
    },
    saveDetailsOpen(open) {
      try {
        storage().setItem(detailsOpenKey, String(open))
      } catch {
        // Event panels will just open with their details minimized next time.
      }
    },
    loadTelemetryConsent() {
      try {
        const saved = storage().getItem(telemetryConsentKey)
        return isTelemetryConsent(saved) ? saved : null
      } catch {
        return null
      }
    },
    saveTelemetryConsent(consent) {
      try {
        storage().setItem(telemetryConsentKey, consent)
      } catch {
        // The consent banner will simply ask again next visit.
      }
    },
    loadPinnedEvents() {
      try {
        const saved = storage().getItem(pinnedEventsKey)
        return saved === null ? [] : pinnedEventsFromSaved(JSON.parse(saved))
      } catch {
        return []
      }
    },
    savePinnedEvents(gameIds) {
      try {
        storage().setItem(pinnedEventsKey, JSON.stringify(gameIds))
      } catch {
        // Pins will just be gone after a reload.
      }
    },
  }
}

/**
 * A store for a demo (ADR-0019), which opens on first-visit settings and the viewer's region, as every
 * demo does, with the welcome tour finished (straight into the demo's games; More's Welcome tour still
 * shows it), and saves nothing, so the viewer's own saved settings are as they were after it.
 */
export function unsavedSettingsStore(): SettingsStore {
  return {
    load: () => firstVisitSettings,
    save() {},
    loadCamera: () => null,
    saveCamera() {},
    loadTourProgress: () => 'finished',
    saveTourProgress() {},
    loadDetailsOpen: () => false,
    saveDetailsOpen() {},
    loadTelemetryConsent: () => 'declined',
    saveTelemetryConsent() {},
    loadPinnedEvents: () => [],
    savePinnedEvents() {},
  }
}

/**
 * Saved tour progress. What was saved but can't be read counts as finished: the viewer has been here
 * before, and a tour shown again is worse than one missed.
 */
function tourProgressFromSaved(saved: string): TourProgress {
  try {
    const progress: unknown = JSON.parse(saved)
    if (progress === 'panelWatch') return 'scoreCard'
    return isTourProgress(progress) ? progressAfterReload(progress) : 'finished'
  } catch {
    return 'finished'
  }
}

/** A saved camera, or null when what was saved isn't one. */
function cameraFromSaved(saved: unknown): Camera | null {
  if (typeof saved !== 'object' || saved === null) return null
  const { longitude, latitude, zoom } = saved as Record<string, unknown>
  return Number.isFinite(longitude) && Number.isFinite(latitude) && Number.isFinite(zoom)
    ? { longitude: longitude as number, latitude: latitude as number, zoom: zoom as number }
    : null
}

/**
 * Reads saved settings field by field, so settings saved by an older version of the app (or
 * damaged ones) keep what is still valid and take first-visit defaults for the rest. Settings the
 * app no longer has, such as the old "Card style" or the rail's old "Live games only" (liveOnly, not
 * Display Settings' "Only show live events"), "Show Disrupted games" switch, and the sport and league
 * colors viewers once picked (sportColors, leagueColors: ScoreMap picks the colors now, ADR-0037), are ignored.
 */
function fromSaved(saved: unknown): ViewerSettings {
  const fields = typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : {}
  const { hiddenLeagues, topEventsOnly, onlyLiveEvents, mapType, venuePhotos, chosenConferences, cardCount, cardPositionPriority, hotEventIndicator, view } = fields
  return {
    hiddenLeagues: Array.isArray(hiddenLeagues)
      ? hiddenLeagues.filter((league): league is string => typeof league === 'string')
      : firstVisitSettings.hiddenLeagues,
    topEventsOnly: typeof topEventsOnly === 'boolean' ? topEventsOnly : firstVisitSettings.topEventsOnly,
    onlyLiveEvents: typeof onlyLiveEvents === 'boolean' ? onlyLiveEvents : firstVisitSettings.onlyLiveEvents,
    mapType: isMapType(mapType) ? mapType : firstVisitSettings.mapType,
    venuePhotos: typeof venuePhotos === 'boolean' ? venuePhotos : firstVisitSettings.venuePhotos,
    chosenConferences: conferencesFromSaved(chosenConferences),
    cardCount: isCardCount(cardCount) ? cardCount : firstVisitSettings.cardCount,
    cardPositionPriority: isCardPositionPriority(cardPositionPriority) ? cardPositionPriority : firstVisitSettings.cardPositionPriority,
    hotEventIndicator: typeof hotEventIndicator === 'boolean' ? hotEventIndicator : firstVisitSettings.hotEventIndicator,
    view: isView(view) ? view : firstVisitSettings.view,
  }
}

/** Saved conference choices by league, keeping each conference that is a name and each league left with one. */
function conferencesFromSaved(saved: unknown): Record<string, string[]> {
  if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return {}
  return Object.fromEntries(
    Object.entries(saved)
      .map(([league, conferences]): [string, string[]] => [
        league,
        Array.isArray(conferences) ? conferences.filter((conference): conference is string => typeof conference === 'string') : [],
      ])
      .filter(([, conferences]) => conferences.length > 0),
  )
}

/** Saved pinned events: each id that is a string, once, in the order saved. */
function pinnedEventsFromSaved(saved: unknown): string[] {
  return Array.isArray(saved) ? [...new Set(saved.filter((gameId): gameId is string => typeof gameId === 'string'))] : []
}
