import { describe, expect, it, vi } from 'vitest'
import {
  createBrowserTelemetry,
  fetchTelemetryConfig,
  listenForEarlyErrors,
  type AppInsightsFactory,
  type AppInsightsInitConfig,
  type AppInsightsLike,
} from './browserTelemetry'

interface FakeSdk {
  config: AppInsightsInitConfig
  loaded: boolean
  pageViews: number
  exceptions: Error[]
  sdk: AppInsightsLike
}

function makeFakeSdkFactory() {
  const created: FakeSdk[] = []
  const factory = (config: AppInsightsInitConfig): AppInsightsLike => {
    const record: FakeSdk = {
      config,
      loaded: false,
      pageViews: 0,
      exceptions: [],
      sdk: null as unknown as AppInsightsLike,
    }
    record.sdk = {
      loadAppInsights: () => {
        record.loaded = true
      },
      trackPageView: () => {
        record.pageViews += 1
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

    await telemetry.start(null)
    await telemetry.start('   ')

    expect(load).not.toHaveBeenCalled()
    expect(created).toHaveLength(0)
  })

  it('loads the SDK and records a page view, leaving out fetch and AJAX calls', async () => {
    const { load, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(load)

    await telemetry.start(fakeConnectionString)

    expect(created).toHaveLength(1)
    const instance = created[0]!
    expect(instance.loaded).toBe(true)
    expect(instance.pageViews).toBe(1)
    expect(instance.config.connectionString).toBe(fakeConnectionString)
    expect(instance.config.autoTrackPageVisitTime).toBe(true)
    expect(instance.config.enableUnhandledPromiseRejectionTracking).toBe(true)
    expect(instance.config.disableFetchTracking).toBe(true)
    expect(instance.config.disableAjaxTracking).toBe(true)
  })

  it('ignores repeated start calls so StrictMode does not double-count page views', async () => {
    const { load, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(load)

    await telemetry.start(fakeConnectionString)
    await telemetry.start(fakeConnectionString)

    expect(created).toHaveLength(1)
    expect(created[0]!.pageViews).toBe(1)
  })

  it('downloads the SDK once when start is called again while it is still loading', async () => {
    const { load, created } = makeFakeSdkFactory()
    const telemetry = createBrowserTelemetry(load)

    await Promise.all([telemetry.start(fakeConnectionString), telemetry.start(fakeConnectionString)])

    expect(load).toHaveBeenCalledTimes(1)
    expect(created).toHaveLength(1)
    expect(created[0]!.pageViews).toBe(1)
  })

  it('stays off, without throwing, when the SDK fails to download', async () => {
    const page = new EventTarget()
    const telemetry = createBrowserTelemetry(
      vi.fn().mockRejectedValue(new TypeError('Failed to fetch dynamically imported module')),
      listenForEarlyErrors(page),
    )

    await expect(telemetry.start(fakeConnectionString)).resolves.toBeUndefined()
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
    await telemetry.start(fakeConnectionString)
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
