// A real-time browser input trial. The page receives only the waveform.
// No ID, question text, expected quantities or result reaches the app.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readFile, appendFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cpus } from 'node:os'
import { launch } from './serve.js'
import { hash } from './source.js'

async function setup(encoded) {
  const ctx = new AudioContext({ sampleRate: 16000 })
  const dest = ctx.createMediaStreamDestination()
  dest.channelCount = 1
  const src = ctx.createBufferSource()
  src.buffer = await ctx.decodeAudioData(
    Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)).buffer
  )
  src.connect(dest)
  Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
    value: async () => {
      await ctx.resume()
      return dest.stream
    },
  })
  const by = (id) => document.getElementById(id)
  let start,
    frame = 0
  const now = () => Math.round((performance.now() - start) * 10) / 10
  const log = (window.study = {
    duration: Math.round(src.buffer.duration * 1000),
    events: [],
    frames: [],
  })
  window.tracksOff = () => dest.stream.getTracks().every((t) => t.readyState === 'ended')
  function observe() {
    const visible = !by('generated').hidden
    const fields = [...by('fields').querySelectorAll('input')]
    log.frames.push({
      at: now(),
      text: by('prompt').value,
      source: visible ? by('source').textContent : null,
      controls:
        visible &&
        fields.length > 0 &&
        fields.every((f) => !f.disabled && !f.readOnly && f.getBoundingClientRect().width > 0)
          ? fields.map((f) => f.valueAsNumber)
          : [],
      answer: visible ? by('answer').textContent : null,
    })
  }
  src.onended = () => {
    log.ended = now()
    setTimeout(() => {
      if (log.done == null && !log.error && !window.tracksOff()) {
        log.flush = now()
        by('talk').click()
      }
    }, 2400)
  }
  window.GenletLocalSpeech = class extends window.GenletLocalSpeech {
    start() {
      const { onresult, onstart, onerror, onend } = this
      this.onstart = () => {
        onstart()
        start = performance.now()
        src.start()
      }
      this.onresult = (e) => {
        const t = now(),
          r = e.results[0],
          raw = r[0].transcript
        onresult(e)
        log.events.push({
          time: t,
          raw,
          final: r.isFinal,
          ...(document.documentElement.hasAttribute('data-numbers')
            ? { assisted: !by('cue-label').hidden, words: by('words').textContent }
            : {}),
        })
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            observe()
            if (r.isFinal) log.done = now()
          })
        )
      }
      this.onerror = (e) => {
        log.error = e.error
        onerror(e)
      }
      this.onend = () => {
        log.endpoint = now()
        onend()
      }
      return super.start()
    }
  }
}

import { edits } from './dom.js'
const [manifest, folder, out] = process.argv.slice(2)
const numbers = process.argv.includes('--numbers')
const pair = process.argv.find((v) => v.startsWith('--pair='))?.slice(7)
if (pair != null && (!pair || numbers || pair === out))
  throw Error('Use --pair=NUMERIC_OUTPUT with the ordinary arm')
if (!manifest || !folder || !out || !process.env.MODELS)
  throw Error(
    'Usage: MODELS=... node research/math/listen.js QUESTIONS AUDIO_DIRECTORY OUTPUT [--numbers | --pair=NUMERIC_OUTPUT]'
  )
const inputs = (await readFile(manifest, 'utf8')).trim().split('\n').map(JSON.parse)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const arms = [{ out, numbers }]
if (pair) arms.push({ out: pair, numbers: true })
try {
  for (const arm of arms) {
    const { out, numbers } = arm
    const meta = {
      kind: 'speech',
      version: browser.version(),
      cpu: cpus()[0].model,
      samples: inputs.length,
      artifact: hash(await readFile(new URL('../../dist/Daero-math.html', import.meta.url))),
      models: ['zip-stream', 'zip-batch'],
      ...(numbers ? { head: hash(await readFile(new URL('./ear.npz', import.meta.url))) } : {}),
      ...(pair ? { order: 'alternate-pairs' } : {}),
      synthetic: true,
    }
    let completed = 0
    if (process.argv.includes('--resume')) {
      const [header, ...prior] = (await readFile(out, 'utf8')).trim().split('\n').map(JSON.parse)
      assert.deepEqual(header, meta)
      for (const { id, speaker, wav } of prior) {
        assert.equal(inputs[completed]?.id, id)
        assert.equal(inputs[completed]?.speaker, speaker)
        assert.equal(wav, hash(await readFile(join(folder, id + '-' + speaker + '.wav'))))
        completed++
      }
    } else await writeFile(out, JSON.stringify(meta) + '\n', { flag: 'wx' })
    arm.completed = completed
    arm.server = await launch(process.env.MODELS, 0, numbers)
  }
  let missing = false
  for (const [i, { id, speaker }] of inputs.entries()) {
    // Alternate by pairs so both voices appear first under each condition.
    for (const { server, out, numbers, completed } of Math.floor(i / 2) % 2
      ? [...arms].reverse()
      : arms) {
      if (i < completed) {
        assert.ok(!missing, 'Resume only a verified prefix of the paired order')
        continue
      }
      missing = true
      assert.match(id, /^[a-z0-9-]+$/i)
      assert.match(speaker, /^[FM]\d$/)
      const sound = await readFile(join(folder, id + '-' + speaker + '.wav'))
      const page = await browser.newPage({ locale: 'ko-KR' })
      const errors = []
      page.on('pageerror', (err) => errors.push(err.message))
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text().slice(0, 160))
      })
      try {
        await page.goto(server.origin)
        await page.evaluate(setup, sound.toString('base64'))
        await page.click('#talk')
        await page.waitForFunction(
          () => window.study.error || (window.study.ended != null && window.study.done != null),
          undefined,
          { timeout: 45_000 }
        )
        const log = await page.evaluate(() => window.study)
        assert.deepEqual(errors, [])
        if (!log.error) assert.equal(await page.evaluate(() => window.tracksOff()), true)
        const trials = log.error ? [] : await page.evaluate(edits)
        const first = Math.floor(i / 2) % 2 === Number(numbers)
        const record = { id, speaker, wav: hash(sound), ...(pair ? { first } : {}), ...log, trials }
        await appendFile(out, JSON.stringify(record) + '\n')
        console.log(
          id,
          numbers ? 'numeric' : 'ordinary',
          log.error ?? Math.round(log.done - Math.min(log.duration, log.ended)) + 'ms',
          log.frames.at(-1)?.controls?.join(',')
        )
      } catch (error) {
        if (errors.length) console.error(errors)
        throw error
      } finally {
        await page.close()
      }
    }
  }
} finally {
  for (const arm of arms) arm.server?.close()
  await browser.close()
}
