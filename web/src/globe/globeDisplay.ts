import type { CardCount, CardPositionPriority, ScoreCardDetail } from '../settings/viewerSettings'
import { cityLabelSettings, type CityLabelSettings } from './cityLabels'
import { zoomSettings as appZoomSettings, type ZoomSettings } from './zoomLevels'

/**
 * The score cards' display settings, passed whole to the score card scene at construction and when
 * any of them changes (see ScoreCardScene.setDisplay).
 */
export interface ScoreCardDisplaySettings {
  /** How many score cards show at once where it's busy (see mostCards). */
  cardCount: CardCount
  /** Card placement priority: Venue proximity or Fewer shifts (see cardLayout). */
  cardPositionPriority: CardPositionPriority
  /**
   * Which events may have a score card: only these (in split view, the pinned events; see
   * screenModel), or any (null, in globe view).
   */
  cardEvents: readonly string[] | null
  /** Whether hot events show their indicator, on their score cards, small pins and clusters. */
  hotIndicator: boolean
  /** How much score cards show: Compact or Detailed (see ScoreCardDetail). */
  scoreCardDetail: ScoreCardDetail
  /** Whether the events shown are Past events, all Final, so nothing on the globe dims by status. */
  pastEvents: boolean
}

/**
 * Every display setting that crosses into the globe as one value: the score cards' display
 * settings, plus what decides which cities are labeled and how far out and in the globe zooms.
 */
export interface GlobeDisplaySettings extends ScoreCardDisplaySettings {
  /** What decides which cities are labeled. */
  cityLabels: CityLabelSettings
  /** How far out and in the globe zooms. */
  zoomSettings: ZoomSettings
}

export const defaultScoreCardDisplay: ScoreCardDisplaySettings = {
  cardCount: 'default',
  cardPositionPriority: 'venue',
  cardEvents: null,
  hotIndicator: true,
  scoreCardDetail: 'compact',
  pastEvents: false,
}

export const defaultGlobeDisplay: GlobeDisplaySettings = {
  ...defaultScoreCardDisplay,
  cityLabels: cityLabelSettings,
  zoomSettings: appZoomSettings,
}

export function scoreCardDisplay(overrides: Partial<ScoreCardDisplaySettings> = {}): ScoreCardDisplaySettings {
  return { ...defaultScoreCardDisplay, ...overrides }
}

export function globeDisplay(overrides: Partial<GlobeDisplaySettings> = {}): GlobeDisplaySettings {
  return { ...defaultGlobeDisplay, ...overrides }
}

/** Whether two card-event filters allow the same events in the same order. */
export function sameCardEvents(a: readonly string[] | null, b: readonly string[] | null): boolean {
  return a === b || (a !== null && b !== null && a.length === b.length && a.every((gameId, i) => b[i] === gameId))
}

/** Whether two city-label settings choose the same labels. */
export function sameCityLabels(a: CityLabelSettings, b: CityLabelSettings): boolean {
  return (
    a === b ||
    (a.bigCityPopulation === b.bigCityPopulation &&
      a.gameCityKm === b.gameCityKm &&
      a.bigList.length === b.bigList.length &&
      a.bigList.every((entry, i) => entry.name === b.bigList[i].name && entry.country === b.bigList[i].country))
  )
}

/** Whether two zoom settings have the same limits. */
export function sameZoomSettings(a: ZoomSettings, b: ZoomSettings): boolean {
  return a === b || (a.minZoom === b.minZoom && a.maxZoom === b.maxZoom)
}

/** Whether any display setting that redraws and restyles score cards or their layout changed. */
export function cardDisplayRestyled(a: ScoreCardDisplaySettings, b: ScoreCardDisplaySettings): boolean {
  return a.hotIndicator !== b.hotIndicator || a.scoreCardDetail !== b.scoreCardDetail || a.pastEvents !== b.pastEvents
}
