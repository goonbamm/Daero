import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { cpus } from 'node:os'
import { basename } from 'node:path'
import { chromium } from 'playwright'

export const arms = ['control', 'candidate']
export const viewports = [
  { width: 360, height: 820 },
  { width: 390, height: 844 },
  { width: 1280, height: 880 },
]
export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
function fingerprint(file, bytes) {
  const html = bytes.toString()
  const head = html.split('</head>', 1)[0]
  assert(head.includes('data-static'), 'Expected Daero standalone HTML')
  const pattern = /<style\b[^>]*>([\s\S]*?)<\/style>/g
  const css = [...head.matchAll(pattern)].map((m) => m[1])
  const widgets = css.filter((s) => s.includes('.genlet .widget.program'))
  const header = html.match(/<header\b[^>]*>[\s\S]*?<\/header>/)
  assert(header && widgets.length === 1, 'Missing official header or widget stylesheet')
  return {
    file: basename(file),
    bytes: bytes.length,
    sha256: sha(bytes),
    head: sha(head.replace(pattern, '').replace(/>\s+</g, '><').trim()),
    header: sha(header[0]),
    widgets: sha(widgets[0]),
    css: sha(JSON.stringify(head.match(pattern))),
  }
}

// As in flow/browser.mjs, serve only the active document on loopback. This
// avoids copying several MB through the automation protocol inside load time.
export async function withBrowser(files, scripts, run, labels = arms) {
  assert(labels.length >= 2 && labels.length === files.length)
  assert.equal(new Set(labels).size, labels.length)
  const bytes = files.map((file) => readFileSync(file))
  const prints = files.map((file, i) => fingerprint(file, bytes[i]))
  for (const other of prints.slice(1))
    for (const key of ['head', 'header', 'widgets'])
      assert.equal(other[key], prints[0][key], 'Standalone builds differ in ' + key)
  const meta = {
    ...Object.fromEntries(labels.map((label, i) => [label, prints[i]])),
    cssEqual: prints.every((p) => p.css === prints[0].css),
    scripts: Object.fromEntries(
      ['browser.mjs', ...scripts].map((s) => [s, sha(readFileSync(new URL(s, import.meta.url)))])
    ),
    playwright: createRequire(import.meta.url)('playwright/package.json').version,
    node: process.version,
    cpu: cpus()[0].model,
    viewports,
    started: new Date().toISOString(),
  }
  let active,
    browser,
    serial = 0
  const server = createServer((req, res) => {
    if (!active || req.method !== 'GET' || req.url !== active.path) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(active.html)
    active = null
  })
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const origin = 'http://127.0.0.1:' + server.address().port
    const executablePath = process.env.CHROMIUM_PATH || '/usr/bin/chromium'
    browser = await chromium.launch({ executablePath, args: ['--disable-gpu'] })
    meta.browser = browser.version()
    await run(meta, async (row, action, timeout) => {
      assert(labels.includes(row.arm), 'Unknown arm')
      active = { path: '/visit-' + ++serial, html: bytes[labels.indexOf(row.arm)] }
      await visit(browser, origin + active.path, row, action, timeout)
    })
  } finally {
    server.close()
    await browser?.close()
  }
}

// One fresh browser context per observation, one shared Chromium process.
async function visit(browser, url, row, run, timeout = 15000) {
  const { width, height } = row
  row.errors = []
  row.requests = []
  row.load = null
  const error = (e) => row.errors.push(String(e?.message ?? e).replaceAll(url, '[document]'))
  let context, timer
  try {
    context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      locale: 'ko-KR',
      timezoneId: 'Asia/Seoul',
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    const page = await context.newPage()
    page.setDefaultTimeout(3500)
    page.on('pageerror', error)
    page.on('crash', () => error('Page crashed'))
    page.on('console', (msg) => {
      if (msg.type() === 'error') error(msg.text())
    })
    context.on('request', (req) => {
      row.requests.push([req.method(), req.resourceType(), new URL(req.url()).protocol])
    })
    context.on('requestfailed', (req) => error(req.failure()?.errorText || 'Request failed'))
    await context.route('**/*', (r) => {
      if (r.request().isNavigationRequest() && r.request().url() === url) return r.continue()
      error('Blocked ' + r.request().resourceType())
      return r.abort()
    })
    await context.routeWebSocket('**/*', (ws) => {
      error('Blocked websocket')
      return ws.close()
    })
    const start = performance.now()
    const response = await page.goto(url, { waitUntil: 'load', timeout: 15000 })
    row.load = performance.now() - start
    row.statusCode = response?.status()
    assert.equal(row.statusCode, 200, 'Document navigation failed')
    await context.setOffline(true)
    async function observe() {
      row.loadEvent = await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        return performance.getEntriesByType('navigation')[0].loadEventEnd
      })
      assert.equal(row.requests.length, 1, 'Expected only a standalone document')
      await run(page)
    }
    await Promise.race([
      observe(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Visit timeout')), timeout)
      }),
    ])
  } catch (e) {
    error(e)
  } finally {
    clearTimeout(timer)
    await context?.close().catch(error)
  }
}
