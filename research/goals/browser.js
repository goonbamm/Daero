// Browser latency starts at the input event, or the measured end of the
// trimmed synthetic audio. The app never receives the judge, expected result,
// reference text or audio duration through the speech socket.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { once } from 'node:events'
import { join } from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { createApp } from '../../server.js'
import { localModel } from '../../local-model.js'
import { startSpeech } from '../../voice-bridge.js'
import { jsonl, hash } from '../generation/score.js'
import { verifies, live } from './probe.js'
const args = process.argv.slice(2)
const studyFile = args.find((x) => x.startsWith('--study='))?.slice(8)
const recordFile = args.find((x) => x.startsWith('--record='))?.slice(9)
if (studyFile && (!recordFile || !args.includes('--field') || args.includes('--write')))
  throw Error('Study requires --field and --record=... without --write')
const purpose = args.includes('--purpose')
if (purpose && !studyFile) throw Error('--purpose requires a study')
const questions = args.find((x) => x.startsWith('--questions='))?.slice(12)
if (questions != null && !['pilot', 'challenge', 'more', 'order', 'ending'].includes(questions))
  throw Error('Expected a question set (pilot, challenge, more, order, ending)')
const ranking = questions === 'order' || questions === 'ending'
const field = args.includes('--field') || !!questions
const speakers = args.includes('--speakers')
const everyday = args.includes('--everyday')
if (everyday && (!field || questions || speakers))
  throw Error('--everyday needs --field and already specifies the speakers')
if (speakers && !field) throw Error('--speakers needs --field')
const cases = await jsonl(
  studyFile ??
    new URL(
      questions
        ? '../questions/' + questions + '.jsonl'
        : everyday
          ? 'everyday.jsonl'
          : field
            ? 'field.jsonl'
            : 'wishes.jsonl',
      import.meta.url
    )
)
const workerPath = args.find((x) => x.startsWith('--worker='))?.slice(9)
const fieldScript = field
  ? (
      await build({
        entryPoints: [
          purpose
            ? 'research/purpose/dom.js'
            : studyFile
              ? 'research/sprint/judge.js'
              : questions
                ? 'research/questions/drive.js'
                : 'research/goals/drive.js',
        ],
        bundle: true,
        write: false,
        platform: 'browser',
      })
    ).outputFiles[0].text
  : null
const save = args.includes('--write')
const [lang, model, audio, refine] = args.filter((arg) => !arg.startsWith('--'))
const speech = Boolean(lang)
const zipformer = args.includes('--zipformer')
const early = args.includes('--early')
const review = args.find((x) => x.startsWith('--review='))?.slice(9)
const suite =
  (everyday ? 'everyday-' : '') +
  (speakers ? 'speakers-' : '') +
  (args.includes('--retest') ? 'retest-' : '') +
  (args.includes('--guarded') ? 'guarded-' : '') +
  (args.includes('--before') ? 'before-' : '') +
  (args.includes('--words') ? 'words-' : '') +
  (args.includes('--tail') ? 'tail-' : '') +
  (questions ? 'questions-' + questions + '-' : field ? 'field-' : '') +
  (speech
    ? (zipformer ? 'zipformer' : 'vosk') +
      '-' +
      lang +
      (review ? '-review' : '') +
      (early ? '-early' : '') +
      (refine ? '-refine' : '')
    : 'text')
if (
  speech &&
  questions &&
  (!['challenge', 'more', 'order', 'ending'].includes(questions) || lang !== 'ko')
)
  throw Error('Question audio uses the Korean rows of challenge, more, order or ending')
if (ranking && (!speech || workerPath))
  throw Error('Order probes use speech without a generation worker')
if (speech && (!model || !audio || !['ko', 'en'].includes(lang)))
  throw Error('Expected language, model and synthetic WAV directory')
const logs = []
let server,
  voice,
  browser,
  worker,
  meta = {},
  capture
if (workerPath && !field) throw Error('The wishes experiment isolates the in-browser path')

