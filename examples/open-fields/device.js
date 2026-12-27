// Optional local inference in a browser with a resident Prompt API model.
// No inference endpoints, secrets, automatic downloads or personal records.
// The model produces data for the original bounded interpreter.
import { programStream } from '../../program-model.js'
import { createMachine } from '../../public/program.js'

const languages = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
}
const pair = { sourceLanguage: 'ko', targetLanguage: 'en' }
const instruction = [
  'Infer a minimal offline app for the problem in the next message. Infer missing facts as editable fields. Never claim access to other apps, sensors or live data. For requests that require them, medical advice or sending money, write UNSUPPORTED.',
  'Write ONLY the executable lines below, no Markdown. One app with a short title. Define names before use. Use short English identifiers. Prefer 3-7 lines. State is hidden, inputs are editable, show is reactive. Only actions change data. Never output JavaScript, HTML or comments.',
  'Use numbers, arrays, double quoted text, indexing, + - * / % **, comparisons, && ||, x?y:z, min, max, ceil, abs, floor, sqrt, round, sum, mean, len, append(a,v), remove(a,i), set(a,i,v), repeat(x,n), range(n), map(a,expression using it and i), filter(a,condition using it and i). No methods or properties. Use constants only for supplied quantities or common conversions.',
  'A button or list row writes assignments in sequence, separated by semicolons. A clicked row has index i and value it. Display a result or changing state.',
  'Example for a calculation',
  'app Boxes',
  'num Units = 15',
  'num Capacity = 6',
  'show Needed = Capacity>0 ? ceil(Units/Capacity) : 0',
  'Example for reversible records',
  'app Samples',
  'text Site = ""',
  'num Depth = 1',
  'state logs = []',
  'button Record if Site!="" => logs=append(logs,[Site,Depth])',
  'list Remove = logs => logs=remove(logs,i)',
  'show Deepest = len(logs)>0 ? max(map(logs,it[1])) : 0',
  'Example for a custom rule',
  'app Turn',
  'state score = 0',
  'button Win => score+=3',
  'button Spend if score>=2 => score-=2',
  'show Points = score',
].join('\n')

async function available(service, options) {
  if (!service?.availability || !service?.create) return 'unavailable'
  try {
    return await service.availability(options)
  } catch {
    return 'unavailable'
  }
}

export async function deviceStatus(host = globalThis) {
  const [model, translation] = await Promise.all([
    available(host.LanguageModel, languages),
    available(host.Translator, pair),
  ])
  return {
    model,
    translation,
    en: model === 'available',
    ko: model === 'available' && translation === 'available',
  }
}

const release = (object) => {
  try {
    object?.destroy()
  } catch {}
}
const check = (signal) => {
  if (signal?.aborted) throw new Error('Cancelled')
}
// Installation is intentionally separate from availability and inference.
// The caller must bind *one* asset to each explicit browser user gesture.
export async function prepareAsset({ host = globalThis, name, signal, progress } = {}) {
  if (name !== 'model' && name !== 'translation') throw new Error('Unknown asset')
  check(signal)
  const model = name === 'model'
  const api = model ? host.LanguageModel : host.Translator
  const options = model ? languages : pair
  const state = await available(api, options)
  check(signal)
  if (state === 'available') return
  if (!['downloadable', 'downloading'].includes(state)) throw new Error('Asset unavailable')
  if (!host.navigator?.userActivation?.isActive)
    throw new Error('Requires an explicit user gesture')
  let alive = true
  let session
  try {
    session = await api.create({
      ...options,
      signal,
      monitor(m) {
        m.addEventListener('downloadprogress', (e) => {
          if (alive && !signal?.aborted && Number.isFinite(e.loaded))
            progress?.(Math.round(100 * Math.min(1, Math.max(0, e.loaded))))
        })
      },
    })
    check(signal)
    if ((await available(api, options)) !== 'available') throw new Error('Asset not ready')
    check(signal)
  } finally {
    alive = false
    release(session)
  }
}

