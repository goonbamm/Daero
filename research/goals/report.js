// Validate committed evidence without a browser, an inference runtime or keys.
// Timings are observations. Replay rechecks traces and semantics, never the clock.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { programStream } from '../../program-model.js'
import { equationProgram } from '../../equation-model.js'
import { normalizeWon, missingAmounts, amountsIn } from '../../public/ground.js'
import { plan, createMachine } from '../../public/index.js'
import { jsonl, hash } from '../generation/score.js'
import { passes } from '../generation/probe.js'
import { checkOpen } from './open.js'
import { interpretation } from './contract.js'
import { checkTransfer } from './transfer.js'
import { verifies, virtual } from './probe.js'
import { interactive, spoken, stage, distribution } from './statistics.js'
import { replayFrames } from './timeline.js'

const file = (p) => new URL(p, import.meta.url)
const read = (p) => readFile(file(p), 'utf8')
const data = (p) => '../results/goals/' + p
const set = (name) => jsonl(file(name + '.jsonl'))
const log = (name) => set(data(name))
const print = (tag, summary) => console.log(tag, JSON.stringify(summary))
const originals = [...(await set('../generation/prompts')), ...(await set('../generation/holdout'))]
const wishes = await set('wishes')
const transfer = await set('transfer')
const open = await set('open')
const fresh = await set('fresh')
const field = await set('field')
const everyday = await set('everyday')
const formulas = await set('formulas')
const models = '../../examples/model/'
const grammar = await read(models + 'program.gbnf')
const classifier = hash(await read('../../public/goal-weights.js'))
const measures = hash(await read('../../public/measure-weights.js'))
const effects = hash(await read('../../public/effect-weights.js'))
const same = (rows, cases) =>
  assert.deepEqual(
    rows.map((r) => r.id),
    cases.map((c) => c.id)
  )
const count = (rows, fn) => rows.filter(fn).length
const ordered = (values) => {
  let last = 0
  for (const v of values.filter((x) => x != null)) {
    assert.ok(Number.isFinite(v) && v >= last, JSON.stringify(values))
    last = v
  }
}

async function replay(text, assist = false) {
  const parts = []
  try {
    for await (const { source } of programStream([text], { assist })) parts.push(source)
    return { parts, source: parts.at(-1) }
  } catch {
    return { parts, source: null }
  }
}
function prefixes(observed, parts, completed) {
  // Failed transports can end in the middle of a line. Only a verified
  // terminal marker authorizes treating that final line as complete.
  if (completed) assert.equal(parts.length, observed.length)
  assert.deepEqual(
    observed.map((p) => p[1]),
    parts.slice(0, observed.length).map(hash)
  )
}
function wish(row, source) {
  return !!source && verifies(row.id, virtual(createMachine(source)))
}

