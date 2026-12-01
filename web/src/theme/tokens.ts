import type { GameStatus } from '../games/game'
import { notoSansBold, notoSansRegular, type GlobeFont } from './globeFonts'
import tokensCss from './tokens.css?raw'

/**
 * ScoreMap's sports, by their names on the board: each has a color of its own in the palette, the
 * color its events show in (ADR-0037).
 */
export const sports = [
  'Football',
  'Basketball',
  'Baseball',
  'Hockey',
  'Soccer',
  'Cricket',
  'Rugby',
  'Tennis',
  'Racing',
  'Golf',
  'MMA',
] as const

export type Sport = (typeof sports)[number]

/** A game status's lowercase key in the theme and CSS status classes ("live" for Live). */
export const statusKey = (status: GameStatus): Lowercase<GameStatus> => status.toLowerCase() as Lowercase<GameStatus>

/** A size by zoom as [zoom, size] stops, furthest out first, as a MapLibre style takes them. */
export function zoomStops(sizes: Readonly<Record<string, number>>): [number, number][] {
  return Object.entries(sizes)
    .map(([zoom, size]): [number, number] => [Number(zoom), size])
    .sort(([a], [b]) => a - b)
}

export interface GlobeLine {
  readonly color: string
  readonly width: Readonly<Record<string, number>>
}

export interface GlobeShare {
  readonly share: number
  readonly max: number
}

export interface HaloGlow {
  readonly color: string
  readonly blur: GlobeShare
  readonly spread: GlobeShare
}

export interface PlaceNameLook {
  readonly color: string
  readonly outline: { readonly color: string; readonly width: number; readonly blur: number }
  readonly font: GlobeFont
  readonly size: Readonly<Record<string, number>>
  readonly letterSpacing: number
}

export interface PinStatusLook {
  readonly core: { readonly color: string; readonly radius: number; readonly opacity: number; readonly ring: number }
  readonly glow: { readonly radius: number; readonly opacity: number }
  readonly dim: number
}

export interface HotIndicatorHalo {
  readonly size: number
  readonly opacity: number
}

export interface HotIndicatorSpectrum {
  readonly pink: string
  readonly yellow: string
  readonly aqua: string
  readonly blue: string
  readonly violet: string
}

/**
 * Static design tokens read in TypeScript by MapLibre, Canvas, and layout code. Values shared with
 * DOM CSS are read from tokens.css so each token has one source of truth.
 */
export interface Theme {
  readonly palette: {
    readonly primary: { readonly light: string }
    readonly secondary: { readonly main: string; readonly contrastText: string }
    readonly live: { readonly main: string }
    readonly upcoming: { readonly main: string }
    readonly final: { readonly main: string }
    readonly sports: Readonly<Record<Sport, string>>
    readonly background: { readonly paper: string }
  }
  readonly globe: {
    readonly surface: string
    readonly sea: string
    readonly streetDetail: {
      readonly builtUpAreas: string
      readonly buildingFootprints: string
      readonly mainRoads: string
      readonly localStreets: string
    }
    readonly coastlines: GlobeLine
    readonly countryBorders: GlobeLine
    readonly stateLines: GlobeLine
    readonly disputedBorders: GlobeLine & { readonly dash: readonly number[] }
    readonly halo: {
      readonly inner: HaloGlow
      readonly outer: HaloGlow
    }
  }
  readonly placeNames: {
    readonly city: PlaceNameLook & { readonly dot: { readonly radius: number; readonly ring: number } }
    readonly state: PlaceNameLook
    readonly country: PlaceNameLook
  }
  readonly pin: {
    readonly live: PinStatusLook
    readonly upcoming: PinStatusLook
    readonly final: PinStatusLook
    readonly hotIndicator: HotIndicatorHalo
  }
  readonly cluster: {
    readonly fill: string
    readonly fillWithGameColor: boolean
    readonly radius: number
    readonly glowRadius: number
    readonly matchPinGlow: boolean
    readonly outlineWidth: number
    readonly glowOpacity: number
    readonly count: {
      readonly font: GlobeFont
      readonly size: number
      readonly color: string | null
    }
    readonly hotIndicator: HotIndicatorHalo
    readonly live: { readonly opacity: number }
    readonly upcoming: { readonly opacity: number }
    readonly final: { readonly opacity: number }
  }
  readonly trail: {
    readonly width: number
    readonly opacity: number
    readonly glow: { readonly width: number; readonly blur: number; readonly opacity: number }
    readonly venue: {
      readonly radius: number
      readonly ring: { readonly radius: number; readonly width: number }
    }
  }
  readonly selection: {
    readonly color: string
    readonly width: number
  }
  readonly hover: {
    readonly trail: { readonly width: number; readonly opacity: number }
    readonly venue: {
      readonly radius: number
      readonly glow: { readonly radius: number; readonly opacity: number }
    }
  }
  readonly scoreCard: {
    readonly fill: string
    readonly text: string
    readonly frost: number
    readonly header: { readonly tint: number }
    readonly size: {
      readonly minWidth: number
      readonly venueGap: number
      readonly nameClearance: number
    }
    readonly hotIndicator: {
      readonly spectrum: HotIndicatorSpectrum
    }
  }
}

