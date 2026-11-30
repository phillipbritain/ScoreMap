import { ApplicationInsights, type IConfiguration, type ITelemetryItem } from '@microsoft/applicationinsights-web'
import { useEffect, useRef } from 'react'
import type { TelemetryConsent } from './telemetryConsent'

const telemetryConfigPath = '/api/telemetry'
const appInsightsCookies = ['ai_user', 'ai_session'] as const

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
}

export interface BrowserTelemetry {
  start(connectionString: string | null, initialConsent: TelemetryConsent | null): void
  setConsent(consent: TelemetryConsent): void
}

/** Wraps the real Application Insights browser SDK behind our testable seam. */
function createAppInsightsSdk(config: AppInsightsInitConfig): AppInsightsLike {
  const sdk = new ApplicationInsights({ config: config as IConfiguration })
  return {
    loadAppInsights: () => sdk.loadAppInsights(),
    trackPageView: () => sdk.trackPageView(),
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
 * Manages browser Application Insights telemetry with cookieless-until-consent behavior (ADR-0034):
 * - Starts cookieless before a viewer answers or when declined, recording page views (with
 *   ingestion-time city/country), sessions and browser errors without persistent user IDs.
 * - Enables cookies only after Accept, giving unique and returning-viewer counts.
 * - Disables and purges App Insights cookies if consent is revoked in Display Settings.
 */
export function createBrowserTelemetry(
  createSdk: (config: AppInsightsInitConfig) => AppInsightsLike = createAppInsightsSdk,
): BrowserTelemetry {
  let sdk: AppInsightsLike | null = null
  let consentOverride: TelemetryConsent | null = null
  let cookiesAllowed = false

  return {
    start(connectionString, initialConsent) {
      if (sdk) return
      const trimmed = connectionString?.trim()
      if (!trimmed) return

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

      instance.loadAppInsights()
      instance.addTelemetryInitializer((item) => {
        // Without consent, drop the ephemeral user id so App Insights' unique/returning-viewer counts
        // reflect only viewers who accepted cookies.
        if (!cookiesAllowed && item.tags && 'ai.user.id' in item.tags) {
          delete item.tags['ai.user.id']
        }
      })
      instance.trackPageView()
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

const sharedTelemetry = createBrowserTelemetry()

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
        sharedTelemetry.start(connectionString, initialConsent.current)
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