async function auditInteractive(name, cases) {
  const [meta, ...rows] = await log(name)
  const pilot = name === 'combined'
  const novel = ['open', 'fresh', 'open-retest', 'fresh-retest', 'fresh-full', 'everyday'].includes(
    name
  )
  assert.equal(!!meta.everyday, name === 'everyday')
  assert.equal(!!meta.direct, name === 'fresh-full')
  if (meta.measures) {
    assert.equal(meta.measures, measures)
    assert.equal(meta.effects, effects)
    assert.equal(meta.fresh, name.startsWith('fresh'))
  }
  assert.equal(meta.replay, false)
  if (meta.offline) assert.equal(meta.effects, effects)
  else assert.equal(meta.ready, true)
  assert.equal(meta.grammar, hash(grammar))
  assert.equal(meta.prompt, hash(await read(pilot ? 'combined.txt' : models + 'designer.txt')))
  if (!pilot) {
    assert.equal(meta.open, novel)
    assert.equal(meta.calculation, hash(await read(models + 'expression.txt')))
    if (!meta.offline) assert.ok(meta.formulaCached > 0)
  }
  assert.equal(meta.classifier, classifier)
  same(rows, cases)
  for (const [i, row] of rows.entries()) {
    const { id, route, ui, source } = row
    const sample = cases[i]
    assert.ok(ui.done > 0 && ui.painted > 0 && ui.finished > 0)
    ordered([ui.first, ui.done, ui.painted, ui.finished])
    assert.equal(ui.generated, route === 'model')
    assert.equal(typeof ui.passed, 'boolean')
    if (meta.direct) {
      assert.equal(route, 'model')
      assert.equal(row.formula, undefined)
      if (source)
        assert.equal(!!ui.blocked, !!missingAmounts(amountsIn(sample.request), source).length, id)
      if (ui.blocked) assert.equal(ui.passed, false)
    }
    if (route === 'model') {
      ordered([row.firstToken, ...row.prefixes.map((pair) => pair[0]), row.workerDone, ui.done])
      const short = row.formula && !row.text && row.workerDone
      const input = meta.editable ? normalizeWon(sample.request) : sample.request
      const expr = short
        ? equationProgram(input, row.formula, { editable: !!meta.editable })?.source
        : null
      const result = short ? { source: expr, parts: [expr] } : await replay(row.text, !pilot)
      prefixes(row.prefixes, result.parts, row.workerDone)
      assert.equal(source, row.workerDone ? result.source : null, id)
      if (row.workerDone) assert.ok(source)
    } else {
      assert.equal(route, 'local')
      // An ordinary catalog surface or a deferred request has no program
      // source. It cannot pass the generated-app contract.
      if (!source) {
        assert.equal(ui.passed, false)
        assert.equal(row.vm, false)
      }
      if (meta.offline) assert.equal(plan(sample.request)?.[0]?.source, source, id)
    }
    assert.equal(row.vm, novel ? checkOpen(sample, source) : passes(id, source), id)
    if (ui.passed) assert.ok(ui.first != null && source, id)
  }
  if (!meta.offline) print(name + ' setup ms', meta.loadMs)
  print(name, interactive(rows))
  if (name.startsWith('fresh') || name === 'everyday') {
    print('  familiar', interactive(rows.slice(0, 8)))
    print('  new combinations', interactive(rows.slice(8, 12)))
    print('  open challenges', interactive(rows.slice(12)))
    if (name === 'everyday')
      print(
        '  known display mismatches',
        rows.filter((r, i) => r.ui.passed && interpretation(cases[i], r.source)).map((r) => r.id)
      )
  } else if (novel) {
    print('  related', interactive(rows.slice(0, 12)))
    print('  new calculations', interactive(rows.slice(12)))
  }
  for (const key of ['local', 'model', 'formula', 'retry', 'full']) {
    const selected = rows.filter((r) => (key === 'model' ? r.route === 'model' : stage(r) === key))
    if (selected.length) print('  ' + key, interactive(selected))
  }
  print(
    '  misses',
    rows.filter((r) => !r.ui.passed).map((r) => r.id)
  )
}

async function auditModel(name, cases, judge, instructions) {
  const [meta, ...rows] = await log(name)
  same(rows, cases)
  assert.equal(meta.grammarHash, hash(grammar))
  assert.equal(meta.instructionHash, hash((await read(models + instructions + '.txt')).trim()))
  let valid = 0,
    passed = 0
  for (const [i, row] of rows.entries()) {
    ordered([row.firstMs, ...(row.linesMs ?? []), row.doneMs])
    const result = row.route === 'local' ? { source: row.specs[0].source } : await replay(row.text)
    const success = row.route === 'local' || row.status === 'ok'
    if (row.validated) prefixes(row.validated, result.parts, success)
    if (!success || !result.source) continue
    valid++
    if (judge(cases[i], result.source)) passed++
  }
  print(name, {
    n: rows.length,
    valid,
    passed,
    done: distribution(rows.map((r) => r.doneMs)),
    slow: distribution(rows.filter((r) => r.route === 'model').map((r) => r.doneMs)),
  })
}

