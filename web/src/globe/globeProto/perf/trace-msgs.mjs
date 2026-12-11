// Traces a pan and sums the browser's rendering phases on the main thread (renderer) per second.
import { chromium } from 'playwright'
const [url, slow = '4'] = process.argv.slice(2)
const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
await ctx.addInitScript(() => {
  window.__msgs = {}
  const post = Worker.prototype.postMessage
  Worker.prototype.postMessage = function (data, ...rest) {
    if (window.__count) {
      const k = (data?.type ?? '?') + (data?.data?.source ? ' ' + data.data.source : data?.data?.sourceId ? ' ' + data.data.sourceId : '')
      window.__msgs[k] = (window.__msgs[k] ?? 0) + 1
    }
    return post.call(this, data, ...rest)
  }
})
await ctx.addInitScript(() => localStorage.setItem('scoremap.welcomeTour', JSON.stringify('finished')))
const page = await ctx.newPage()
const cdp = await ctx.newCDPSession(page)
await page.goto(url)
await page.waitForSelector('.score-card', { state: 'attached', timeout: 30000 })
await page.waitForTimeout(5000)
await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(slow) })
const events = []
cdp.on('Tracing.dataCollected', (d) => events.push(...d.value))
const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r))
await page.evaluate(() => { window.__count = true })
await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,blink,cc,gpu,v8', transferMode: 'ReportEvents' })
const t0 = Date.now()
const cx = 720, cy = 450
for (let r = 0; r < 2; r++) {
  await page.mouse.move(cx - 300, cy); await page.mouse.down()
  for (let i = 0; i <= 60; i++) { await page.mouse.move(cx - 300 + i * 10, cy + Math.sin(i / 10) * 80); await page.waitForTimeout(16) }
  await page.mouse.up(); await page.waitForTimeout(200)
}
const wall = (Date.now() - t0) / 1000
await cdp.send('Tracing.end'); await done
// Find the renderer main thread: the one with the most FunctionCall events.
const byThread = {}
for (const e of events) if (e.name === 'FunctionCall' || e.name === 'UpdateLayoutTree') byThread[`${e.pid}:${e.tid}`] = (byThread[`${e.pid}:${e.tid}`] ?? 0) + 1
const main = Object.entries(byThread).sort((a, b) => b[1] - a[1])[0][0]
const names = ['UpdateLayoutTree', 'Layout', 'PrePaint', 'Paint', 'Layerize', 'Commit', 'UpdateLayer', 'HitTest', 'FunctionCall', 'EvaluateScript', 'TimerFire', 'FireAnimationFrame', 'GPUTask', 'ParseHTML', 'MajorGC', 'MinorGC', 'RunTask', 'ThreadControllerImpl::RunTask', 'Animation', 'ScheduleStyleRecalculation', 'RecalculateStyles', 'CompositeLayers', 'IntersectionObserverController::computeIntersections', 'ResizeObserverController::BroadcastObservations', 'ProxyMain::BeginMainFrame', 'LocalFrameView::RunPostLifecycleSteps', 'LocalFrameView::UpdateAllLifecyclePhases', 'PaintArtifactCompositor::Update']
const sum = {}, count = {}, elements = []
for (const e of events) {
  if (`${e.pid}:${e.tid}` !== main || e.ph !== 'X' || !e.dur) continue
  sum[e.name] = (sum[e.name] ?? 0) + e.dur / 1000
  count[e.name] = (count[e.name] ?? 0) + 1
  if (e.name === 'UpdateLayoutTree' && e.args?.elementCount) elements.push(e.args.elementCount)
}
console.log(`wall ${wall.toFixed(1)}s, CPU ${slow}x; renderer main thread, ms per second (count):`)
for (const [k, v] of Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`  ${(v / wall).toFixed(1).padStart(7)}  ${k} (${count[k]})`)
if (elements.length) console.log('UpdateLayoutTree elementCount: median', elements.sort((a, b) => a - b)[elements.length >> 1], 'max', elements.at(-1))
console.log('to worker:', JSON.stringify(await page.evaluate(() => window.__msgs), null, 1))
console.log('DOM elements:', await page.evaluate(() => document.querySelectorAll('*').length))
await browser.close()
