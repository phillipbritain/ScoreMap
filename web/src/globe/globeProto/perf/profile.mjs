// Profiles the production build: frame intervals, Chrome's per-category main-thread time, and
// JS self-time attributed per package via the source map, across idle, pan and zoom phases.
import { chromium } from 'playwright'
import { SourceMapConsumer } from 'source-map-js/source-map.js'
import { readFileSync, readdirSync } from 'node:fs'

const dist = process.argv[2]
const url = process.argv[3] ?? 'http://localhost:4799/'
const cpuSlow = Number(process.argv[4] ?? 1)
const viewport = { width: 1440, height: 900 }
const mapFile = readdirSync(`${dist}/assets`).find((f) => /^index-.*\.js\.map$/.test(f))
const consumer = new SourceMapConsumer(JSON.parse(readFileSync(`${dist}/assets/${mapFile}`, 'utf8')))

const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader=false'],
})
const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 })
await ctx.addInitScript(() => localStorage.setItem('scoremap.welcomeTour', JSON.stringify('finished')))
const page = await ctx.newPage()
const cdp = await ctx.newCDPSession(page)
await page.goto(url)
await page.waitForSelector('.score-card', { state: 'attached', timeout: 30000 })
await page.waitForTimeout(5000)
const gl = await page.evaluate(() => {
  const c = document.createElement('canvas').getContext('webgl2')
  const d = c.getExtension('WEBGL_debug_renderer_info')
  return d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown'
})
console.log('WebGL renderer:', gl, '| cards:', await page.locator('.score-card').count(), '| CPU slowdown', cpuSlow)
if (cpuSlow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuSlow })
await cdp.send('Performance.enable')
await cdp.send('Profiler.enable')
await cdp.send('Profiler.setSamplingInterval', { interval: 200 })

function bucket(source) {
  if (!source) return 'other'
  const m = source.match(/node_modules\/((@[^/]+\/)?[^/]+)/)
  if (m) return m[1]
  const proto = source.match(/src\/globe\/globeProto\/([^/]+)/)
  if (proto) return `app:globeProto/${proto[1].replace(/\.tsx?$/, '')}`
  const app = source.match(/src\/([^/]+)\/([^/]+)/)
  if (app) return app[1] === 'globe' ? `app:globe/${app[2].replace(/\.tsx?$/, '')}` : `app:${app[1]}`
  return 'app:' + source.split('/').pop()
}

async function phase(name, action) {
  const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
  await page.evaluate(() => {
    window.__frames = []
    let last = performance.now()
    const tick = (t) => { window.__frames.push(t - last); last = t; if (!window.__stop) requestAnimationFrame(tick) }
    window.__stop = false
    requestAnimationFrame(tick)
  })
  await cdp.send('Profiler.start')
  const t0 = Date.now()
  await action()
  const wall = (Date.now() - t0) / 1000
  const { profile } = await cdp.send('Profiler.stop')
  const frames = await page.evaluate(() => { window.__stop = true; return window.__frames.slice(2) })
  const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
  const d = (k) => ((m1[k] - m0[k]) * 1000) / wall // ms of that work per second of wall time

  // Self time per node, attributed by source map.
  const self = new Map()
  const dt = profile.timeDeltas
  const byId = new Map(profile.nodes.map((n) => [n.id, n]))
  for (let i = 0; i < profile.samples.length; i++) {
    const n = byId.get(profile.samples[i])
    const ms = (dt[i + 1] ?? 0) / 1000
    const cf = n.callFrame
    let key
    if (cf.url.includes('/assets/index-')) {
      const pos = consumer.originalPositionFor({ line: cf.lineNumber + 1, column: cf.columnNumber })
      key = bucket(pos.source)
    } else if (cf.url.includes('maplibre-gl-worker')) key = 'maplibre-gl(worker)'
    else if (cf.url) key = cf.url.split('/').pop().replace(/-[\w-]{8}\.js$/, '')
    else key = cf.functionName ? `(${cf.functionName})` : '(native)'
    self.set(key, (self.get(key) ?? 0) + ms)
  }
  // Inclusive: each sample charged to the nearest app module up its stack (what our code asks for, MapLibre calls included).
  const parent = new Map()
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
  const keyOf = new Map()
  const nodeKey = (n) => {
    if (keyOf.has(n.id)) return keyOf.get(n.id)
    const cf = n.callFrame
    let k = null
    if (cf.url.includes('/assets/index-')) { const b = bucket(consumer.originalPositionFor({ line: cf.lineNumber + 1, column: cf.columnNumber }).source); if (b.startsWith('app:')) k = b }
    keyOf.set(n.id, k); return k
  }
  const incl = new Map()
  for (let i = 0; i < profile.samples.length; i++) {
    let id = profile.samples[i], k = null
    const leaf = byId.get(id)
    if (leaf.callFrame.functionName === '(idle)' || leaf.callFrame.functionName === '(program)') continue
    while (id !== undefined && !k) { k = nodeKey(byId.get(id)); id = parent.get(id) }
    k ??= 'no app frame (MapLibre own loop, GC, etc.)'
    incl.set(k, (incl.get(k) ?? 0) + (dt[i + 1] ?? 0) / 1000)
  }
  console.log('Inclusive by nearest app module (ms per second):')
  for (const [k, v] of [...incl.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`  ${(v / wall).toFixed(1).padStart(6)}  ${k}`)
  const sorted = [...frames].sort((a, b) => a - b)
  const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]?.toFixed(1)
  const jank = frames.filter((f) => f > 25).length
  console.log(`\n== ${name} (${wall.toFixed(1)}s) ==`)
  console.log(`frames: ${frames.length} (${(frames.length / wall).toFixed(0)} fps)  p50 ${pct(0.5)}ms  p95 ${pct(0.95)}ms  p99 ${pct(0.99)}ms  max ${sorted.at(-1)?.toFixed(1)}ms  >25ms: ${jank}`)
  console.log(`main thread per second: task ${d('TaskDuration').toFixed(0)}ms | script ${d('ScriptDuration').toFixed(0)}ms | style ${d('RecalcStyleDuration').toFixed(0)}ms | layout ${d('LayoutDuration').toFixed(0)}ms`)
  const total = [...self.values()].reduce((a, b) => a + b, 0)
  console.log('JS profile self-time (ms per second of wall time):')
  for (const [k, v] of [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 22))
    console.log(`  ${(v / wall).toFixed(1).padStart(6)}  ${k}`)
  console.log(`  ${(total / wall).toFixed(1).padStart(6)}  TOTAL sampled`)
}

const cx = viewport.width / 2, cy = viewport.height / 2
await phase('idle (scores updating, animations)', () => page.waitForTimeout(6000))
await phase('pan (continuous drag)', async () => {
  for (let r = 0; r < 3; r++) {
    await page.mouse.move(cx - 300, cy)
    await page.mouse.down()
    for (let i = 0; i <= 60; i++) { await page.mouse.move(cx - 300 + i * 10, cy + Math.sin(i / 10) * 80); await page.waitForTimeout(16) }
    await page.mouse.up()
    await page.waitForTimeout(300)
  }
})
await phase('zoom (wheel in and out)', async () => {
  await page.mouse.move(cx, cy)
  for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, -60); await page.waitForTimeout(30) }
  for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, 60); await page.waitForTimeout(30) }
  await page.waitForTimeout(800)
})
await browser.close()
