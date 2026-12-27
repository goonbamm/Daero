import { modelTurn, deviceStatus, openDevice, prepareAsset } from './device.js'
import { createMachine } from '../../public/program.js'

// Exercise the browser boundary without requiring a Chrome AI installation.
// These tests inject token streams. They do not measure model behavior.
const check = (condition, why) => {
  if (!condition) throw new Error(why)
}
const fails = async (fn, why) => {
  try {
    await fn()
  } catch {
    return
  }
  throw new Error(why)
}
function deferred() {
  let resolve
  const promise = new Promise((done) => {
    resolve = done
  })
  return { promise, resolve }
}
const wait = async (p) => {
  let id
  try {
    await Promise.race([
      p,
      new Promise((_, reject) => {
        id = setTimeout(() => reject(new Error('No event')), 3000)
      }),
    ])
  } finally {
    clearTimeout(id)
  }
}
const spoken = '정원을 가꿀 흙이 얼마나 필요할까'
const english = 'How much soil do I need for a bed?'
const formula =
  'app Soil\nnum Length = 5\nnum Width = 2\nnum Depth = 0.3\nshow Volume = Length*Width*Depth'
function setup({
  output = formula,
  model = 'available',
  translation = 'available',
  onTranslate,
  onCreate,
  onClone,
} = {}) {
  const prompts = [],
    teardown = [],
    translations = [],
    preamble = []
  const host = {
    LanguageModel: {
      async availability(o) {
        check(o.expectedInputs[0].languages[0] === 'en', 'Prompt language')
        return model
      },
      async create(o) {
        preamble.push(o.initialPrompts[0].content)
        onCreate?.()
        return {
          destroy() {
            teardown.push('model')
          },
          async clone({ signal }) {
            await onClone?.(signal)
            return {
              destroy() {
                teardown.push('copy')
              },
              async *promptStreaming(goal) {
                prompts.push(goal)
                if (typeof output === 'function') yield* output(goal)
                else for (const ch of output) yield ch
              },
            }
          },
        }
      },
    },
    Translator: {
      async availability(o) {
        check(o.sourceLanguage === 'ko' && o.targetLanguage === 'en', 'Translator pair')
        return translation
      },
      async create() {
        return {
          destroy() {
            teardown.push('translator')
          },
          async translate(text) {
            translations.push(text)
            return onTranslate ? onTranslate(text) : english
          },
        }
      },
    },
  }
  return { host, prompts, teardown, translations, preamble }
}
async function collect(stream) {
  const output = []
  for await (const value of stream) output.push(value)
  return output
}
function recorder(device, options = {}) {
  const events = [],
    done = deferred(),
    prepared = deferred()
  const turn = modelTurn({
    device,
    delay: 0,
    deadline: 1500,
    ...options,
    onChange: (event) => {
      events.push(event)
      if (event.phase === 'prepared') prepared.resolve()
      if (['complete', 'unsupported'].includes(event.phase)) done.resolve()
    },
  })
  return { events, turn, done: () => wait(done.promise), prepared: () => wait(prepared.promise) }
}

async function checkInstall() {
  let active = false
  let creates = 0,
    destroyed = 0,
    downloaded = false,
    listener
  const history = []
  const host = {
    navigator: {
      userActivation: {
        get isActive() {
          return active
        },
      },
    },
    LanguageModel: {
      async availability() {
        return downloaded ? 'available' : 'downloadable'
      },
      async create(o) {
        creates++
        check(o.initialPrompts == null, 'Setup does not prompt')
        o.monitor({
          addEventListener(key, fn) {
            check(key === 'downloadprogress', 'Unexpected event')
            listener = fn
          },
        })
        listener({ loaded: 0.471 })
        listener({ loaded: NaN })
        listener({ loaded: 1 })
        downloaded = true
        return {
          destroy() {
            destroyed++
          },
        }
      },
    },
  }
  const request = { host, name: 'model', progress: (percent) => history.push(percent) }
  await fails(() => prepareAsset(request), 'No model installation without activation')
  active = true
  await fails(() => prepareAsset({ ...request, name: 'translation' }), 'Translation unsupported')
  await fails(() => prepareAsset({ ...request, name: 'voice' }), 'Unknown asset')
  check(creates === 0, 'Only create on explicit activation')
  await prepareAsset(request)
  listener({ loaded: 0.32 })
  await prepareAsset(request)
  check(creates === 1 && destroyed === 1, 'No redundant setup and release on success')
  check(history.join(',') === '47,100', 'Display only finite progress from a live request')
  const controller = new AbortController()
  host.Translator = {
    async availability() {
      return 'downloading'
    },
    async create(o) {
      check(o.sourceLanguage === 'ko' && o.targetLanguage === 'en', 'Wrong pair')
      check(o.signal === controller.signal, 'Forward signal')
      controller.abort()
      return {
        destroy() {
          destroyed++
        },
      }
    },
  }
  await fails(
    () => prepareAsset({ host, name: 'translation', signal: controller.signal }),
    'Late cancellation'
  )
  check(destroyed === 2, 'Release a cancelled setup')
}