async function auditRuns() {
  for (const name of ['short', 'formula-0.8', 'formula-2', 'formula-4', 'formula-combined']) {
    const [meta, ...rows] = await log(name)
    const short = name === 'short'
    const instruction = short
      ? 'short.txt'
      : name === 'formula-combined'
        ? 'combined.txt'
        : models + 'expression.txt'
    assert.equal(meta.instructionHash, hash((await read(instruction)).trim()))
    const rule = short
      ? (await read('short.gbnf')) + '\n' + grammar.slice(grammar.indexOf('grid ::='))
      : await read(models + 'expression.gbnf')
    assert.equal(meta.grammarHash, hash(rule))
    same(rows, short ? [...originals, ...wishes] : formulas)
    for (const row of rows) ordered([row.firstMs, ...(row.linesMs ?? []), row.doneMs])
    print(name, {
      interrupted: count(rows, (r) => r.status !== 'ok'),
      first20: distribution(rows.slice(0, 20).map((r) => r.doneMs)),
      ...(short
        ? { goals: distribution(rows.slice(20).map((r) => r.doneMs)) }
        : { negativeAbstentions: count(rows.slice(20), (r) => r.text === '?') }),
    })
  }
  const cancel = JSON.parse(await read(data('cancel.json')))
  assert.equal(cancel.modelStarts, 1)
  assert.ok(cancel.afterCancelMs > 0)
  createMachine(cancel.source)
  print('cancel', { modelStarts: cancel.modelStarts, afterCancelMs: cancel.afterCancelMs })
  const first = await log('transfer-first')
  same(first, transfer)
  for (const [i, r] of first.entries())
    assert.equal(checkTransfer(transfer[i], r.source), r.passed, r.id)
  print('transfer', {
    n: transfer.length,
    first: count(first, (r) => r.passed),
    deferred: count(first, (r) => !r.source),
    retest: count(transfer, (r) => checkTransfer(r, plan(r.request)?.[0]?.source)),
  })
}

async function auditVoice(name) {
  const raw = await read(data(name + '.json'))
  const observed = JSON.parse(raw)
  const { logs, synthetic, suite } = observed
  const novel = name.includes('field-')
  const speakers = name.startsWith('speakers-')
  const paired = name.startsWith('everyday-')
  const retest = name.startsWith('retest-') || speakers
  if (retest || paired) assert.equal(observed.measures, measures)
  const frames =
    novel || retest || name === 'zipformer-ko-review-early' || name === 'vosk-en'
      ? JSON.parse(await read(data(name + '-frames.json')))
      : null
  if (frames) {
    assert.equal(hash(raw), frames.input)
    assert.equal(frames.rows.length, logs.length)
    for (const { specs } of frames.states)
      for (const s of specs) if (s.type === 'program') createMachine(s.source)
  }
  if (novel) {
    assert.equal(observed.classifier, classifier)
    assert.equal(observed.effects, effects)
    assert.equal(observed.prompt, hash(await read(models + 'designer.txt')))
    assert.equal(observed.calculation, hash(await read(models + 'expression.txt')))
  }
  const lang = name.includes('-ko') ? 'ko' : 'en'
  assert.equal(suite, name)
  assert.equal(synthetic, name !== 'text')
  const cases = paired
    ? everyday
    : novel
      ? field.map((r, i) => ({ ...r, speaker: (speakers ? ['F4', 'M4'] : ['F1', 'M1'])[i % 2] }))
      : synthetic
        ? wishes
            .filter((w) => w.id.startsWith(lang + '-'))
            .flatMap((w) => ['F2', 'M2'].map((speaker) => ({ ...w, speaker })))
        : wishes
  same(logs, cases)
  for (const [i, r] of logs.entries()) {
    assert.equal(r.speaker, cases[i].speaker ?? null)
    ordered([...r.events.map((e) => e[0]), r.checked])
    assert.equal(r.final, r.events.at(-1)[0])
    if (synthetic) assert.ok(r.duration > 0 && r.ended > 0)
    else assert.equal(r.events[0][1], cases[i].request)
    if (r.passed) assert.ok(r.ready > 0 && r.finished > 0)
    if ((speakers || paired) && r.passed) {
      assert.ok(r.displayed.length === 3 && r.displayed.every(Number.isFinite))
      assert.ok(r.displayed[0] <= r.displayed[1])
    }
    ordered([r.ready, r.finished, r.checked])
    const text = r.events.at(-1)[1].trim()
    const source = frames
      ? replayFrames(r, i, frames).at(-1).specs[0]?.source
      : plan(text)?.[0]?.source
    if (r.capture) {
      assert.equal(r.capture.text, text)
      ordered([r.final, r.started, r.first, r.done, r.checked])
      if (r.capture.source) {
        const { raw, formula } = r.capture
        const program = raw
          ? (await replay(raw, true)).source
          : equationProgram(observed.editable ? normalizeWon(text) : text, formula, {
              editable: !!observed.editable,
            })?.source
        assert.equal(program, r.capture.source, r.id)
      }
      assert.equal(source ?? null, r.capture.source)
    }
    assert.equal(novel ? checkOpen(cases[i], source) : wish(r, source), r.passed, r.id)
  }
  print(
    name,
    synthetic
      ? spoken(logs)
      : {
          n: logs.length,
          passed: count(logs, (r) => r.passed),
          painted: distribution(logs.map((r) => r.ready)),
          verified: distribution(logs.map((r) => r.finished)),
        }
  )
  if (novel) {
    const model = logs.filter((r) => r.capture)
    if (paired) {
      print(
        '  known display mismatches',
        logs
          .filter(
            (r, i) =>
              r.passed &&
              interpretation(cases[i], replayFrames(r, i, frames).at(-1).specs[0]?.source)
          )
          .map((r) => r.id)
      )
      print('  familiar', spoken(logs.slice(0, 8)))
      print('  new combinations', spoken(logs.slice(8, 12)))
      print('  open challenges', spoken(logs.slice(12)))
      const [, ...text] = await log('everyday')
      same(text, cases)
      const indices = (a, b) =>
        logs.filter((r, i) => r.passed === a && text[i].ui.passed === b).map((r) => r.id)
      print('  paired', {
        both: indices(true, true),
        speechOnly: indices(true, false),
        textOnly: indices(false, true),
        neither: indices(false, false),
      })
    }
    if (speakers || paired) {
      const displays = logs.filter((r) => r.displayed && r.passed)
      print('  device, passing', {
        first: distribution(displays.map((r) => r.displayed[0])),
        stable: distribution(displays.map((r) => r.displayed[1])),
        asr: distribution(displays.map((r) => r.displayed[2])),
        refined: count(logs, (r) => r.refined),
      })
    }
    print('  server', {
      n: model.length,
      passed: count(model, (r) => r.passed),
      done: distribution(model.map((r) => r.done - r.started)),
    })
    print(
      '  misses',
      logs.filter((r) => !r.passed).map((r) => r.id)
    )
  }
}

