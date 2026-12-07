import type { ApplicationInsights, IConfiguration } from '@microsoft/applicationinsights-web'
import { useEffect } from 'react'

const telemetryConfigPath = '/api/telemetry'
// Errors held while the SDK loads; a page throwing in a loop shouldn't fill memory.
const maxEarlyErrors = 20

export interface AppInsightsInitConfig {
  connectionString: string
  autoTrackPageVisitTime: boolean
  enableUnhandledPromiseRejectionTracking: boolean
  disableFetchTracking: boolean
  disableAjaxTracking: boolean
}

export interface AppInsightsLike {
  loadAppInsights(): void
  trackPageView(): void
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
  start(connectionString: string | null): Promise<void>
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
  }
}

/**
 * Manages browser Application Insights telemetry (ADR-0039): page views (with ingestion-time
 * city/country), sessions and browser errors, with the SDK's own cookies (`ai_user`, `ai_session`)
 * counting unique and returning viewers. The SDK loads only once a connection string arrives;
 * errors heard by `earlyErrors` before then are reported once it has, and dropped when telemetry is off.
 */
export function createBrowserTelemetry(
  loadSdk: () => Promise<AppInsightsFactory> = loadAppInsightsSdk,
  earlyErrors: EarlyErrors | null = null,
): BrowserTelemetry {
  let started = false

  return {
    async start(connectionString) {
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

      const instance = createSdk({
        connectionString: trimmed,
        autoTrackPageVisitTime: true,
        enableUnhandledPromiseRejectionTracking: true,
        // Map tiles and SignalR traffic are high-volume; keep browser telemetry to page views, sessions and errors.
        disableFetchTracking: true,
        disableAjaxTracking: true,
      })

      // From here the SDK hears errors itself, so stop holding them before it starts.
      const heldErrors = earlyErrors?.drain() ?? []
      instance.loadAppInsights()
      instance.trackPageView()
      for (const error of heldErrors) instance.trackException(error)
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

/** Starts browser telemetry once the server supplies a connection string. */
export function useBrowserTelemetry() {
  useEffect(() => {
    const abort = new AbortController()
    void fetchTelemetryConfig(fetch, abort.signal).then((connectionString) => {
      if (!abort.signal.aborted) void sharedTelemetry.start(connectionString)
    })
    return () => abort.abort()
  }, [])
}