// Probe live controls after two animation frames, using the same functional
// contract as for recorded programs. Retain the results and check that a
// transcript revision has not discarded the user's work.
function setup(goal) {
  const { id } = goal
  const log = (window.study = {
    events: [],
    ready: null,
    finished: null,
    earliest: null,
    lost: 0,
    wrong: 0,
    refined: false,
  })
  let start,
    rev = 0,
    witness
  const now = () => Math.round((performance.now() - start) * 10) / 10
  const frame = () => new Promise((r) => requestAnimationFrame(r))
  async function update(text, final) {
    const epoch = ++rev
    const event = [now(), text]
    log.events.push(event)
    if (final) log.final = event[0]
    const clock = document.querySelector('#generation-elapsed')
    if (final && !clock.hidden) {
      log.started = now()
      while (!clock.hidden && now() - log.started < 200000) {
        if (
          !log.first &&
          document.querySelector(
            '#surface .program :is(.pg-input input,.pg-actions button,.pg-grid button,.pg-list button):enabled'
          )
        )
          log.first = now()
        await frame()
      }
      if (!clock.hidden) throw new Error('No terminal generation event')
      log.done = now()
    }
    await frame()
    await frame()
    if (epoch !== rev) return
    const app = document.querySelector('#surface .program')
    const at = now()
    if (goal.purpose) {
      const checkpoint = { at: epoch, ready: at }
      if (witness && !window.keptPurpose(witness, window.purposeView())) {
        log.lost++
        log.ready = log.finished = witness = null
        checkpoint.lost = true
      }
      if (app && !witness) {
        const reset = () => app.querySelector('.pg-back:last-child')?.click()
        if (log.wrong || log.lost) reset()
        witness = window.tryPurpose(goal)
        if (witness) {
          log.ready = at
          log.finished = now()
          log.earliest ??= log.finished
        } else {
          log.wrong++
          reset()
        }
      }
      checkpoint.finished = now()
      checkpoint.active = !!witness
      ;(log.checkpoints ??= []).push(checkpoint)
      if (final) {
        log.passed = !!witness
        log.terminal = window.purposeView()
        log.checked = now()
      }
      return
    }
    if (goal.speaker && goal.measures) {
      const { observed, entered, ranked } = window.observeEntry(goal, app, final)
      const completed = now()
      log.actions ??= []
      log.actions.push([epoch - 1, completed, observed, entered, ranked])
      if (log.entry != null && (!observed || entered)) log.lost++
      if (entered || !observed) {
        log.entry = observed ? completed : null
        log.finished = log.ready = null
      }
      if (!ranked) log.finished = log.ready = null
      else if (log.finished == null) {
        log.ready = at
        log.finished = completed
      }
      if (final) {
        log.passed = ranked
        log.checked = completed
      }
      return
    }
    const signature = () =>
      [
        ...app.querySelectorAll(
          '.pg-input input,.pg-value output,.pg-list .pg-cell,.pg-actions button' +
            (goal.measures ? ',table tr' : '')
        ),
      ].map((e) => JSON.stringify([e.ariaLabel, e.value, e.textContent, e.disabled, e.checked]))
    // Additional views/buttons may appear as the intent becomes clearer.
    // Every previously observed control, value and row must still be there.
    function retained() {
      if (!app) return false
      const now = signature()
      for (const old of witness) {
        const i = now.indexOf(old)
        if (i === -1) return false
        now.splice(i, 1)
      }
      return true
    }
    if (witness && !retained()) {
      log.lost++
      witness = null
      log.ready = log.finished = null
    }
    if (app && !witness) {
      const reset = () => app.querySelector('.pg-back:last-child')?.click()
      // Start from the initial state even when testing a revised app.
      if (log.lost || log.wrong) reset()
      const passed =
        goal.test || goal.measures || goal.vectors
          ? window.testField(goal)
          : window.judge(id, window.driver(app))
      if (passed) {
        log.ready = at
        log.finished = now()
        log.earliest ??= log.finished
        witness = signature()
      } else {
        log.wrong++
        reset()
      }
    }
    if (final) {
      log.passed = !!witness
      log.checked = now()
    }
  }
  window.paste = async (value) => {
    const input = document.querySelector('#text')
    start = performance.now()
    input.value = value
    input.dispatchEvent(new InputEvent('input', { bubbles: true }))
    document.querySelector('#prompt').requestSubmit()
    await update(value, true)
    return log
  }
  window.feed = async (wav) => {
    const ctx = new AudioContext({ sampleRate: 16000 })
    const stream = ctx.createMediaStreamDestination()
    stream.channelCount = 1
    const src = ctx.createBufferSource()
    src.buffer = await ctx.decodeAudioData(
      Uint8Array.from(atob(wav), (s) => s.charCodeAt(0)).buffer
    )
    src.connect(stream)
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        await ctx.resume()
        return stream.stream
      },
    })
    window.stopped = () => stream.stream.getTracks().every((t) => t.readyState === 'ended')
    src.onended = () => {
      log.ended = now()
      setTimeout(() => {
        if (!log.final && !log.candidate && !log.error) {
          log.flush = now()
          document.querySelector('#mic').click()
        }
      }, 2400)
    }
    window.GenletLocalSpeech = class extends window.GenletLocalSpeech {
      start() {
        const { onstart, onresult, onerror, onrefine, accept, review, suggest } = this
        const tail = this.tail
        this.tail = (partial, primary) => {
          const accepted = tail(partial, primary)
          if (accepted) log.tails = (log.tails ?? 0) + 1
          return accepted
        }
        this.suggest = (partial, primary) => {
          const accepted = suggest(partial, primary)
          if (accepted) log.suggestions = (log.suggestions ?? 0) + 1
          return accepted
        }
        this.onstart = () => {
          onstart()
          start = performance.now()
          log.duration = Math.round(src.buffer.duration * 1000)
          src.start()
        }
        this.onresult = (e) => {
          const begin = performance.now()
          onresult(e)
          if (goal.benchmark) {
            log.dispatch ??= []
            log.dispatch.push(Math.round((performance.now() - begin) * 10) / 10)
          }
          void update(e.results[0][0].transcript, e.results[0].isFinal)
        }
        this.onerror = (e) => {
          onerror(e)
          log.error = e.error
          log.passed = false
          log.finished = log.ready = null
        }
        this.onrefine = () => {
          log.refined = true
          onrefine()
        }
        this.review = (a, b, preferred) => {
          const changed = review(a, b, preferred)
          if (preferred) log.wordChoice = true
          if (this.wordChanged) log.wordChanged = true
          log.review = [now(), a, b, changed, this.quantityChanged]
          return changed
        }
        this.accept = (t) => {
          if (this.finishing) log.candidate = [now(), t]
          return accept(t)
        }
        return super.start()
      }
    }
  }
}