export async function openDevice({ host = globalThis, language = 'ko', signal } = {}) {
  if (!['ko', 'en'].includes(language)) throw new Error('Unsupported input language')
  const status = await deviceStatus(host)
  check(signal)
  // Normal use requires a resident model. It cannot initiate installation.
  if (!status[language]) throw new Error('On-device models unavailable')
  let model,
    translator,
    closed = false
  const copies = new Set()
  function close() {
    if (closed) return
    closed = true
    signal?.removeEventListener('abort', close)
    for (const copy of copies) release(copy)
    copies.clear()
    release(model)
    release(translator)
  }
  try {
    model = await host.LanguageModel.create({
      ...languages,
      initialPrompts: [{ role: 'system', content: instruction }],
      signal,
    })
    check(signal)
    if (language === 'ko') translator = await host.Translator.create({ ...pair, signal })
    check(signal)
    if (!model?.clone || (language === 'ko' && !translator?.translate))
      throw new Error('Unsupported device session')
    signal?.addEventListener('abort', close, { once: true })
  } catch (error) {
    close()
    throw error
  }

  async function* generate(text, cancel) {
    function guard() {
      check(cancel)
      if (closed) throw new Error('Closed device')
    }
    guard()
    if (
      typeof text !== 'string' ||
      !text.trim() ||
      text.length > 200 ||
      /[\u0000-\u001f\u007f]/.test(text)
    )
      throw new Error('Invalid request')
    if (language === 'en' && /\p{Script=Hangul}/u.test(text))
      throw new Error('Translation required')
    const goal = translator ? await translator.translate(text, { signal: cancel }) : text
    guard()
    if (typeof goal !== 'string' || !goal.trim() || goal.length > 480)
      throw new Error('No translation')
    // Keep model context separate for every replacement hypothesis. Never
    // include the previous output, form values or the transcript history.
    const copy = await model.clone({ signal: cancel })
    copies.add(copy)
    try {
      guard()
      const tokens = await copy.promptStreaming(goal, { signal: cancel })
      const bounded = async function* () {
        let size = 0,
          n = 0
        for await (const token of tokens) {
          guard()
          if (typeof token !== 'string' || (size += token.length) > 8192 || ++n > 2048)
            throw new Error('Output limit')
          yield token
        }
        guard()
      }
      for await (const spec of programStream(bounded(), { assist: true })) {
        guard()
        yield spec
      }
    } finally {
      if (copies.delete(copy)) release(copy)
    }
  }
  return Object.freeze({ generate, close, language })
}

// Try a few real transitions on a throwaway instance before showing a
// proposal. At least one visible derived value must change. A dynamic
// response does not establish that this solves the requested problem.
function operable(spec) {
  if (spec?.type !== 'program') return false
  const probe = createMachine(spec.source)
  const displays = new Set(['show', 'meter', 'list', 'table', 'grid', 'draw', 'chart'])
  const read = () =>
    JSON.stringify(probe.view.filter((v) => displays.has(v.kind)).map((v) => v.value))
  const initial = read()
  if (initial === '[]') return false
  let remaining = 14
  const actions = () => {
    for (const v of probe.view) {
      if (!v.interactive || v.enabled === false) continue
      if (!['button', 'draw'].includes(v.kind) && !v.value?.length) continue
      if (remaining-- <= 0) return false
      try {
        if (v.kind === 'draw') probe.press(v.id, 35, 40)
        else probe.press(v.id, 0)
        if (read() !== initial) return true
      } catch {}
    }
    return false
  }
  if (actions()) return true
  for (const field of probe.view) {
    const v = probe.view[field.id]
    let next
    switch (v.kind) {
      case 'num':
        next = v.value !== 1 ? 1 : 3
        break
      case 'slider':
        next = v.value !== v.lo ? v.lo : v.hi
        break
      case 'text':
        next = v.value === 'Test' ? 'One' : 'Test'
        break
      case 'choice':
        next = v.options.find((x) => x !== v.value)
        break
      case 'check':
        next = !v.value
        break
      default:
        continue
    }
    if (remaining-- <= 0) return false
    try {
      probe.set(v.label, next)
      if (read() !== initial) return true
    } catch {}
  }
  return actions()
}

