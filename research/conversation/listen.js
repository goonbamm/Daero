// Exercise the normal main app and its local microphone adapter. Only the
// waveform enters the live page. The final question, expected behavior,
// speaker ID and ASR configuration are not provided to the planner.
import { createApp } from '../../server.js'
import { startSpeech } from '../../voice-bridge.js'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { readFile, appendFile, writeFile, readdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { digest } from '../fields/corpus.js'
import { readRows } from '../fields/study.js'
import { snapshot, confirmPage } from './screen.js'
import { timeline } from './timing.js'

// The server delivers modules from public/, not the single-file build.
// Fingerprint the live sources and the two local transducers separately.
async function sources(models) {
  const identify = async (dir, files) => {
    const rows = []
    for (const file of files.sort()) rows.push([file, digest(await readFile(join(dir, file)))])
    return digest(JSON.stringify(rows))
  }
  const list = (await readdir('public', { withFileTypes: true }))
    .filter((x) => x.isFile() && /\.(js|html|css|svg|webp)$/.test(x.name))
    .map((x) => 'public/' + x.name)
  list.push(
    'server.js',
    'voice-bridge.js',
    ...['local.js', 'pcm.js', 'server.py', 'zipformer.py', 'tail.py', 'operators.txt'].map(
      (x) => 'examples/voice/' + x
    )
  )
  const graphs = {}
  for (const dir of ['zip-stream', 'zip-batch'])
    graphs[dir] = await identify(
      join(models, dir),
      (await readdir(join(models, dir))).filter(
        (x) => x.endsWith('.int8.onnx') || x === 'tokens.txt'
      )
    )
  return { live: await identify('.', list), graphs }
}

async function listen(wav) {
  const ctx = new AudioContext({ sampleRate: 16000 })
  const src = ctx.createBufferSource(),
    dest = ctx.createMediaStreamDestination()
  dest.channelCount = 1
  src.buffer = await ctx.decodeAudioData(Uint8Array.from(atob(wav), (c) => c.charCodeAt(0)).buffer)
  src.connect(dest)
  Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
    value: async () => {
      await ctx.resume()
      return dest.stream
    },
  })
  window.tracksOff = () => dest.stream.getTracks().every((t) => t.readyState === 'ended')
  const mic = document.getElementById('mic')
  const log = (window.trial = {
    duration: Math.round(src.buffer.duration * 1000),
    events: [],
    frames: [],
    proposals: [],
  })
  let start, frame
  const now = () => Math.round(10 * (performance.now() - start)) / 10
  src.onended = () => {
    log.ended = now()
    setTimeout(() => {
      if (!log.endpoint && !log.error && mic.getAttribute('aria-pressed') === 'true') {
        log.flush = now()
        mic.click()
      }
    }, 2400)
  }
  window.GenletLocalSpeech = class extends window.GenletLocalSpeech {
    start() {
      const { onstart, onresult, onerror, onend } = this
      this.onstart = () => {
        onstart()
        start = performance.now()
        src.start()
      }
      for (const kind of ['tail', 'suggest', 'review']) {
        const decide = this[kind]
        if (!decide) continue
        this[kind] = (...args) => {
          const time = now()
          const accepted = decide(...args)
          log.proposals.push({ kind, time, args, accepted })
          return accepted
        }
      }
      this.onresult = (e) => {
        const time = now()
        const r = e.results[0]
        onresult(e)
        if (r.isFinal) log.endpoint ??= time
        const event = log.events.length
        log.events.push({ time, raw: r[0].transcript, final: r.isFinal, dispatched: now() })
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            if (event !== log.events.length - 1) return
            const screen = window.readScreen()
            log.frames.push({ event, screen, at: now() })
            if (r.isFinal) log.done = now()
          })
        })
      }
      this.onerror = (e) => {
        log.error = e.error
        log.endpoint = now()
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

async function serve(mode, dir) {
  const voice = await startSpeech({
    model: join(dir, 'zip-stream'),
    review: join(dir, 'zip-batch'),
    zipformer: true,
    language: 'ko',
    early: true,
    tail: true,
    drafts: mode === 'drafts',
    operators: mode === 'drafts',
    python: process.env.PYTHON || 'python3',
  })
  try {
    const app = createApp({ voice, ai: false }).listen(0, '127.0.0.1')
    await once(app, 'listening')
    return {
      origin: 'http://127.0.0.1:' + app.address().port,
      close() {
        app.close()
        app.closeAllConnections()
      },
    }
  } catch (e) {
    voice.close()
    throw e
  }
}

async function record(browser, origin, row, audio) {
  const page = await browser.newPage({ locale: 'ko-KR', reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith(origin + '/')) errors.push('off-origin')
  })
  await page.addInitScript({ content: 'window.readScreen=' + snapshot.toString() })
  try {
    await page.goto(origin)
    await page.waitForFunction(() => !!window.GenletLocalSpeech)
    await page.selectOption('#speech-language', 'server')
    await page.evaluate(listen, audio.toString('base64'))
    await page.click('#mic')
    await page.waitForFunction(
      () => window.trial.ended && (window.trial.error || window.trial.done),
      null,
      { timeout: 42000 }
    )
    const log = await page.evaluate(() => window.trial)
    assert.ok(await page.evaluate(() => window.tracksOff()))
    let source = null,
      actions = { reason: 'no response', passed: 0 }
    if (!log.error) {
      const screen = log.frames.at(-1)?.screen
      assert.deepEqual(await page.evaluate(snapshot), screen)
      for (const { screen, event } of log.frames)
        assert.equal(screen.text, log.events[event].raw.trim())
      const observed = await confirmPage(page, row.query, screen)
      source = observed.source
      actions = observed.actions
    }
    assert.deepEqual(errors, [])
    return { ...log, source, actions }
  } finally {
    await page.close()
  }
}

