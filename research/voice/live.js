// Feed synthetic lab or validation utterances to the real audio pipeline.
// No device access. The generated signal replaces only getUserMedia.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { isDeepStrictEqual as equal } from 'node:util'
import { chromium } from 'playwright'
import lab from '../../public/traces.js'
import { createSession } from '../../public/index.js'

const validation = process.argv.includes('--validation')
const traces = validation
  ? (await readFile(new URL('validation-prompts.jsonl', import.meta.url), 'utf8'))
      .trim()
      .split('\n')
      .flatMap((line) => {
        const { id, initial } = JSON.parse(line)
        return ['F2', 'M2'].map((v) => ({ id: id + '-' + v, initial, prompt: id }))
      })
  : lab

const [models, audio] = process.argv.slice(2)
if (!models || !audio)
  throw new Error('Pass model and synthetic WAV directories. See research/README.md.')
const languages = { ko: 'vosk-model-small-ko-0.22', en: 'vosk-model-small-en-us-0.15' }
const actions = {
  timer: '.timer .controls .primary',
  counter: '.counter .primary',
  checklist: '.checklist .primary',
}

async function trial(browser, origin, { id, target, initial, prompt }) {
  const page = await browser.newPage()
  const errors = []
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    const response = await page.goto(
      origin + (validation ? '/#app=' + encodeURIComponent(JSON.stringify(initial)) : '')
    )
    assert.equal(response.status(), 200, origin)
    assert.ok(await page.evaluate(() => Boolean(window.GenletLocalSpeech)), JSON.stringify(errors))
    if (validation) await page.click('#expand')
    else {
      await page.click('#other')
      await page.click('#examples .tracker')
    }
    const spec = validation ? null : target[0]
    const wav = (await readFile(join(audio, id + '.wav'))).toString('base64')
    const selector = validation ? null : '#surface ' + actions[spec.type]
    await page.evaluate(
      async ({ wav, selector, spec }) => {
        const ctx = new AudioContext({ sampleRate: 16000 })
        const destination = ctx.createMediaStreamDestination()
        destination.channelCount = 1
        const source = ctx.createBufferSource()
        source.buffer = await ctx.decodeAudioData(
          Uint8Array.from(atob(wav), (x) => x.charCodeAt(0)).buffer
        )
        source.connect(destination)
        Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
          value: async () => {
            await ctx.resume()
            return destination.stream
          },
        })
        const log = (window.measurement = {
          durationMs: Math.round(source.buffer.duration * 1000),
          setupMs: null,
          signalEndedMs: null,
          firstMs: null,
          clickMs: null,
          finalMs: null,
          partials: 0,
          error: null,
        })
        if (!selector) {
          log.stop = 'endpoint'
          log.events = []
          log.rendered = []
        }
        let click, start
        const elapsed = () => Math.round(performance.now() - start)
        document.getElementById('mic').addEventListener(
          'click',
          () => {
            click = performance.now()
          },
          { capture: true }
        )
        source.onended = () => {
          log.signalEndedMs = elapsed()
          if (!selector)
            setTimeout(() => {
              if (log.finalMs === null && !log.error) {
                log.stop = 'flush'
                document.getElementById('mic').click()
              }
            }, 1280)
        }
        document.addEventListener(
          'click',
          (e) => {
            if (selector && e.target.closest(selector)) log.clickMs = elapsed()
          },
          true
        )
        window.streamStopped = () =>
          destination.stream.getTracks().every((t) => t.readyState === 'ended')
        function record(text, final) {
          const types = Array.from(document.querySelectorAll('#surface .widget'), (w) => {
            const ctl = w.querySelector(
              'button:not([disabled]),input:not([disabled]),textarea:not([disabled])'
            )
            if (!ctl?.getBoundingClientRect().width)
              throw new Error('A rendered tool has no control')
            return w.classList[1]
          })
          const time = elapsed()
          // Simultaneous revisions have zero dwell. Keep the last state.
          if (log.events.at(-1)?.[0] === time) {
            log.events.pop()
            log.rendered.pop()
          }
          log.events.push([time, text])
          log.rendered.push(types)
          if (final) log.finalMs = time
        }
        // Observe the adapter's real callbacks without supplying any transcript.
        window.GenletLocalSpeech = class extends window.GenletLocalSpeech {
          start() {
            const ready = this.onstart,
              output = this.onresult,
              fail = this.onerror
            this.onstart = () => {
              ready()
              start = performance.now()
              log.setupMs = Math.round(start - click)
              source.start()
            }
            this.onerror = (e) => {
              fail(e)
              if (!selector && e.error === 'no-speech') {
                record('', true)
                log.stop = 'no-speech'
              } else log.error = e.error
            }
            this.onresult = (e) => {
              output(e)
              if (!selector) return record(e.results[0][0].transcript.trim(), e.results[0].isFinal)
              if (e.results[0].isFinal) log.finalMs = elapsed()
              else log.partials++
              const ctl = document.querySelector(selector)
              if (
                !ctl ||
                ctl.disabled ||
                !ctl.getBoundingClientRect().width ||
                log.firstMs !== null
              )
                return
              if (spec.type === 'timer') {
                const digits = document
                  .querySelector('#surface .digits')
                  .textContent.split(':')
                  .map(Number)
                if (digits[0] * 60 + digits[1] !== spec.seconds) return
              }
              if (
                spec.type === 'counter' &&
                document.querySelector('#surface .counter strong').textContent !==
                  '0 / ' + spec.goal
              )
                return
              log.firstMs = elapsed()
            }
            return super.start()
          }
        }
      },
      { wav, selector, spec }
    )
    await page.click('#mic')
    await page.waitForFunction(
      () => measurement.firstMs !== null || measurement.finalMs !== null || measurement.error
    )
    const available = await page.evaluate(() => measurement.firstMs !== null)
    if (available) {
      if (spec.type === 'checklist')
        await page.fill('#surface .checklist input[placeholder]', 'check')
      await page.click(selector, { timeout: 3000 })
    }
    await page.waitForFunction(() => measurement.finalMs !== null || measurement.error)
    if (validation)
      await page.waitForFunction(() => measurement.signalEndedMs !== null || measurement.error)
    const log = await page.evaluate(() => window.measurement)
    assert.equal(log.error, null, id + ' audio capture failed')
    assert.ok(await page.evaluate(() => window.streamStopped()), id + ' did not release the stream')
    await page.click('#code')
    const result = JSON.parse(await page.textContent('dialog pre'))
    if (validation) {
      const { events, rendered, setupMs, signalEndedMs: speechEnd, stop, durationMs } = log
      const handle = createSession({ initial }).begin()
      for (const [i, [, text]] of events.entries()) {
        const event = i === events.length - 1 ? handle.commit(text) : handle.preview(text)
        assert.deepEqual(
          rendered[i],
          event.visible.map((s) => s.type),
          id + ' rendered types'
        )
        if (i === events.length - 1) assert.deepEqual(event.visible, result, id + ' final app')
      }
      assert.deepEqual(errors, [])
      return { id, prompt, synthetic: true, setupMs, durationMs, speechEnd, stop, events, rendered }
    }
    const exact = equal(result, target)
    const kept =
      available &&
      (await page.evaluate((type) => {
        if (type === 'timer')
          return document.querySelector('#surface .timer .primary')?.textContent === '일시정지'
        if (type === 'counter')
          return document.querySelector('#surface .counter strong')?.textContent.startsWith('1 / ')
        return document.querySelector('#surface .checklist .entry span')?.textContent === 'check'
      }, spec.type))
    assert.deepEqual(errors, [])
    if (available && exact) assert.ok(kept, id + ' lost an edit')
    return { id, ...log, exact, kept: Boolean(kept) }
  } finally {
    await page.close()
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const rows = []
try {
  for (const [language, folder] of Object.entries(languages)) {
    const proc = spawn(
      process.env.PYTHON || 'python3',
      ['examples/voice/server.py', '--model', join(models, folder), '--port', '0'],
      { stdio: ['ignore', 'pipe', 'inherit'] }
    )
    const stdout = createInterface({ input: proc.stdout })
    const exited = once(proc, 'exit')
    try {
      const origin = await Promise.race([
        once(stdout, 'line', { signal: AbortSignal.timeout(30000) }).then(([url]) => url),
        exited.then(() => {
          throw new Error('Voice server exited before startup')
        }),
      ])
      assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
      assert.equal(
        (await fetch(origin + '/speech', { headers: { origin: 'https://invalid.example' } }))
          .status,
        403
      )
      assert.equal((await fetch(origin + '/server.py')).status, 404)
      for (const trace of traces.filter((t) => t.id.startsWith(language))) {
        const row = await trial(browser, origin, trace)
        console.log(JSON.stringify(row))
        rows.push(row)
      }
    } finally {
      stdout.close()
      proc.kill('SIGINT')
      await exited
    }
  }
} finally {
  await browser.close()
}
assert.equal(rows.length, traces.length)
if (!validation)
  assert.ok(
    rows.some((r) => r.exact && r.kept && r.clickMs < r.finalMs),
    'Expected at least one usable preview'
  )
if (process.argv.includes('--write'))
  await writeFile(
    validation ? 'research/results/validation-live.json' : 'research/results/live.json',
    JSON.stringify({ chromium: browser.version(), rows }, null, 2) + '\n'
  )