// Coordinate one utterance. An exact final transcript can reuse work
// performed while the speaker was still talking. A changed word, number or
// punctuation creates a different job. The caller owns any visible edits.
export function modelTurn({
  device,
  onChange,
  delay = 180,
  deadline = 30000,
  clock = () => performance.now(),
}) {
  if (!device?.generate || typeof onChange !== 'function')
    throw new TypeError('Missing model or callback')
  const key = (value) => value.normalize('NFC').trim()
  let active = null,
    locked = false,
    previews = 0
  if (!Number.isFinite(delay) || delay < 0 || !Number.isFinite(deadline) || deadline <= 0)
    throw new TypeError('Invalid timing')
  function publish(job, phase) {
    if (active !== job) return
    onChange(
      Object.freeze({
        phase,
        request: job.text,
        program: job.last,
        started: job.started,
        ready: job.ready,
        completed: job.completed,
        final: job.final,
        speechLead: job.final != null && job.completed != null ? job.completed - job.final : null,
      })
    )
  }
  function cancel() {
    const prior = active
    active = null
    if (prior) {
      clearTimeout(prior.timer)
      clearTimeout(prior.timeout)
      prior.abort.abort()
    }
  }
  function fail(job) {
    if (active !== job || job.settled) return
    job.settled = true
    job.last = null
    clearTimeout(job.timeout)
    job.abort.abort()
    publish(job, job.final == null ? 'waiting' : 'unsupported')
  }
  async function start(job) {
    if (active !== job || job.started != null) return
    clearTimeout(job.timer)
    job.started = clock()
    if (job.final == null) previews++
    job.timeout = setTimeout(() => fail(job), deadline)
    publish(job, 'generating')
    try {
      let complete = null
      for await (const spec of device.generate(job.text, job.abort.signal)) {
        if (active !== job || job.settled) return
        complete = spec
        if (!operable(spec)) continue
        job.ready ??= clock()
        job.last = spec
        publish(job, 'draft')
      }
      if (active !== job || job.settled) return
      if (!job.last || job.last !== complete) return fail(job)
      job.settled = true
      clearTimeout(job.timeout)
      job.completed = clock()
      publish(job, job.final == null ? 'prepared' : 'complete')
    } catch {
      fail(job)
    }
  }
  function replace(text, final = false) {
    if (locked) throw new Error('Utterance is closed')
    if (typeof text !== 'string' || text.length > 200 || /[\u0000-\u001f\u007f]/.test(text)) {
      cancel()
      throw new TypeError('Invalid utterance')
    }
    const clean = key(text)
    const at = clock()
    locked = Boolean(final)
    if (active?.text === clean && !(active.settled && !active.last && final)) {
      if (!final) return
      active.final = at
      if (active.completed != null) publish(active, 'complete')
      else if (active.started == null) void start(active)
      return
    }
    cancel()
    const job = (active = {
      text: clean,
      abort: new AbortController(),
      started: null,
      completed: null,
      ready: null,
      final: final ? at : null,
      last: null,
      settled: false,
    })
    if (!clean) {
      job.settled = true
      publish(job, final ? 'unsupported' : 'waiting')
      return
    }
    publish(job, 'waiting')
    if (final) void start(job)
    else if (clean.length >= 8 && previews < 2) job.timer = setTimeout(() => void start(job), delay)
  }
  return Object.freeze({
    replace,
    cancel() {
      locked = true
      cancel()
    },
  })
}
