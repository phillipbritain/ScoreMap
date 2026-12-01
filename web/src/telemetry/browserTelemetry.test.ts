import { describe, expect, it, vi } from 'vitest'
import {
  createBrowserTelemetry,
  fetchTelemetryConfig,
  type AppInsightsInitConfig,
  type AppInsightsLike,
  type TelemetryEnvelope,
} from './browserTelemetry'

interface FakeSdk {
  config: AppInsightsInitConfig
  loaded: boolean
  pageViews: number
  cookiesEnabled: boolean
  purgedCookies: string[]
  userUpdates: Array<string | undefined>
  initializers: Array<(item: TelemetryEnvelope) => boolean | void>
  emit: (item: TelemetryEnvelope) => void
  sdk: AppInsightsLike
}

function makeFakeSdkFactory() {
  const created: FakeSdk[] = []
  const factory = (config: AppInsightsInitConfig): AppInsightsLike => {
    const record: FakeSdk = {
      config,
      loaded: false,
      pageViews: 0,
      cookiesEnabled: config.cookieCfg?.enabled ?? !config.disableCookiesUsage,
      purgedCookies: [],
      userUpdates: [],
      initializers: [],
      emit(item) {
        for (const init of this.initializers) init(item)
      },
      sdk: null as unknown as AppInsightsLike,
    }
    record.sdk = {
      loadAppInsights: () => {
        record.loaded = true
      },
      trackPageView: () => {
        record.pageViews += 1
      },
      addTelemetryInitializer: (initializer) => {
        record.initializers.push(initializer)
      },
      getCookieMgr: () => ({
        setEnabled: (enabled: boolean) => {
          record.cookiesEnabled = enabled
        },
        purge: (name: string) => {
          record.purgedCookies.push(name)
        },
      }),
      updateUserCookie: () => {
        record.userUpdates.push('updated')
      },
    }
    created.push(record)
    return record.sdk
  }
  return { factory, created }
}

const fakeConnectionString =
  'InstrumentationKey=00000000-0000-0000-0000-000000000000;IngestionEndpoint=https://eastus2-0.in.applicationinsights.azure.com/'

describe('browserTelemetry', () => {
  it('does nothing when the connection string is absent or blank', () => {
    const { factory, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(factory)

    telemetry.start(null, null)
    telemetry.start('   ', 'accepted')

    expect(created).toHaveLength(0)
  })

  it('starts cookieless and records a page view before the viewer answers', () => {
    const { factory, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(factory)

    telemetry.start(fakeConnectionString, null)

    expect(created).toHaveLength(1)
    const instance = created[0]!
    expect(instance.loaded).toBe(true)
    expect(instance.pageViews).toBe(1)
    expect(instance.config.connectionString).toBe(fakeConnectionString)
    expect(instance.config.disableCookiesUsage).toBe(true)
    expect(instance.config.cookieCfg?.enabled).toBe(false)
    expect(instance.config.isStorageUseDisabled).toBe(true)
    expect(instance.config.autoTrackPageVisitTime).toBe(true)
    expect(instance.config.enableUnhandledPromiseRejectionTracking).toBe(true)
    expect(instance.config.disableFetchTracking).toBe(true)
    expect(instance.config.disableAjaxTracking).toBe(true)
  })

  it('strips persistent user IDs while cookieless so only accepted viewers count as unique or returning', () => {
    const { factory, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(factory)
    telemetry.start(fakeConnectionString, null)
    const instance = created[0]!

    const cookielessItem: TelemetryEnvelope = { tags: { 'ai.user.id': 'ephemeral-1', 'ai.session.id': 'sess-1' } }
    instance.emit(cookielessItem)
    expect(cookielessItem.tags?.['ai.user.id']).toBeUndefined()
    expect(cookielessItem.tags?.['ai.session.id']).toBe('sess-1')

    telemetry.setConsent('accepted')
    const acceptedItem: TelemetryEnvelope = { tags: { 'ai.user.id': 'cookie-user-1', 'ai.session.id': 'sess-1' } }
    instance.emit(acceptedItem)
    expect(acceptedItem.tags?.['ai.user.id']).toBe('cookie-user-1')
  })

  it('starts with cookies enabled when the viewer already accepted on this device', () => {
    const { factory, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(factory)

    telemetry.start(fakeConnectionString, 'accepted')

    const instance = created[0]!
    expect(instance.config.disableCookiesUsage).toBe(false)
    expect(instance.config.cookieCfg?.enabled).toBe(true)
    expect(instance.config.isStorageUseDisabled).toBe(false)
    expect(instance.cookiesEnabled).toBe(true)
  })

  it('enables cookies and writes the user cookie on Accept, and disables and purges cookies on Decline', () => {
    const { factory, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(factory)
    telemetry.start(fakeConnectionString, null)
    const instance = created[0]!

    telemetry.setConsent('accepted')
    expect(instance.cookiesEnabled).toBe(true)
    expect(instance.userUpdates).toHaveLength(1)

    telemetry.setConsent('declined')
    expect(instance.cookiesEnabled).toBe(false)
    expect(instance.purgedCookies).toEqual(['ai_user', 'ai_session'])
  })

  it('applies a consent change made before start finishes', () => {
    const { factory, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(factory)

    telemetry.setConsent('accepted')
    telemetry.start(fakeConnectionString, null)

    const instance = created[0]!
    expect(instance.config.disableCookiesUsage).toBe(false)
    expect(instance.config.cookieCfg?.enabled).toBe(true)
  })

  it('ignores repeated start calls so StrictMode does not double-count page views', () => {
    const { factory, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(factory)

    telemetry.start(fakeConnectionString, null)
    telemetry.start(fakeConnectionString, null)

    expect(created).toHaveLength(1)
    expect(created[0]!.pageViews).toBe(1)
  })
})

describe('fetchTelemetryConfig', () => {
  it('returns the connection string from /api/telemetry', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ connectionString: fakeConnectionString }), { status: 200 }),
    )

    expect(await fetchTelemetryConfig(fetchFn)).toBe(fakeConnectionString)
    expect(fetchFn).toHaveBeenCalledWith('/api/telemetry', expect.anything())
  })

  it('returns null when unconfigured, on HTTP error, on network failure, or on malformed JSON', async () => {
    expect(
      await fetchTelemetryConfig(vi.fn().mockResolvedValue(new Response(JSON.stringify({ connectionString: null }), { status: 200 }))),
    ).toBeNull()
    expect(
      await fetchTelemetryConfig(vi.fn().mockResolvedValue(new Response('oops', { status: 500 }))),
    ).toBeNull()
    expect(
      await fetchTelemetryConfig(vi.fn().mockRejectedValue(new Error('offline'))),
    ).toBeNull()
    expect(
      await fetchTelemetryConfig(vi.fn().mockResolvedValue(new Response('{bad', { status: 200 }))),
    ).toBeNull()
  })
})
