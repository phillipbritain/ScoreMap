// Loads the page on our renderer in a dev run, with the CPU slowed from the start, and prints how long
// each mesh file took to read and each fill and line layer's buffers to make, on the main thread
// (GlobeRenderer.meshTimes).
import { chromium } from 'playwright'
const [url, slow = '4', runs = '3'] = process.argv.slice(2)
const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (let run = 0; run < Number(runs); run++) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  await ctx.addInitScript(() => localStorage.setItem('scoremap.welcomeTour', JSON.stringify('finished')))
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(slow) })
  await page.goto(url)
  await page.waitForSelector('.score-card', { state: 'attached', timeout: 60000 })
  // State lines arrive once the globe is ready.
  await page.waitForFunction(() => 'state-lines file' in (window.scoremap?.map?.meshTimes?.() ?? {}) && 'state-lines' in window.scoremap.map.meshTimes(), null, { timeout: 60000 })
  const ms = await page.evaluate(() => window.scoremap.map.meshTimes())
  const total = Object.values(ms).reduce((a, b) => a + b, 0)
  console.log(`CPU ${slow}x, run ${run + 1}: ${total} ms`, JSON.stringify(ms))
  await ctx.close()
}
await browser.close()