/** Parses :root custom properties from tokens.css, resolving var(--other) aliases. */
function parseCssTokens(css: string): ReadonlyMap<string, string> {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const raw = new Map<string, string>()
  for (const block of withoutComments.matchAll(/:root\s*\{([^}]*)\}/g)) {
    for (const declaration of block[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
      raw.set(declaration[1], declaration[2].trim())
    }
  }
  const resolve = (name: string, seen = new Set<string>()): string => {
    if (seen.has(name)) throw new Error(`Circular CSS token reference: ${name}`)
    const value = raw.get(name)
    if (value === undefined) throw new Error(`Missing CSS token in tokens.css: ${name}`)
    const alias = /^var\((--[a-z0-9-]+)\)$/.exec(value)
    if (!alias) return value
    seen.add(name)
    return resolve(alias[1], seen)
  }
  return new Map([...raw.keys()].map((name) => [name, resolve(name)]))
}

const cssTokens = parseCssTokens(tokensCss)

function cssToken(name: string): string {
  const value = cssTokens.get(name)
  if (value === undefined) throw new Error(`Missing CSS token in tokens.css: ${name}`)
  return value
}

function cssNumber(name: string): number {
  const value = Number(cssToken(name))
  if (!Number.isFinite(value)) throw new Error(`CSS token ${name} is not a number: "${cssToken(name)}"`)
  return value
}

function cssPx(name: string): number {
  const raw = cssToken(name)
  const match = /^(-?\d*\.?\d+)px$/.exec(raw)
  if (!match) throw new Error(`CSS token ${name} is not a pixel value: "${raw}"`)
  return Number(match[1])
}

const upcomingColor = cssToken('--palette-upcoming-main')
const finalColor = cssToken('--palette-final-main')

