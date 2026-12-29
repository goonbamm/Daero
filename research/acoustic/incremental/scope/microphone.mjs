// Exercise only a synthetic Chromium input device. Do not use a physical
// microphone, direct buffer injection, or the browser's example-playback route.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { Endpoint } from '../../web/endpoint.js'
import { grade } from '../../grade.mjs'
import { align } from './align.mjs'
import { demo, schedule, selected } from './sample.mjs'

const [next, prior, folder, output, flag] = process.argv.slice(2)
assert([undefined, '--resume', '--smoke'].includes(flag))
assert.notEqual(next, prior)
for (const base of [next, prior]) assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/)
const digest = (data) => createHash('sha256').update(data).digest('hex')
const read = (name) => readFileSync(new URL(name, import.meta.url))
const versions = Object.fromEntries(
  [
    '../../web/app.js',
    '../../web/endpoint.js',
    '../../web/pcm.js',
    '../../web/stage.js',
    '../../serve.py',
    'microphone.mjs',
    'align.mjs',
    'sample.mjs',
    'data/holdout.jsonl',
    'data/free.jsonl',
    'model/config.json',
    '../../grade.mjs',
  ].map((name) => [name, digest(read(name))])
)

// The same browser clock timestamps outbound packets and visible DOM changes.
// No interception of audio, programs or evaluation decisions in the page.
function observe() {
  const log = { sent: [], stops: [], frames: [] }
  window.captureLog = log
  const send = WebSocket.prototype.send
  WebSocket.prototype.send = function (data) {
    const now = performance.now()
    const result = send.apply(this, arguments)
    if (data === 'stop') log.stops.push(now)
    else log.sent.push(now)
    return result
  }
  const media = navigator.mediaDevices
  const open = media.getUserMedia.bind(media)
  media.getUserMedia = async (options) => {
    const stream = await open(options)
    const track = stream.getAudioTracks()[0]
    log.requested = options.audio.noiseSuppression?.ideal
    log.suppression = track.getSettings().noiseSuppression
    let previous = ''
    function frame() {
      const at = performance.now()
      const done = !!log.stops.length && !document.querySelector('#mic').disabled
      const surface = document.querySelector('#surface')
      const source = document.querySelector('#source').textContent || null
      const visible = (node) => !!node.getClientRects().length
      // A grouped app intentionally disables add until a team has been
      // entered. Record visibility and pre-input availability separately.
      const action = [...surface.querySelectorAll('button')].find(
        (b) => visible(b) && b.textContent.trim() === '추가'
      )
      const add = !!action
      const enabledBeforeInput = !!action && !action.disabled
      const inputs = [...surface.querySelectorAll('[data-variable]')]
        .filter(visible)
        .map((x) => x.dataset.variable)
      const key = JSON.stringify([source, done, inputs, add, enabledBeforeInput])
      if (key !== previous) log.frames.push({ at, source, done, inputs, add, enabledBeforeInput })
      previous = key
      if (done) {
        log.released = track.readyState === 'ended'
        log.end = at
        log.overflow = document.documentElement.scrollWidth > innerWidth
      } else requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
    return stream
  }
}

async function exercise(page) {
  const root = page.locator('#surface')
  for (const el of await root.locator('input[data-variable]').all()) {
    await el.fill((await el.getAttribute('type')) === 'number' ? '47' : '청', { timeout: 2500 })
  }
  const add = root.getByRole('button', { name: '추가', exact: true })
  if (!(await add.isEnabled({ timeout: 2500 }))) return false
  await add.click({ timeout: 2500 })
  return root
    .locator('td,output')
    .evaluateAll((cells) => cells.some((c) => c.textContent.trim() === '47'))
}

function original(id) {
  assert(/^(?:example|(?:seald|opend)[abc]\d{3})$/.test(id))
  const raw = readFileSync(join(folder, id + '.wav'))
  assert.equal(raw.toString('ascii', 36, 40), 'data')
  assert.equal(raw.readUInt32LE(24), 16000)
  assert.equal(raw.readUInt16LE(22), 1)
  assert.equal(raw.readUInt16LE(34), 16)
  const data = raw.subarray(44)
  assert.equal(data.length, raw.readUInt32LE(40))
  const extended = Buffer.concat([
    raw.subarray(0, 44),
    Buffer.alloc(12800),
    data,
    Buffer.alloc(102400),
  ])
  extended.writeUInt32LE(extended.length - 8, 4)
  extended.writeUInt32LE(extended.length - 44, 40)
  return { data, extended }
}

async function capture({ doc: { id, target }, mode }) {
  const { data, extended } = original(id)
  const temp = mkdtempSync(join(tmpdir(), 'daero-input-'))
  const fixture = join(temp, 'spoken.wav')
  writeFileSync(fixture, extended, { mode: 0o600, flag: 'wx' })
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--use-file-for-fake-audio-capture=' + fixture + '%noloop',
      ],
    })
    const base = mode === 'previous' ? prior : next
    const page = await browser.newPage({ locale: 'ko-KR', viewport: { width: 390, height: 840 } })
    const sent = [],
      received = [],
      errors = []
    const detector = new Endpoint()
    let trigger = null,
      sockets = 0,
      stops = 0
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('websocket', (ws) => {
      sockets++
      assert.equal(new URL(ws.url()).host, new URL(base).host)
      ws.on('framesent', ({ payload }) => {
        if (payload === 'stop') {
          stops++
          return
        }
        assert.equal(stops, 0)
        assert.equal(payload.length, 2560)
        sent.push(payload)
        if (
          detector.accept(
            payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.length)
          )
        )
          trigger ??= sent.length
      })
      ws.on('framereceived', ({ payload }) => {
        const packet = JSON.parse(payload)
        assert(!packet.error)
        if (!packet.ready) received.push(packet)
      })
    })
    await page.addInitScript(observe)
    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === base ? route.continue() : route.abort()
    )
    await page.goto(base + '/?mode=staged&denoise=off&end=auto')
    if (mode === 'text') await page.locator('input[value=text]').check()
    const route = mode === 'text' ? 'text' : 'staged'
    assert(await page.locator('input[value=' + route + ']').isChecked())
    assert(await page.locator('#endpoint').isChecked())
    await page.locator('#mic').click()
    await page.waitForFunction(() => !!window.captureLog.end, null, { timeout: 22000 })
    const log = await page.evaluate(() => window.captureLog)
    assert.deepEqual(errors, [])
    assert.equal(sockets, 1)
    assert.equal(stops, 1)
    assert.equal(log.stops.length, 1)
    assert.equal(log.sent.length, sent.length)
    assert.equal(log.requested, false)
    assert.equal(log.suppression, false)
    if (mode !== 'text') assert(received.every((e) => e.transcript === null))
    const last = received.at(-1)
    assert.equal(received.filter((e) => e.final).length, 1)
    assert(last.final && last.audioMs === sent.length * 80)
    assert.equal(last.source, log.frames.at(-1).source)
    const streamed = Buffer.concat(sent)
    const end = align(data, streamed)
    const programs = [...new Set(received.map((e) => e.source).filter(Boolean))]
    const key = (s) => {
      const i = programs.indexOf(s)
      assert(!s || i >= 0)
      return i
    }
    const frames = log.frames.map(({ source, ...rest }) => ({ ...rest, index: key(source) }))
    const valid = !!target && grade(last.source, target).pass && frames.at(-1).add
    const added = valid ? await exercise(page) : null
    return {
      id,
      mode,
      chromium: browser.version(),
      original: digest(data),
      captured: digest(streamed),
      duration: data.length / 32,
      ...end,
      trigger,
      suppression: log.suppression,
      released: log.released,
      overflow: log.overflow,
      sent: log.sent,
      stop: log.stops[0],
      final: log.end,
      frames,
      programs,
      added,
      packets: received.map((e) => [e.audioMs, key(e.source), e.final]),
    }
  } finally {
    await browser?.close()
    unlinkSync(fixture)
    rmdirSync(temp)
  }
}

const jobs = schedule(flag === '--smoke' ? [demo] : selected)
const existing =
  flag === '--resume'
    ? readFileSync(output, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
    : []
if (flag === '--resume') {
  assert.deepEqual(existing.shift(), { versions })
  assert(existing.length <= jobs.length)
  for (const [i, row] of existing.entries()) {
    assert.equal(row.id, jobs[i].doc.id)
    assert.equal(row.mode, jobs[i].mode)
    assert.equal(row.original, digest(original(row.id).data))
  }
} else {
  assert(!existsSync(output))
  writeFileSync(output, JSON.stringify({ versions }) + '\n', { flag: 'wx', mode: 0o600 })
}
for (let i = existing.length; i < jobs.length; i++) {
  console.log(i + 1, jobs.length, jobs[i].doc.id, jobs[i].mode)
  const row = await capture(jobs[i])
  appendFileSync(output, JSON.stringify(row) + '\n')
}