async function trial(goal, speaker, origin) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    if (field) await page.addInitScript({ content: fieldScript })
    await page.addInitScript({
      content: 'window.judge=' + verifies.toString() + ';window.driver=' + live.toString(),
    })
    await page.goto(origin)
    await page.waitForSelector('#surface .program')
    await page.click('#other')
    await page.click('#examples .tracker')
    if (worker) await page.waitForSelector('#worker-note')
    if (studyFile) {
      const { request, meaning, ...probe } = goal
      // A purpose trial needs only the operation to exercise. The id,
      // speaker, synthesis seed, brief and expected wording stay outside.
      await page.evaluate(
        setup,
        purpose
          ? { group: goal.group, task: goal.task, purpose: true, benchmark: true }
          : { ...probe, benchmark: true }
      )
    } else await page.evaluate(setup, goal)
    // After timing & the terminal snapshot, inspect the same source a user
    // can export. Neither the scorer nor the app is given an expected program.
    const source = () =>
      page.evaluate(() => {
        document.querySelector('#code').click()
        const app = JSON.parse(document.querySelector('dialog pre').textContent)
        return app.find((spec) => spec.type === 'program')?.source ?? null
      })
    if (!speaker) {
      const data = await page.evaluate((value) => window.paste(value), goal.request)
      if (purpose) data.source = await source()
      assert.deepEqual(errors, [])
      return data
    }
    await page.waitForFunction(() => !!window.GenletLocalSpeech)
    await page.selectOption('#speech-language', 'server')
    const wav = await readFile(join(audio, goal.id + '-' + speaker + '.wav'))
    await page.evaluate((w) => window.feed(w), wav.toString('base64'))
    await page.click('#mic')
    await page.waitForFunction(
      () => window.study.ended && (window.study.checked || window.study.error),
      undefined,
      { timeout: worker ? 250000 : 60000 }
    )
    const data = await page.evaluate(() => window.study)
    if (studyFile) {
      data.audioHash = hash(wav)
      if (purpose) data.source = await source()
      else
        data.terminal = await page.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              '#surface .program :is(.pg-input input,.pg-value output,.pg-actions button,.pg-list .pg-cell)'
            ),
            (el) => [el.ariaLabel, el.value ?? el.textContent]
          )
        )
    }
    assert.ok(await page.evaluate(() => window.stopped()))
    assert.equal(await page.getAttribute('#mic', 'aria-pressed'), 'false')
    if ((speakers || everyday) && data.passed) {
      // This device-side proxy is independent of the synthetic behavioral
      // witness. Collect only the displayed offsets, never the microphone.
      await page.click('#metric')
      const metrics = await page.locator('.voice-reading').allTextContents()
      assert.equal(metrics.length, 3, goal.id)
      data.displayed = metrics.map((line) => {
        const m = line.replaceAll(',', '').match(/(?:· (동시)|· (\d+)ms (전|후))$/)
        assert.ok(m, line)
        return m[1] ? 0 : Number(m[2]) * (m[3] === '전' ? -1 : 1)
      })
    }
    assert.deepEqual(errors, [])
    return data
  } finally {
    await page.close()
  }
}

