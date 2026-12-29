// A synthetic capture device drives Chromium's getUserMedia, AudioWorklet,
// loopback socket, real streaming engine and renderer. No physical microphone.
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { grade } from '../grade.mjs'
import { Endpoint } from '../web/endpoint.js'

const [base, wav] = process.argv.slice(2)
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/)
const demo = JSON.parse(readFileSync(new URL('../demo.jsonl', import.meta.url)))
const original = readFileSync(wav)
assert.equal(original.toString('ascii', 36, 40), 'data')
assert.equal(original.readUInt32LE(24), 16000)
assert.equal(original.readUInt32LE(40), original.length - 44)
const duration = original.readUInt32LE(40) / 32
// Supply actual quiet samples. EOF is not a guarantee that a synthetic
// driver keeps producing silence rather than recycling its last buffer.
const temp = mkdtempSync(join(tmpdir(), 'daero-synthetic-'))
const fixture = join(temp, 'quiet.wav')
const spaced = Buffer.concat([original, Buffer.alloc(3 * 32000)])
spaced.writeUInt32LE(spaced.length - 8, 4)
spaced.writeUInt32LE(spaced.length - 44, 40)
writeFileSync(fixture, spaced, { flag: 'wx', mode: 0o600 })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-audio-capture=' + fixture + '%noloop',
  ],
})
const page = await browser.newPage({ locale: 'ko-KR', viewport: { width: 385, height: 820 } })
const runs = [],
  errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('websocket', (ws) => {
  const run = { stops: 0, frames: 0, trigger: null, events: [] }
  const detector = new Endpoint()
  runs.push(run)
  ws.on('framesent', ({ payload }) => {
    if (payload === 'stop') {
      run.stops++
      return
    }
    assert(!run.stops)
    assert.equal(payload.length, 2560)
    run.frames++
    if (
      detector.accept(payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.length))
    )
      run.trigger ??= run.frames
  })
  ws.on('framereceived', ({ payload }) => {
    const msg = JSON.parse(payload)
    assert(!msg.error && (msg.ready || msg.transcript === null))
    if (!msg.ready) run.events.push(msg)
  })
})
await page.addInitScript(() => {
  const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
  navigator.mediaDevices.getUserMedia = async (options) => {
    const stream = await open(options)
    window.track = stream.getAudioTracks()[0]
    return stream
  }
})
const el = (id) => page.locator('#' + id)
try {
  await page.goto(base + '/?mode=staged&denoise=off')
  assert(!(await el('endpoint').isChecked()))
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.goto(base + '/?mode=staged&denoise=off&end=auto')
  assert(await el('endpoint').isChecked())
  const results = []
  for (const kind of ['auto', 'manual', 'cancel']) {
    if (kind !== 'auto') await page.reload()
    await el('mic').click()
    await el('stop').waitFor({ state: 'visible' })
    assert(await el('endpoint').isDisabled())
    await page.waitForFunction(() => document.querySelector('#elapsed').textContent !== '0.00초')
    if (kind === 'manual') await el('stop').click()
    if (kind === 'cancel') await el('cancel').click()
    await el('mic:enabled').waitFor({ timeout: 18000 })
    const run = runs.at(-1)
    const last = run.events.at(-1)
    assert(!(await el('endpoint').isDisabled()))
    const state = await page.evaluate(() => ({
      released: window.track.readyState === 'ended',
      noiseSuppression: window.track.getSettings().noiseSuppression,
      overflow: document.documentElement.scrollWidth > innerWidth,
    }))
    assert(state.released && !state.overflow)
    assert.equal(run.stops, kind === 'cancel' ? 0 : 1)
    assert.equal(run.events.filter((r) => r.final).length, run.stops)
    if (run.stops) assert.equal(last.audioMs, run.frames * 80)
    const row = { kind, ...state, trigger: run.trigger, blocks: run.frames, stops: run.stops }
    if (kind === 'auto') {
      assert(
        run.trigger !== null && run.trigger * 80 > duration && run.trigger * 80 < duration + 2600,
        JSON.stringify(row)
      )
      assert(run.frames >= run.trigger && run.frames - run.trigger < 6)
      row.vm = grade(last.source, demo.target).pass
      assert(row.vm, 'Synthetic demo did not produce a working team sum')
      if (row.vm) {
        await page.locator('#surface [data-variable=팀]').fill('청')
        await page.locator('#surface [data-variable=점수]').fill('47')
        await el('surface').getByRole('button', { name: '추가', exact: true }).click()
        row.added = (await el('surface').locator('td').last().textContent()) === '47'
        assert(row.added)
      }
    } else assert.equal(run.trigger, null)
    results.push(row)
  }
  assert.equal(runs.length, 3)
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ chromium: browser.version(), duration, results }, null, 2))
} finally {
  await browser.close()
  unlinkSync(fixture)
  rmdirSync(temp)
}
