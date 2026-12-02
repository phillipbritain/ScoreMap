import { describe, expect, it, vi } from 'vitest'
import {
  createBrowserTelemetry,
  fetchTelemetryConfig,
  listenForEarlyErrors,
  type AppInsightsFactory,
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
  exceptions: Error[]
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
      exceptions: [],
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
      trackException: (error) => {
        record.exceptions.push(error)
      },
    }
    created.push(record)
    return record.sdk
  }
  // Stands in for the lazily imported SDK chunk.
  const load = vi.fn(async (): Promise<AppInsightsFactory> => factory)
  return { load, created }
}

/** An uncaught error as `window` dispatches it. */
function errorEvent(error: unknown, message = ''): Event {
  return Object.assign(new Event('error'), { error, message })
}

/** An unhandled promise rejection as `window` dispatches it. */
function rejectionEvent(reason: unknown): Event {
  return Object.assign(new Event('unhandledrejection'), { reason })
}

const fakeConnectionString =
  'InstrumentationKey=00000000-0000-0000-0000-000000000000;IngestionEndpoint=https://eastus2-0.in.applicationinsights.azure.com/'

describe('browserTelemetry', () => {
  it('does not download the SDK when the connection string is absent or blank', async () => {
    const { load, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(load)

    await telemetry.start(null, null)
    await telemetry.start('   ', 'accepted')

    expect(load).not.toHaveBeenCalled()
    expect(created).toHaveLength(0)
  })

  it('starts cookieless and records a page view before the viewer answers', async () => {
    const { load, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(load)

    await telemetry.start(fakeConnectionString, null)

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

  it('strips persistent user IDs while cookieless so only accepted viewers count as unique or returning', async () => {
    const { load, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(load)
    await telemetry.start(fakeConnectionString, null)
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

  it('starts with cookies enabled when the viewer already accepted on this device', async () => {
    const { load, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(load)

    await telemetry.start(fakeConnectionString, 'accepted')

    const instance = created[0]!
    expect(instance.config.disableCookiesUsage).toBe(false)
    expect(instance.config.cookieCfg?.enabled).toBe(true)
    expect(instance.config.isStorageUseDisabled).toBe(false)
    expect(instance.cookiesEnabled).toBe(true)
  })

  it('enables cookies and writes the user cookie on Accept, and disables and purges cookies on Decline', async () => {
    const { load, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(load)
    await telemetry.start(fakeConnectionString, null)
    const instance = created[0]!

    telemetry.setConsent('accepted')
    expect(instance.cookiesEnabled).toBe(true)
    expect(instance.userUpdates).toHaveLength(1)

    telemetry.setConsent('declined')
    expect(instance.cookiesEnabled).toBe(false)
    expect(instance.purgedCookies).toEqual(['ai_user', 'ai_session'])
  })

  it('applies a consent change made before start finishes', async () => {
    const { load, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(load)

    telemetry.setConsent('accepted')
    await telemetry.start(fakeConnectionString, null)

    const instance = created[0]!
    expect(instance.config.disableCookiesUsage).toBe(false)
    expect(instance.config.cookieCfg?.enabled).toBe(true)
  })

  it('ignores repeated start calls so StrictMode does not double-count page views', async () => {
    const { load, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(load)

    await telemetry.start(fakeConnectionString, null)
    await telemetry.start(fakeConnectionString, null)

    expect(created).toHaveLength(1)
    expect(created[0]!.pageViews).toBe(1)
  })

  it('downloads the SDK once when start is called again while it is still loading', async () => {
    const { load, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(load)

    await Promise.all([telemetry.start(fakeConnectionString, null), telemetry.start(fakeConnectionString, null)])

    expect(load).toHaveBeenCalledTimes(1)
    expect(created).toHaveLength(1)
    expect(created[0]!.pageViews).toBe(1)
  })

  it('applies a consent change made while the SDK is downloading', async () => {
    const { load, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(load)

    const starting = telemetry.start(fakeConnectionString, null)
    telemetry.setConsent('accepted')
    await starting

    expect(created[0]!.config.disableCookiesUsage).toBe(false)
    expect(created[0]!.config.cookieCfg.enabled).toBe(true)
  })

  it('stays off, without throwing, when the SDK fails to download', async () => {
    const page = new EventTarget()
    const telemetry = createBrowserTelemetry(
      vi.fn().mockRejectedValue(new TypeError('Failed to fetch dynamically imported module')),
      listenForEarlyErrors(page),
    )

    await expect(telemetry.start(fakeConnectionString, null)).resolves.toBeUndefined()
    expect(() => telemetry.setConsent('declined')).not.toThrow()
  })

  it('reports the errors thrown before the SDK loaded, then leaves later ones to the SDK', async () => {
    const { load, created } = makeFakeSdkFactory()
    const page = new EventTarget()
    const telemetry = createBrowserTelemetry(load, listenForEarlyErrors(page))
    const thrown = new Error('boom before load')
    const rejected = new Error('rejected before load')

    page.dispatchEvent(errorEvent(thrown))
    page.dispatchEvent(rejectionEvent(rejected))
    page.dispatchEvent(rejectionEvent('not an error'))
    await telemetry.start(fakeConnectionString, null)
    page.dispatchEvent(errorEvent(new Error('after load')))

    const reported = created[0]!.exceptions
    expect(reported.slice(0, 2)).toEqual([thrown, rejected])
    expect(reported[2]?.message).toContain('not an error')
    expect(reported).toHaveLength(3)
  })
})

describe('listenForEarlyErrors', () => {
  it('names a cross-origin script error by its message when the error object is missing', () => {
    const page = new EventTarget()
    const early = listenForEarlyErrors(page)

    page.dispatchEvent(errorEvent(null, 'Script error.'))

    expect(early.drain().map((error) => error.message)).toEqual(['Script error.'])
  })

  it('holds at most 20 errors so a page throwing in a loop does not fill memory', () => {
    const page = new EventTarget()
    const early = listenForEarlyErrors(page)

    for (let i = 0; i < 50; i++) page.dispatchEvent(errorEvent(new Error(`error ${i}`)))

    const held = early.drain()
    expect(held).toHaveLength(20)
    expect(held[0]!.message).toBe('error 0')
  })

  it('stops listening once drained', () => {
    const page = new EventTarget()
    const early = listenForEarlyErrors(page)

    early.drain()
    page.dispatchEvent(errorEvent(new Error('late')))

    expect(early.drain()).toEqual([])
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
