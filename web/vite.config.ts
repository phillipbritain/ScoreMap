/// <reference types="vitest/config" />
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'
import { playwright } from '@vitest/browser-playwright'
import type { CDPSession } from 'playwright'
import type { BrowserCommand, BrowserConfigOptions } from 'vitest/node'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// The server's URL, which Aspire passes to Vite on a local run (ADR-0013); a bare `npm run dev`
// has none, so nothing reaches the server.
const server = process.env.SERVER_HTTPS || process.env.SERVER_HTTP

// Tests that need a real browser, with WebGL for the globe (ADR-0008).
const browserTests = '{src,scripts}/**/*.browser.test.ts'
// Of those, the globe's own, run on both renderers until the switch (ADR-0042).
const globeBrowserTests = 'src/globe/*.browser.test.ts'

// Prebundle React together so the first browser run uses one hooks dispatcher.
const browserDeps = { include: ['react', 'react-dom/client', 'react/jsx-runtime'] }

/** Turns the device's reduce motion setting on or off for the test page (see motion.browser.test.ts). */
const reduceMotion: BrowserCommand<[reduce: boolean]> = async ({ page }, reduce) => {
  await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' })
}

/**
 * Sets the device pixel ratio the test page sees, as a window moved to another screen would, or puts
 * back the real one (see globeRenderer.browser.test.ts).
 */
const devicePixelRatio: BrowserCommand<[ratio: number | null]> = async ({ page }, ratio) => {
  // Kept open: the override lasts only as long as the session that set it.
  let cdp = pixelRatioSessions.get(page)
  if (!cdp) pixelRatioSessions.set(page, (cdp = await page.context().newCDPSession(page)))
  if (ratio === null) await cdp.send('Emulation.clearDeviceMetricsOverride')
  else await cdp.send('Emulation.setDeviceMetricsOverride', { width: 0, height: 0, deviceScaleFactor: ratio, mobile: false })
}
const pixelRatioSessions = new WeakMap<object, CDPSession>()

/** Where CARD_TRACE says to save a captured card trace, if anywhere (see captureCardTrace.browser.test.ts). */
const cardTracePath: BrowserCommand<[]> = async () => process.env.CARD_TRACE || null

/** Saves a captured card trace to CARD_TRACE, which may be outside the project, as a scratch file should be. */
const saveCardTrace: BrowserCommand<[json: string]> = async (_, json) => {
  await writeFile(process.env.CARD_TRACE!, json)
}

/** The built files worth compressing: text, and the globe's mesh files (see src/globe/renderer/meshes.ts), not images or fonts, which are compressed already. */
const compressible = /\.(js|css|json|svg|webmanifest|txt|bin)$/

/**
 * Writes a Brotli (.br) and a gzip (.gz) copy beside each text file the build makes, once, at the
 * highest levels, so the server sends a compressed file without compressing it per request.
 * Not index.html: the server fills that in per request.
 */
function precompress(): Plugin {
  const brotli = promisify(brotliCompress)
  const gzipped = promisify(gzip)
  return {
    name: 'scoremap-precompress',
    apply: 'build',
    async writeBundle({ dir }) {
      if (!dir) return
      const files = (await readdir(dir, { recursive: true })).filter((file) => compressible.test(file))
      await Promise.all(
        files.map(async (file) => {
          const path = join(dir, file)
          const content = await readFile(path)
          await Promise.all([
            writeFile(`${path}.br`, await brotli(content, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } })),
            writeFile(`${path}.gz`, await gzipped(content, { level: 9 })),
          ])
        }),
      )
    },
  }
}

/** Headless Chromium, for the browser tests: a new one for each project, as Vitest names its instances in place. */
const browser = (): BrowserConfigOptions => ({
  enabled: true,
  provider: playwright(),
  headless: true,
  // Room for the tests' 800 × 600 globe.
  viewport: { width: 1024, height: 768 },
  instances: [{ browser: 'chromium' }],
  commands: { reduceMotion, devicePixelRatio, cardTracePath, saveCardTrace },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), precompress()],
  server: {
    // Vite answers only host names it knows; this adds a machine's Tailscale name (MagicDNS), so
    // another device on the tailnet can open the app by name (scripts/run-addresses.sh).
    allowedHosts: ['.ts.net'],
    // changeOrigin: the server's own host name, not the browser's, so its HTTPS certificate
    // (for localhost) matches when the app is opened by another name, such as a Tailscale one.
    proxy: {
      '/hubs': { target: server, ws: true, changeOrigin: true },
      '/api': { target: server, changeOrigin: true },
    },
  },
  test: {
    projects: [
      // `npm test`: everything else, quickly, in Node.
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          css: { include: [/tokens\.css/] },
          exclude: [browserTests, '**/node_modules/**'],
        },
      },
      // `npm run test:browser`: globe and keyboard interactions, in headless Chromium.
      {
        extends: true,
        optimizeDeps: browserDeps,
        test: { name: 'browser', include: [browserTests], browser: browser() },
      },
      // `npm run test:browser` too: the globe's own tests again, on our renderer (ADR-0042) where the
      // run above has MapLibre's, until the switch drops MapLibre's (see rendererChoice). Run after
      // it, in a Vitest run of its own (package.json): the browser tests' timings don't allow for two
      // browsers starting at once.
      {
        extends: true,
        optimizeDeps: browserDeps,
        define: { 'import.meta.env.GLOBE_RENDERER_TESTS': JSON.stringify('1') },
        test: { name: 'browser-our-renderer', include: [globeBrowserTests], browser: browser() },
      },
    ],
  },
})
