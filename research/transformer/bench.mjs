// Run the three standalone releases as given. Only the goal text enters the UI.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { chromium } from 'playwright'

const [base, gru, transformer, goalsFile, out] = process.argv.slice(2)
if (!out)
  throw Error('Usage: node bench.mjs base.html gru.html transformer.html goals.json runs.jsonl')
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const html = [base, gru, transformer].map((path) => readFileSync(path))
const raw = readFileSync(goalsFile)
const prompts = JSON.parse(raw)
assert(Array.isArray(prompts) && prompts.length > 0)
assert.equal(new Set(prompts.map((p) => p.id)).size, prompts.length)
for (const { id, text } of prompts) {
  assert((typeof id === 'string' && id.length > 0) || Number.isInteger(id))
  assert(typeof text === 'string' && text.trim())
}
const desktop = { width: 1280, height: 880 },
  mobile = { width: 360, height: 820 }
const css = html.map((bytes) => {
  const head = bytes.toString().split('</head>')[0]
  assert(head.includes('data-static'), 'Use standalone builds')
  const styles = head.match(/<style\b[^>]*>[\s\S]*?<\/style>/g)
  assert(styles?.length, 'No inline styles')
  return hash(JSON.stringify(styles))
})
assert.equal(new Set(css).size, 1, 'Stylesheets differ')

// A new, uncached document per observation without serializing megabytes
// of HTML through the browser automation protocol. No app server or model API.
let active, path
const server = createServer((req, res) => {
  if (req.method !== 'GET' || req.url !== path) {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(active)
})

async function submit(text) {
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
  await document.fonts.ready
  await frame()
  await frame()
  const input = document.querySelector('#text')
  input.value = text
  const start = performance.now()
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.form.requestSubmit()
  const sync = performance.now() - start
  await frame()
  await frame()
  const ms = performance.now() - start

  // No inspector click or forced layout before the second-frame measurement.
  const screen = document.querySelector('#surface').innerText
  const msg = document.querySelector('#message')
  const message = msg.hidden ? '' : msg.innerText
  const route = document.querySelector('#route')
  const label = route.hidden ? '' : route.innerText
  const wideOverflow = document.documentElement.scrollWidth > innerWidth + 1
  document.querySelector('#process').click()
  const panel = document.querySelector('#process-view')
  const status = panel.querySelector('.process-status')?.textContent ?? ''
  const request = panel.querySelector('li p')?.textContent
  // A rejected request can still display the working starter example.
  const declined =
    !!status ||
    !!msg.querySelector('.cancel-question') ||
    request?.trim() !== text.trim() ||
    !screen.trim()
  const details = Array.from(panel.querySelectorAll('details'))
  const read = (title) =>
    declined
      ? null
      : (details
          .find((d) => d.querySelector('summary')?.textContent === title)
          ?.querySelector('code')?.textContent ?? null)
  const source = read('실행 코드 보기')
  const tools = read('도구 설정 보기')
  document.querySelector('#live').click()
  return {
    sync,
    ms,
    screen,
    message,
    route: declined ? '' : label,
    declined,
    status,
    source,
    tools,
    wideOverflow,
  }
}

let browser
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const context = await browser.newContext({
    locale: 'ko-KR',
    reducedMotion: 'reduce',
    viewport: desktop,
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  let errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await context.route('**/*', (route) => {
    if (route.request().url() === origin + path && route.request().isNavigationRequest())
      return route.continue()
    errors.push('Blocked request ' + route.request().url().slice(0, 120))
    return route.abort()
  })
  const meta = {
    browser: browser.version(),
    arms: ['baseline', 'GRU', 'Transformer'],
    html: html.map(hash),
    css,
    bytes: html.map((f) => f.length),
    goals: hash(raw),
    count: prompts.length,
    desktop,
    mobile,
  }
  writeFileSync(out, JSON.stringify(meta) + '\n', { flag: 'wx' })
  for (const [n, { id, text }] of prompts.entries()) {
    const cycle = [0, 1, 2].map((k) => (n + k) % 3)
    const order = [...cycle, ...cycle.reverse()]
    for (const [j, arm] of order.entries()) {
      await page.setViewportSize(desktop)
      errors = []
      active = html[arm]
      path = '/?visit=' + (6 * n + j)
      const start = performance.now()
      const response = await page.goto(origin + path, { waitUntil: 'load' })
      const load = performance.now() - start
      assert.equal(response.status(), 200)
      const result = await page.evaluate(submit, text)
      await page.setViewportSize(mobile)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1
      )
      const row = { id, i: n + 1, j, arm, load, ...result, overflow, errors }
      appendFileSync(out, JSON.stringify(row) + '\n')
    }
    console.error('Measured', n + 1, 'of', prompts.length)
  }
} finally {
  await browser?.close()
  server.close()
}
