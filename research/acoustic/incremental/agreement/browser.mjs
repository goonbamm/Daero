// Only the local example WAV varies. Use the current 80 ms playback,
// loopback WebSocket, production VM and renderer. Never request a microphone.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { grade } from '../../grade.mjs'
import { quantile } from '../judge.mjs'

const [newURL, oldURL, folder, output, flag] = process.argv.slice(2)
assert(flag === undefined || flag === '--smoke')
assert(output && !existsSync(output))
for (const url of [newURL, oldURL]) assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
assert.notEqual(newURL, oldURL)
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const demo = JSON.parse(read('../../demo.jsonl'))
const selected = read('data/holdout.jsonl')
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))
  .filter((_, i) => [0, 1, 2, 3, 40, 52].includes(i % 60))
assert.equal(selected.length, 18)
assert.equal(selected.filter((x) => x.target).length, 12)
const modes = ['staged', 'previous', 'text']
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const context = await browser.newContext({
  locale: 'ko-KR',
  viewport: { width: 1250, height: 840 },
  permissions: [],
})
const hash = (buf) => createHash('sha256').update(buf).digest('hex')
const round = (n) => Math.round(100 * n) / 100

// All browser timestamps share a clock. The instrumented methods delegate
// synchronously and unchanged. Poll the real DOM each animation frame.
function observe() {
  const log = { frames: [], sent: [], stops: [] }
  window.playbackLog = log
  const orig = AudioBufferSourceNode.prototype.start
  const send = WebSocket.prototype.send
  WebSocket.prototype.send = function (data) {
    const now = performance.now()
    const result = send.apply(this, arguments)
    if (data === 'stop') log.stops.push(now)
    else log.sent.push(now)
    return result
  }
  AudioBufferSourceNode.prototype.start = function () {
    log.start = performance.now()
    const result = orig.apply(this, arguments)
    let previous = ''
    function observeFrame() {
      const now = performance.now()
      const done = !!log.stops.length && !document.querySelector('#example').disabled
      const root = document.querySelector('#surface')
      const src = document.querySelector('#source').textContent
      const visible = (el) => !!(el && el.getClientRects().length)
      const add = [...root.querySelectorAll('button')].some(
        (b) => visible(b) && b.textContent.trim() === '추가'
      )
      const fields = [...root.querySelectorAll('[data-variable]')]
        .filter(visible)
        .map((el) => el.dataset.variable)
      const key = JSON.stringify([src, add, fields, done])
      if (key !== previous) log.frames.push({ at: now, source: src || null, fields, add, done })
      previous = key
      if (done) log.end = now
      else requestAnimationFrame(observeFrame)
    }
    requestAnimationFrame(observeFrame)
    return result
  }
}

// An extra action check after stopping cannot change interim correctness
// or the measured time. Both filtered and unfiltered requests accept 47.
async function exercise(page) {
  const surface = page.locator('#surface')
  for (const field of await surface.locator('input[data-variable]').all()) {
    const number = (await field.getAttribute('type')) === 'number'
    await field.fill(number ? '47' : '청', { timeout: 2500 })
  }
  const add = surface.getByRole('button', { name: '추가', exact: true })
  if (!(await add.isEnabled({ timeout: 2500 }))) return false
  await add.click({ timeout: 2500 })
  return surface
    .locator('td,output')
    .evaluateAll((cells) => cells.some((c) => c.textContent.trim() === '47'))
}