try {
  if (workerPath) {
    const threads = Number(process.env.GENLET_THREADS ?? 2)
    const engine = localModel({
      path: workerPath,
      threads,
      python: process.env.PYTHON,
      onEvent(p) {
        if (p.token) capture[p.formula ? 'formula' : 'raw'] += p.token
      },
    })
    worker = {
      close: engine.close,
      async *generate(args) {
        assert.deepEqual(args.previous, [])
        capture = { text: args.text, raw: '', formula: '', source: null }
        let last
        for await (const spec of engine.generate(args)) {
          last = spec.source
          yield spec
        }
        capture.source = last
      },
    }
    const fingerprint = async (p) => hash(await readFile(new URL(p, import.meta.url)))
    meta = {
      editable: true,
      model: workerPath.split('/').at(-1),
      threads,
      ...(await engine.warm()),
      classifier: await fingerprint('../../public/goal-weights.js'),
      effects: await fingerprint('../../public/effect-weights.js'),
      prompt: await fingerprint('../../examples/model/designer.txt'),
      calculation: await fingerprint('../../examples/model/expression.txt'),
    }
  }
  meta.measures = hash(await readFile(new URL('../../public/measure-weights.js', import.meta.url)))
  if (questions) {
    meta.questions = questions
    meta.slots = hash(await readFile(new URL('../../public/slot-weights.js', import.meta.url)))
    meta.planner = hash(await readFile(new URL('../../public/questions.js', import.meta.url)))
  }
  if (speech)
    voice = await startSpeech({
      model,
      refine,
      review,
      language: lang,
      zipformer,
      early,
      tail: args.includes('--tail'),
      words: args.includes('--words'),
      python: process.env.PYTHON,
    })
  server = createApp({ voice, worker, ai: false }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  for (const [i, goal] of cases.entries()) {
    if (speech && (!field || questions) && !goal.id.startsWith(lang + '-')) continue
    const pair = speakers ? ['F4', 'M4'] : ['F1', 'M1']
    for (const speaker of speech
      ? field
        ? [goal.speaker ?? pair[i % 2]]
        : ['F2', 'M2']
      : [null]) {
      capture = undefined
      const row = await trial(goal, speaker, origin).catch((error) => {
        if (!studyFile) throw error
        return { passed: false, events: [], error: error.name }
      })
      if (worker) {
        assert.equal(!!row.started, !!capture)
        if (capture) assert.equal(capture.text, row.events.at(-1)[1].trim())
      }
      console.log(
        goal.id,
        speaker ?? '',
        row.passed
          ? Math.round(
              row.finished -
                (studyFile && speech ? Math.min(row.ended, row.duration) : (row.ended ?? 0))
            ) + 'ms'
          : 'miss',
        row.lost,
        ...(ranking
          ? [
              row.entry == null
                ? 'no entry'
                : Math.round(row.entry - Math.min(row.ended, row.duration)) + 'ms entry',
            ]
          : []),
        row.events.at(-1)?.[1]
      )
      logs.push({ id: goal.id, speaker, ...row, capture })
    }
  }
  if (studyFile) {
    const measurements = {
      version: browser.version(),
      synthetic: speech,
      zipformer,
      early,
      review: !!review,
      refine: !!refine,
      tail: args.includes('--tail'),
      words: args.includes('--words'),
      worker: !!worker,
      ...(purpose ? { purpose: true } : {}),
      corpusHash: hash(await readFile(studyFile)),
      logs,
    }
    await writeFile(recordFile, JSON.stringify(measurements, null, purpose ? 0 : 2) + '\n', {
      flag: 'wx',
    })
  }
  if (save) {
    if (questions) {
      const { snapshots } = await import('./timeline.js')
      const snapshot = snapshots(logs)
      for (const [i, row] of logs.entries()) {
        // Capture terminal output from the identical planner on this run.
        row.source = snapshot.states[snapshot.rows[i].at(-1)]?.specs[0]?.source ?? null
      }
    }
    await writeFile(
      new URL(
        (questions ? '../results/questions/' : '../results/goals/') + suite + '.json',
        import.meta.url
      ),
      JSON.stringify(
        { suite, version: browser.version(), synthetic: speech, ...meta, logs },
        null,
        2
      ) + '\n'
    )
  }
  if (!speech && !field)
    assert.ok(
      logs.every((r) => r.passed),
      'Some goal controls failed'
    )
} finally {
  await browser?.close()
  server?.close()
  server?.closeAllConnections()
  voice?.close()
  worker?.close()
}