/** ScoreMap's built-in static theme tokens. */
export const theme: Theme = {
  palette: {
    primary: { light: cssToken('--palette-primary-light') },
    secondary: {
      main: cssToken('--palette-secondary-main'),
      contrastText: cssToken('--palette-secondary-contrast-text'),
    },
    live: { main: cssToken('--palette-live-main') },
    upcoming: { main: upcomingColor },
    final: { main: finalColor },
    sports: {
      Football: '#ff6b2b',
      Basketball: '#ffaa1d',
      Baseball: '#ff3358',
      Hockey: '#29d3ff',
      Soccer: '#22f58a',
      Cricket: '#b8ff2e',
      Rugby: '#14d9c4',
      Tennis: '#ff47b6',
      Racing: '#e2e8f0',
      Golf: '#3b82f6',
      MMA: '#e879f9',
    },
    background: { paper: cssToken('--palette-background-paper') },
  },
  globe: {
    surface: cssToken('--globe-surface'),
    sea: cssToken('--globe-sea'),
    streetDetail: {
      builtUpAreas: '#2a3642',
      buildingFootprints: '#617488',
      mainRoads: '#869bb0',
      localStreets: '#495b6e',
    },
    coastlines: { color: cssToken('--globe-coastlines-color'), width: { '2': 0.7, '8': 1.2 } },
    countryBorders: { color: cssToken('--globe-country-borders-color'), width: { '2': 0.75, '8': 1.4 } },
    stateLines: { color: '#384b5e', width: { '3': 0.55, '8': 1.0 } },
    disputedBorders: { color: '#556c82', width: { '0': 0.8 }, dash: [2, 2] },
    halo: {
      inner: { color: 'rgba(98, 170, 245, 0.52)', blur: { share: 0.065, max: 24 }, spread: { share: 0.007, max: 3 } },
      outer: { color: 'rgba(22, 82, 160, 0.44)', blur: { share: 0.22, max: 84 }, spread: { share: 0.025, max: 12 } },
    },
  },
  placeNames: {
    city: {
      color: '#cad7e6',
      outline: { color: '#020914', width: 2, blur: 0.5 },
      font: notoSansRegular,
      size: {
        '4': cssPx('--typography-caption-font-size'),
        '7': cssPx('--typography-body2-font-size'),
        '11': cssPx('--typography-h6-font-size'),
      },
      letterSpacing: 0,
      dot: { radius: 2.25, ring: 0.75 },
    },
    state: {
      color: '#cad7e6',
      outline: { color: '#020914', width: 1.5, blur: 0.5 },
      font: notoSansRegular,
      size: {
        '3': cssPx('--typography-footnote-font-size'),
        '8': cssPx('--typography-body2-font-size'),
      },
      letterSpacing: 0.18,
    },
    country: {
      color: '#cad7e6',
      outline: { color: '#020914', width: 2, blur: 0.5 },
      font: notoSansBold,
      size: {
        '1': cssPx('--typography-footnote-font-size'),
        '4': cssPx('--typography-body1-font-size'),
      },
      letterSpacing: 0.12,
    },
  },
  pin: {
    live: {
      core: { color: '#ffffff', radius: 2.5, opacity: 1, ring: 1.75 },
      glow: { radius: 14, opacity: 0.48 },
      dim: 0,
    },
    upcoming: {
      core: { color: upcomingColor, radius: 2.5, opacity: 1, ring: 1.75 },
      glow: { radius: 8, opacity: 0.2 },
      dim: 0.35,
    },
    final: {
      core: { color: finalColor, radius: 2.5, opacity: 1, ring: 1.75 },
      glow: { radius: 0, opacity: 0 },
      dim: 0.6,
    },
    hotIndicator: { size: 9, opacity: 0.85 },
  },
  cluster: {
    fill: '#08101c',
    fillWithGameColor: true,
    radius: 8,
    glowRadius: 15,
    matchPinGlow: true,
    outlineWidth: 1.5,
    glowOpacity: 0.85,
    count: {
      font: notoSansBold,
      size: cssPx('--typography-small-font-size'),
      color: '#030812',
    },
    hotIndicator: { size: 10, opacity: 0.85 },
    live: { opacity: 1 },
    upcoming: { opacity: 0.9 },
    final: { opacity: 0.55 },
  },
  trail: {
    width: 1.25,
    opacity: 0.65,
    glow: { width: 4, blur: 3, opacity: 0.24 },
    venue: {
      radius: 1.75,
      ring: { radius: 4, width: 1 },
    },
  },
  selection: {
    color: cssToken('--selection-color'),
    width: cssPx('--selection-width'),
  },
  hover: {
    trail: { width: 2.5, opacity: 1 },
    venue: {
      radius: 2.5,
      glow: { radius: 12, opacity: 0.6 },
    },
  },
  scoreCard: {
    fill: cssToken('--score-card-fill'),
    text: cssToken('--score-card-text'),
    frost: cssNumber('--score-card-frost'),
    header: { tint: cssNumber('--score-card-header-tint') },
    size: {
      minWidth: cssPx('--score-card-size-min-width'),
      venueGap: 16,
      nameClearance: 4,
    },
    hotIndicator: {
      spectrum: {
        pink: cssToken('--score-card-hot-indicator-spectrum-pink'),
        yellow: cssToken('--score-card-hot-indicator-spectrum-yellow'),
        aqua: cssToken('--score-card-hot-indicator-spectrum-aqua'),
        blue: cssToken('--score-card-hot-indicator-spectrum-blue'),
        violet: cssToken('--score-card-hot-indicator-spectrum-violet'),
      },
    },
  },
}