async function playback({ id, target }, mode) {
  assert(/^(?:example|sealc[abc]\d{3})$/.test(id))
  const bytes = readFileSync(join(folder, id + '.wav'))
  assert.equal(bytes.toString('ascii', 36, 40), 'data')
  assert.equal(bytes.readUInt32LE(24), 16000)
  assert.equal(bytes.readUInt16LE(22), 1)
  assert.equal(bytes.readUInt16LE(34), 16)
  const data = bytes.subarray(44)
  assert.equal(data.length, bytes.readUInt32LE(40))
  const duration = data.length / 32
  const padded = Buffer.alloc(2560 * Math.ceil(duration / 80))
  data.copy(padded)
  const page = await context.newPage()
  try {
    const base = mode === 'previous' ? oldURL : newURL
    const sent = [],
      packets = [],
      errors = []
    await page.addInitScript(observe)
    const transport = { stops: 0, sockets: 0 }
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('websocket', (ws) => {
      transport.sockets++
      ws.on('framesent', ({ payload }) => {
        if (payload === 'stop') transport.stops++
        else sent.push(payload)
      })
      ws.on('framereceived', ({ payload }) => {
        const event = JSON.parse(payload)
        if (!event.ready) packets.push(event)
      })
    })
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== base) return route.abort()
      if (url.pathname === '/example.wav')
        return route.fulfill({
          status: 200,
          contentType: 'audio/wav',
          body: route.request().method() === 'HEAD' ? Buffer.alloc(0) : bytes,
        })
      return route.continue()
    })
    await page.goto(base + '/?mode=staged')
    if (mode === 'text') await page.locator('input[value=text]').check()
    assert(
      await page.locator('input[value=' + (mode === 'text' ? 'text' : 'staged') + ']').isChecked()
    )
    await page.locator('#example').click()
    await page.waitForFunction(() => !!window.playbackLog.end, null, { timeout: 20000 })
    const log = await page.evaluate(() => window.playbackLog)
    assert.deepEqual(errors, [])
    assert.equal(transport.stops, 1)
    assert.equal(transport.sockets, 1)
    assert.equal(log.stops.length, 1)
    assert(sent.every((x) => x.length === 2560))
    assert.equal(log.sent.length, sent.length)
    assert.equal(hash(Buffer.concat(sent)), hash(padded))
    const sentMs = log.sent.map((at) => round(at - log.start))
    // performance.now() is rounded by Chromium. The final packet can
    // contain zeros, so only its non-padding samples have a deadline.
    for (const [i, ms] of sentMs.entries()) {
      assert(ms + 0.11 >= Math.min(duration, (i + 1) * 80), 'PCM sent before playback')
    }
    const stop = log.stops[0]
    const end = packets.at(-1)
    assert(end.final && end.audioMs === 80 * sent.length)
    if (mode !== 'text') assert(packets.every((p) => p.transcript === null))
    assert.deepEqual(end.source, log.frames.at(-1).source)
    const rendered = log.frames.map(({ at, source, fields, add, done }) => {
      const verdict = grade(source, target)
      const passed = !!(verdict.pass && (!target || add))
      return {
        ms: round(at - log.start),
        fields,
        add,
        done,
        pass: passed,
        vmPass: verdict.pass,
        app: !!source,
        program: source ? hash(source).slice(0, 16) : null,
      }
    })
    const last = rendered.at(-1)
    const stable =
      target && last.pass ? rendered[rendered.findLastIndex((f) => !f.pass) + 1].ms : null
    const early = stable !== null && stable < duration
    const wrong = rendered.slice(0, -1).some((e) => e.app && !e.vmPass)
    const action47 = target && last.pass ? await exercise(page) : null
    return {
      id,
      mode,
      pcm: hash(data),
      duration,
      packets: sent.length,
      sendStartMs: round(log.sent[0] - log.start),
      sentMs,
      stopMs: round(stop - log.start),
      stopToDOM: round(log.end - stop),
      audioEndToDOM: round(log.end - log.start - duration),
      pass: last.pass,
      vmPass: last.vmPass,
      app: last.app,
      early,
      wrong,
      stable,
      positive: !!target,
      action47,
      rendered,
    }
  } finally {
    await page.close()
  }
}
function summary(rows) {
  return Object.fromEntries(
    modes.map((mode) => {
      const all = rows.filter((r) => r.mode === mode)
      const pos = all.filter((r) => r.positive)
      const out = all.filter((r) => !r.positive)
      const times = (key) =>
        [0.5, 0.95].map((q) =>
          quantile(
            pos.map((r) => r[key]),
            q
          )
        )
      return [
        mode,
        {
          positive: pos.length,
          pass: pos.filter((r) => r.pass).length,
          early: pos.filter((r) => r.early).length,
          vmPass: pos.filter((r) => r.vmPass).length,
          action47: pos.filter((r) => r.action47).length,
          wrong: pos.filter((r) => r.wrong).length,
          outside: out.length,
          wrongFinal: out.filter((r) => r.app).length,
          stopToDOM: times('stopToDOM'),
          audioEndToDOM: times('audioEndToDOM'),
        },
      ]
    })
  )
}

try {
  const warm = []
  for (const mode of modes) warm.push(await playback(demo, mode))
  assert(warm.slice(0, 2).every((r) => r.pass))
  const rows = []
  if (!flag)
    for (const [i, item] of selected.entries()) {
      const k = i % modes.length
      for (const m of [...modes.slice(k), ...modes.slice(0, k)]) rows.push(await playback(item, m))
      console.log(i + 1, selected.length)
    }
  const scores = summary(flag ? warm : rows)
  writeFileSync(
    output,
    JSON.stringify({ chromium: browser.version(), warm, scores, rows }, null, 2) + '\n',
    { flag: 'wx' }
  )
  console.log(scores)
} finally {
  await browser.close()
}
