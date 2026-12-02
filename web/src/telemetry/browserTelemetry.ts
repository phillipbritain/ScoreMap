import type { ApplicationInsights, IConfiguration, ITelemetryItem } from '@microsoft/applicationinsights-web'
import { useEffect, useRef } from 'react'
import type { TelemetryConsent } from './telemetryConsent'

const telemetryConfigPath = '/api/telemetry'
const appInsightsCookies = ['ai_user', 'ai_session'] as const
// Errors held while the SDK loads; a page throwing in a loop shouldn't fill memory.
const maxEarlyErrors = 20

export interface TelemetryEnvelope {
  tags?: Record<string, unknown>
}

export interface CookieManagerLike {
  setEnabled(value: boolean): void
  purge(name: string): void
}

export interface AppInsightsInitConfig {
  connectionString: string
  disableCookiesUsage: boolean
  cookieCfg: { enabled: boolean }
  isStorageUseDisabled: boolean
  autoTrackPageVisitTime: boolean
  enableUnhandledPromiseRejectionTracking: boolean
  disableFetchTracking: boolean
  disableAjaxTracking: boolean
}

export interface AppInsightsLike {
  loadAppInsights(): void
  trackPageView(): void
  addTelemetryInitializer(initializer: (item: TelemetryEnvelope) => boolean | void): void
  getCookieMgr(): CookieManagerLike
  updateUserCookie(): void
  trackException(error: Error): void
}

export type AppInsightsFactory = (config: AppInsightsInitConfig) => AppInsightsLike

/** Where the page's uncaught errors and unhandled promise rejections are heard: `window`, or a fake in tests. */
export type ErrorSource = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>

/** Holds the page's uncaught errors until the SDK, which hooks them itself, has loaded. */
export interface EarlyErrors {
  /** Stops listening and returns what was heard, oldest first. */
  drain(): Error[]
}

export interface BrowserTelemetry {
  start(connectionString: string | null, initialConsent: TelemetryConsent | null): Promise<void>
  setConsent(consent: TelemetryConsent): void
}

/**
 * Listens for uncaught errors and unhandled promise rejections from now on, cheaply, so those
 * thrown before the lazily loaded SDK takes over can still be reported.
 */
export function listenForEarlyErrors(source: ErrorSource): EarlyErrors {
  const errors: Error[] = []
  const hold = (error: Error) => {
    if (errors.length < maxEarlyErrors) errors.push(error)
  }
  const onError = (event: Event) => {
    const { error, message } = event as ErrorEvent
    hold(error instanceof Error ? error : new Error(typeof message === 'string' && message ? message : 'Script error'))
  }
  const onRejection = (event: Event) => {
    const { reason } = event as PromiseRejectionEvent
    hold(reason instanceof Error ? reason : new Error(`Unhandled promise rejection: ${String(reason)}`))
  }
  source.addEventListener('error', onError)
  source.addEventListener('unhandledrejection', onRejection)
  return {
    drain() {
      source.removeEventListener('error', onError)
      source.removeEventListener('unhandledrejection', onRejection)
      return errors.splice(0)
    },
  }
}

/**
 * Loads the Application Insights browser SDK as its own chunk, so a page without telemetry
 * configured (local runs, tests) never downloads it and the main bundle starts without it.
 */
async function loadAppInsightsSdk(): Promise<AppInsightsFactory> {
  const appInsights = await import('@microsoft/applicationinsights-web')
  return (config) => wrapAppInsightsSdk(new appInsights.ApplicationInsights({ config: config as IConfiguration }))
}

/** Wraps the real Application Insights browser SDK behind our testable seam. */
function wrapAppInsightsSdk(sdk: ApplicationInsights): AppInsightsLike {
  return {
    loadAppInsights: () => sdk.loadAppInsights(),
    trackPageView: () => sdk.trackPageView(),
    trackException: (error) => sdk.trackException({ exception: error }),
    addTelemetryInitializer: (initializer) => {
      sdk.addTelemetryInitializer((item: ITelemetryItem) => initializer(item))
    },
    getCookieMgr: () => {
      const manager = sdk.getCookieMgr()
      return {
        setEnabled: (value) => manager.setEnabled(value),
        purge: (name) => manager.purge(name),
      }
    },
    updateUserCookie: () => {
      sdk.context.user.update(sdk.context.user.id)
    },
  }
}