// These pairs use the same decoder and prompts. All times in these files
// are seconds except the per-token mean in milliseconds. A matching refusal
// is evidence for output parity only.
async function auditSampling() {
  let original
  for (const [n, name] of ['sampling', 'sampling-reverse'].entries()) {
    const trials = await log(name)
    assert.equal(trials.length, 10)
    let wins = 0
    const texts = []
    for (let i = 0; i < 5; i++) {
      const first = trials[i * 2]
      const second = trials[i * 2 + 1]
      assert.equal(first.fast, !!((i + n) % 2))
      assert.equal(second.fast, !first.fast)
      for (const r of [first, second]) {
        assert.equal(r.i, i)
        assert.equal(r.formula, i === 0)
        assert.ok(Number.isInteger(r.steps) && r.steps > 0)
        assert.ok(r.total >= r.check && r.total >= r.ttft && r.check > 0 && r.ttft > 0)
        assert.ok(Math.abs(r.mean * r.steps - r.check * 1000) < 0.001)
        if (r.fast)
          assert.ok(Number.isInteger(r.filtered) && r.filtered >= 0 && r.filtered <= r.steps)
        else assert.equal(r.filtered, null)
      }
      assert.equal(first.steps, second.steps)
      assert.equal(first.raw, second.raw)
      texts.push(first.raw)
      if ((first.fast ? first.total - second.total : second.total - first.total) < 0) wins++
    }
    if (original) assert.deepEqual(texts, original)
    original = texts
    for (const fast of [false, true]) {
      const rows = trials.filter((r) => r.fast === fast)
      const sum = (key) => +rows.reduce((s, r) => s + (r[key] ?? 0), 0).toFixed(3)
      print(name, {
        fast,
        steps: sum('steps'),
        ...(fast ? { fallback: sum('filtered'), wins } : {}),
        sampleSeconds: sum('check'),
        decodeSeconds: sum('total'),
      })
    }
  }
}