export async function checkDevice() {
  await checkInstall()
  check(!(await deviceStatus({})).en, 'Do not assume model availability')
  for (const model of ['downloadable', 'unavailable', 'downloading']) {
    const f = setup({ model })
    await fails(() => openDevice(f), 'No silent installation')
    check(!f.preamble.length, 'No accidental session')
  }
  const local = setup({ translation: 'downloadable' })
  const status = await deviceStatus(local.host)
  check(status.en && !status.ko, 'Do not send Korean directly to an English model')
  await fails(() => openDevice(local), 'No translator')
  const en = await openDevice({ ...local, language: 'en' })
  await fails(() => collect(en.generate(spoken)), 'Require translation')
  await fails(() => collect(en.generate('x'.repeat(201))), 'Input bound')
  await fails(() => collect(en.generate('bad\ninput')), 'Single line only')
  const apps = await collect(en.generate(english))
  check(apps.at(-1)?.source === formula && !local.translations.length, 'Direct English path')
  for (const example of local.preamble[0].split(/Example for .+\n/).slice(1)) createMachine(example)
  en.close()
  await fails(() => collect(en.generate(english)), 'No generation after close')
  const k = setup()
  const d = await openDevice(k)
  let tick = 0
  const r = recorder(d, { clock: () => ++tick })
  r.turn.replace('  ' + spoken.normalize('NFD') + ' ')
  await r.prepared()
  check(r.events.at(-1).speechLead === null, 'Partial text has no final time')
  r.turn.replace(spoken, true)
  await r.done()
  const result = r.events.at(-1)
  check(result.phase === 'complete' && result.speechLead < 0, 'Reuse exact prepared generation')
  check(
    k.prompts.length === 1 && k.prompts[0] === english && k.translations.join() === spoken,
    'One request per exact match'
  )
  check(r.events.filter((e) => e.phase === 'draft').length === 1, 'No form-only preview')
  const machine = createMachine(result.program.source)
  check(
    machine.view.at(-1).value === 3 && machine.set('Depth', 2) && machine.view.at(-1).value === 20,
    'Live formula edits'
  )
  await fails(() => r.turn.replace('another goal'), 'Closed utterance')
  d.close()
  d.close()
  check(k.teardown.join() === 'copy,model,translator', 'Release each owned session once')
  const a = setup({
    output:
      'app Dots\nstate dots=repeat(0,9)\ngrid Cells = 3, dots => dots=set(dots,i,1-it)\nshow Marked = sum(dots)',
  })
  const board = await openDevice(a)
  const b = recorder(board)
  b.turn.replace('나만의 점판을 하나 만들고 싶어')
  b.turn.replace('나만의 점판을 하나 만들고 싶어', true)
  await b.done()
  const grid = createMachine(b.events.at(-1).program.source)
  check(
    grid.press(0, 4) && grid.view.at(-1).value === 1 && grid.undo() && grid.view.at(-1).value === 0,
    'Grid action and undo'
  )
  board.close()
  for (const output of [
    'UNSUPPORTED',
    '<script>bad</script>',
    formula + '\ninvalid suffix',
    'app T\nnum R=4',
    'app T\nnum A=4\nshow R=7',
    'app T\nstate R=0\nbutton Add => R=R\nshow Z=R',
    'app T\nshow R=7',
    'app T\nlist R = [] => i=1',
    ' '.repeat(8200),
  ]) {
    const f = setup({ output })
    const device = await openDevice(f)
    const test = recorder(device)
    test.turn.replace(spoken, true)
    await test.done()
    const last = test.events.at(-1)
    check(
      last.phase === 'unsupported' && !last.program,
      'Reject invalid or incomplete output, including trailing junk'
    )
    device.close()
  }
  const start = deferred(),
    proceed = deferred(),
    finished = deferred()
  let calls = 0
  const slow = {
    async *generate(text, signal) {
      const n = ++calls
      if (n === 1) {
        start.resolve()
        await proceed.promise
        check(signal.aborted, 'Invalidate stale request')
        finished.resolve()
      }
      yield { type: 'program', source: formula.replace('5', String(n)) }
    },
  }
  const t = recorder(slow)
  t.turn.replace('In a group of three')
  await wait(start.promise)
  t.turn.replace('In a group of four', true)
  await t.done()
  proceed.resolve()
  await wait(finished.promise)
  check(
    calls === 2 &&
      t.events.at(-1).request.endsWith('four') &&
      t.events.at(-1).program.source.includes('Length = 2'),
    'Ignore stale tokens'
  )
  const bounded = recorder(slow)
  bounded.turn.replace('provisional one')
  await bounded.prepared()
  bounded.turn.replace('provisional two')
  for (let i = 0; i < 200 && bounded.events.at(-1).phase !== 'prepared'; i++)
    await new Promise((done) => setTimeout(done, 1))
  check(bounded.events.at(-1).phase === 'prepared', 'Second partial did not finish')
  bounded.turn.replace('provisional three')
  await new Promise((done) => setTimeout(done, 5))
  check(calls === 4, 'Two speculative sessions at most')
  bounded.turn.replace('provisional three', true)
  await bounded.done()
  check(calls === 5, 'Final hypothesis still executes')
  const hanging = {
    async *generate(text, signal) {
      yield { type: 'program', source: formula }
      await new Promise((done) => signal.addEventListener('abort', done, { once: true }))
    },
  }
  const timeout = recorder(hanging, { deadline: 10 })
  timeout.turn.replace(english, true)
  await timeout.done()
  check(
    timeout.events.at(-1).phase === 'unsupported' && !timeout.events.at(-1).program,
    'Timeout discards a partial app'
  )
  const abort = new AbortController()
  const late = setup({ onCreate: () => abort.abort() })
  await fails(() => openDevice({ ...late, signal: abort.signal }), 'Interrupted open')
  check(late.teardown.join() === 'model', 'Clean up partial open')
  const stop = deferred()
  const startClone = deferred()
  const during = setup({
    onClone() {
      startClone.resolve()
      return stop.promise
    },
  })
  const device = await openDevice(during)
  const task = collect(device.generate(spoken))
  await wait(startClone.promise)
  device.close()
  stop.resolve()
  await fails(() => task, 'No tokens from a late clone')
  check(
    during.teardown.join() === 'model,translator,copy',
    'Release clone that arrives after close'
  )
}
