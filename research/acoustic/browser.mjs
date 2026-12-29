// Live integration only, no model stubs. Point both server and fake device at
// the same synthetic demo.jsonl clip. Real microphone hardware is never used.
import assert from 'node:assert/strict'
import { readFile, realpath } from 'node:fs/promises'
import { chromium } from 'playwright'
import { grade } from './grade.mjs'

const [, , url, wave] = process.argv
assert.match(url || '', /^http:\/\/127\.0\.0\.1:\d+\/?$/, 'Expected http://127.0.0.1:<port>')
const fixture = await realpath(wave)
const bytes = await readFile(fixture)
const target = JSON.parse(await readFile(new URL('demo.jsonl', import.meta.url), 'utf8')).target
assert.equal(bytes.toString('ascii', 36, 40), 'data')
assert.equal(bytes.readUInt32LE(24), 16000)
const duration = bytes.readUInt32LE(40) / 32
const padded = Buffer.alloc(Math.ceil(duration / 80) * 2560)
bytes.copy(padded, 0, 44)
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--use-file-for-fake-audio-capture=' + fixture + '%noloop',
  ],
})

try {
  const page = await browser.newPage({ locale: 'ko-KR' })
  page.setDefaultTimeout(15000)
  page.on('dialog', (dialog) => dialog.accept())
  const errors = []
  page.on('pageerror', (e) => errors.push(e.name))
  const sockets = []
  // Timing point is the test driver's receipt of each browser event.
  page.on('websocket', (socket) => {
    const run = {
      mode: new URL(socket.url()).searchParams.get('mode'),
      blocks: [],
      updates: [],
      stops: 0,
    }
    sockets.push(run)
    socket.on('framesent', ({ payload }) => {
      if (payload === 'stop') {
        run.stops++
        run.stop = performance.now()
      } else {
        if (!run.ready || run.stop || payload.length !== 2560) errors.push('bad PCM frame')
        run.blocks.push(payload)
      }
    })
    socket.on('framereceived', ({ payload }) => {
      const packet = JSON.parse(payload)
      if (packet.ready) run.ready = performance.now()
      else run.updates.push({ ...packet, at: performance.now() })
    })
  })
  await page.goto(url)
  const el = (selector) => page.locator(selector)
  await el('#example:enabled').waitFor()
  // Close while the server is active, then start a new socket on the same page.
  await el('#mic').click()
  await page.waitForFunction(() => document.querySelector('#elapsed').textContent !== '0.00초')
  await el('#cancel').click()
  await el('#mic:enabled').waitFor()
  assert.equal(sockets[0].stops, 0)
  assert(await el('#surface').isHidden())
  const results = []
  for (const mode of ['direct', 'text']) {
    for (const input of ['example', 'mic']) {
      await el('input[value=' + mode + ']').check()
      await el('#' + input).click()
      await el('#status.live').waitFor()
      const run = sockets.at(-1)
      assert.equal(run.mode, mode)
      assert(await el('input[value=text]').isDisabled())
      const stop =
        input === 'mic'
          ? page.waitForTimeout(duration + 235).then(() => el('#stop').click())
          : Promise.resolve()
      // Exercise the first editable app while audio is still flowing. A path
      // can legitimately abstain or have its first plan only after stop.
      await page.waitForFunction(
        () => document.querySelector('#surface .genlet') || document.querySelector('#stop').disabled
      )
      const action = await page.evaluate(() => {
        if (document.querySelector('#stop').disabled) return null
        const app = document.querySelector('#surface')
        const add = [...app.querySelectorAll('button')].find((b) => b.textContent.trim() === '추가')
        if (!add || !app.querySelector('input[type=number]')) return null
        for (const box of app.querySelectorAll('input')) {
          box.value = box.type === 'number' ? '47' : '청'
          box.dispatchEvent(new Event('input', { bubbles: true }))
        }
        add.click()
        return {
          title: document.querySelector('#source').textContent.split('\n')[0],
          computed: [...app.querySelectorAll('td,output')].some(
            (t) => t.textContent.trim() === '47'
          ),
        }
      })
      const actionAt = performance.now()
      await stop
      await el('#mic:enabled').waitFor()
      const final = run.updates.at(-1)
      assert.equal(final?.final, true)
      assert.equal(run.stops, 1)
      assert.equal(final.audioMs, run.blocks.length * 80)
      assert.equal(await el('#transcription').isHidden(), mode === 'direct')
      if (mode === 'direct') assert(run.updates.every((u) => u.transcript == null))
      if (input === 'example')
        assert(Buffer.concat(run.blocks).equals(padded), 'Paced sample changed PCM bytes')
      const distinct = await el('#alternate').isVisible()
      const saved = () =>
        el('#surface td,#surface output').evaluateAll((nodes) =>
          nodes.some((node) => node.textContent.trim() === '47')
        )
      const retained = await saved()
      if (action?.computed) assert(retained, 'Lost a row entered before stop')
      if (distinct) {
        await el('#alternate').click()
        assert.equal(await saved(), false, 'Migrated unrelated rows')
      }
      if (final.source) assert.equal(await el('#source').textContent(), final.source)
      const partials = run.updates.filter((u) => !u.final)
      const first = partials.find((u) => u.source)
      results.push({
        mode,
        input,
        audioMs: final.audioMs,
        partialCount: partials.length,
        firstProposalAudioMs: first?.audioMs ?? null,
        firstProposalFromReadyMs: first ? Math.round(first.at - run.ready) : null,
        action: action && { ...action, beforeStopMs: Math.round(run.stop - actionAt) },
        retained: action?.computed ? retained : null,
        separateFinal: distinct,
        stopToFinalMessageMs: Math.round(final.at - run.stop),
        transcript: final.transcript,
        title: final.source?.split('\n')[0] ?? null,
        behavior: grade(final.source, target),
      })
      await el('#reset').click()
    }
  }
  assert.deepEqual(errors, [])
  assert.equal(sockets.length, 5)
  console.log(JSON.stringify({ cancelAndReconnect: true, results }, null, 2))
} finally {
  await browser.close()
}