const [manifest, dir, prefix, ...args] = process.argv.slice(2)
if (!prefix || !process.env.MODELS)
  throw Error('Expected MODELS and QUESTIONS AUDIO_DIRECTORY OUTPUT_PREFIX')
const modes = args.includes('--pair')
  ? ['standard', 'drafts']
  : [args.includes('--drafts') ? 'drafts' : 'standard']
const rows = readRows(manifest)
const build = await sources(process.env.MODELS)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const arms = []
const readAudio = ({ id, speaker }) => readFile(join(dir, id + '-' + speaker + '.wav'))
try {
  for (const mode of modes) {
    const path = prefix + '-' + mode + '.jsonl'
    const meta = {
      kind: 'speech',
      synthetic: true,
      mode,
      paired: modes.length > 1,
      chromium: browser.version(),
      cpu: cpus()[0].model,
      goals: digest(await readFile(manifest)),
      ...build,
      count: rows.length,
    }
    let done = 0
    if (args.includes('--resume')) {
      const [head, ...prior] = readRows(path)
      assert.deepEqual(head, meta)
      for (const log of prior) {
        assert.equal(log.id, rows[done].id)
        assert.equal(log.wav, digest(await readAudio(rows[done])))
        done++
      }
    } else await writeFile(path, JSON.stringify(meta) + '\n', { flag: 'wx' })
    const server = await serve(mode, process.env.MODELS)
    arms.push({ server, path, mode, done })
  }
  for (const [i, row] of rows.entries()) {
    const { id, speaker, query } = row
    const wav = await readAudio(row)
    const order = Math.floor(i / 2) % 2 ? [...arms].reverse() : arms
    for (const [position, arm] of order.entries()) {
      if (i < arm.done) continue
      const log = await record(browser, arm.server.origin, row, wav)
      const result = { id, speaker, first: position === 0, wav: digest(wav), ...log }
      await appendFile(arm.path, JSON.stringify(result) + '\n')
      const { stable, usable } = timeline(result, query)
      console.log(
        arm.mode,
        id,
        stable,
        usable.map(Number).join(''),
        log.actions.reason ?? log.actions.passed
      )
    }
  }
} finally {
  for (const { server } of arms) server.close()
  await browser.close()
}