async function auditDraft() {
  const rows = await log('draft-rejected')
  assert.equal(rows.length, 8)
  const changed = [],
    faster = []
  for (let i = 0; i < 4; i++) {
    const pair = rows.slice(2 * i, 2 * i + 2)
    assert.equal(pair[0].draft, i % 2 === 0)
    assert.equal(pair[1].draft, i % 2 === 1)
    for (const r of pair) {
      assert.equal(r.i, i)
      assert.ok(r.total >= r.first && r.first > 0)
      assert.ok(r.evals > 0 && r.steps > 0 && r.filtered >= 0 && r.filtered <= r.steps)
      assert.ok(r.draft ? r.proposed > 0 : r.proposed === 0)
      assert.ok(r.raw.startsWith('app '))
    }
    const draft = pair.find((r) => r.draft),
      single = pair.find((r) => !r.draft)
    if (draft.raw !== single.raw) changed.push(i)
    if (draft.total < single.total) faster.push(i)
  }
  assert.deepEqual(changed, [1, 3])
  print('draft-rejected', { changed, faster })
}

async function auditStartup() {
  let previous
  for (const name of ['startup-hash', 'startup']) {
    const runs = await log(name)
    assert.equal(runs.length, 3)
    for (const [i, r] of runs.entries()) {
      assert.equal(r.run, i)
      assert.ok(r.ready && r.setupMs > 0 && r.loaded >= r.setupMs)
      assert.equal(r.restored, i ? 2 : 0)
      assert.equal(r.gpuLayers, 0)
      if (name === 'startup') assert.equal(r.reusedModelId, i > 0)
      assert.equal(r.attempts.length, 3)
      for (const a of r.attempts) {
        assert.ok(a.ms > 0)
        const app = a.full ? await replay(a.raw, true) : equationProgram(a.text, a.raw)
        assert.equal(a.hash, hash(app.source))
      }
      const identity = r.attempts.map((a) => [a.text, a.raw, a.hash])
      assert.deepEqual(identity[0], identity[2])
      if (previous) assert.deepEqual(identity, previous)
      previous = identity
    }
    print(name, { loaded: runs.map((r) => r.loaded), bytes: runs[0].bytes })
  }
}

await auditSampling()
await auditDraft()
await auditStartup()
await auditRuns()
await auditModel('baseline', wishes, wish, 'compact')
await auditModel('designer-transfer', transfer, checkTransfer, 'designer')
await auditModel('designer-mixed', originals, (r, s) => passes(r.id, s), 'designer')
for (const name of [
  'everyday-words-tail-field-zipformer-ko-review-early-refine',
  'speakers-field-zipformer-ko-review-early-refine',
  'retest-field-zipformer-ko-review-early-refine',
  'retest-field-zipformer-ko-review-early',
  'retest-zipformer-ko-review-early',
  'text',
  'zipformer-ko',
  'zipformer-ko-review',
  'zipformer-ko-review-early',
  'vosk-en',
  'field-zipformer-ko-review-early',
])
  await auditVoice(name)
await auditInteractive('combined', originals)
await auditInteractive('end-to-end', originals)
await auditInteractive('retest', originals)
await auditInteractive('open', open)
await auditInteractive('release', originals)
await auditInteractive('open-retest', open)
await auditInteractive('fresh', fresh)
await auditInteractive('fresh-retest', fresh)
await auditInteractive('fresh-full', fresh)
await auditInteractive('final', originals)
await auditInteractive('everyday', everyday)
const rates = await log('unrelated')
assert.deepEqual(
  rates.map((r) => r.key),
  ['val', 'oos_val', 'test', 'oos_test']
)
for (const { key, n, generated, rate, intents } of rates) {
  assert.equal(
    Object.values(intents).reduce((a, v) => a + v, 0),
    generated
  )
  assert.equal(rate, generated / n)
  print('CLINC ' + key, { n, generated, rate })
}