/**
 * Manages browser Application Insights telemetry with cookieless-until-consent behavior (ADR-0036):
 * - Starts cookieless before a viewer answers or when declined, recording page views (with
 *   ingestion-time city/country), sessions and browser errors without persistent user IDs.
 * - Enables cookies only after Accept, giving unique and returning-viewer counts.
 * - Disables and purges App Insights cookies if consent is revoked in Display Settings.
 * The SDK loads only once a connection string arrives; errors heard by `earlyErrors` before then
 * are reported once it has, and dropped when telemetry is off.
 */
export function createBrowserTelemetry(
  loadSdk: () => Promise<AppInsightsFactory> = loadAppInsightsSdk,
  earlyErrors: EarlyErrors | null = null,
): BrowserTelemetry {
  let sdk: AppInsightsLike | null = null
  let started = false
  let consentOverride: TelemetryConsent | null = null
  let cookiesAllowed = false

  return {
    async start(connectionString, initialConsent) {
      if (started) return
      const trimmed = connectionString?.trim()
      if (!trimmed) {
        earlyErrors?.drain()
        return
      }
      started = true

      let createSdk: AppInsightsFactory
      try {
        createSdk = await loadSdk()
      } catch {
        // The chunk didn't download (offline, or a deploy replaced it): telemetry stays off.
        earlyErrors?.drain()
        return
      }

      const effectiveConsent = consentOverride ?? initialConsent
      cookiesAllowed = effectiveConsent === 'accepted'

      const instance = createSdk({
        connectionString: trimmed,
        disableCookiesUsage: !cookiesAllowed,
        cookieCfg: { enabled: cookiesAllowed },
        // Keep session state out of localStorage while cookieless so no tracking identifier persists.
        isStorageUseDisabled: !cookiesAllowed,
        autoTrackPageVisitTime: true,
        enableUnhandledPromiseRejectionTracking: true,
        // Map tiles and SignalR traffic are high-volume; keep browser telemetry to page views, sessions and errors.
        disableFetchTracking: true,
        disableAjaxTracking: true,
      })

      // From here the SDK hears errors itself, so stop holding them before it starts.
      const heldErrors = earlyErrors?.drain() ?? []
      instance.loadAppInsights()
      instance.addTelemetryInitializer((item) => {
        // Without consent, drop the ephemeral user id so App Insights' unique/returning-viewer counts
        // reflect only viewers who accepted cookies.
        if (!cookiesAllowed && item.tags && 'ai.user.id' in item.tags) {
          delete item.tags['ai.user.id']
        }
      })
      instance.trackPageView()
      for (const error of heldErrors) instance.trackException(error)
      sdk = instance
    },

    setConsent(consent) {
      const nextAllowed = consent === 'accepted'
      consentOverride = consent
      if (!sdk) {
        cookiesAllowed = nextAllowed
        return
      }
      if (nextAllowed && cookiesAllowed) return
      cookiesAllowed = nextAllowed

      const cookies = sdk.getCookieMgr()
      if (cookiesAllowed) {
        cookies.setEnabled(true)
        sdk.updateUserCookie()
      } else {
        cookies.setEnabled(false)
        for (const name of appInsightsCookies) cookies.purge(name)
      }
    },
  }
}

/** Reads the runtime Application Insights connection string from the server, failing silently if absent. */
export async function fetchTelemetryConfig(fetchFn: typeof fetch = fetch, signal?: AbortSignal): Promise<string | null> {
  try {
    const response = await fetchFn(telemetryConfigPath, { signal })
    if (!response.ok) return null
    const body = (await response.json()) as { connectionString?: unknown }
    return typeof body.connectionString === 'string' && body.connectionString.trim().length > 0
      ? body.connectionString.trim()
      : null
  } catch {
    return null
  }
}

// Listening starts as the app's modules load, before first render; the SDK loads after it.
const sharedTelemetry = createBrowserTelemetry(
  loadAppInsightsSdk,
  typeof window === 'undefined' ? null : listenForEarlyErrors(window),
)

/**
 * Starts browser telemetry once the server supplies a connection string, and keeps cookie usage
 * aligned with the viewer's consent choice.
 */
export function useBrowserTelemetry(consent: TelemetryConsent | null) {
  const initialConsent = useRef(consent)
  const mounted = useRef(false)

  useEffect(() => {
    const abort = new AbortController()
    void fetchTelemetryConfig(fetch, abort.signal).then((connectionString) => {
      if (!abort.signal.aborted) {
        void sharedTelemetry.start(connectionString, initialConsent.current)
      }
    })
    return () => abort.abort()
  }, [])

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    if (consent !== null) sharedTelemetry.setConsent(consent)
  }, [consent])
}
