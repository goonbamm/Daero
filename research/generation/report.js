// Recompute every quality score from raw model text, transcripts and
// button presses. No model, browser, key or microphone required.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { assess, jsonl, hash } from './score.js'
import { experiment } from './induction.js'
import { auditDynamics } from './dynamics.js'
import { coupledAction, scenarios } from './coupled.js'
import { task, summary } from './tasks.js'
import { voiceResults, action, counts, replayProgram } from './voice.js'
import { median } from '../metrics.js'
import { anticipate, plan } from '../../public/index.js'
import { proposalFor } from '../../public/schema.js'

const here = (name) => new URL(name, import.meta.url)
const data = (name) => here('../results/generation/' + name)
const json = async (file) => JSON.parse(await readFile(file, 'utf8'))
const prompts = await jsonl(here('prompts.jsonl'))
const holdout = await jsonl(here('holdout.jsonl'))
const stories = await jsonl(here('stories.jsonl'))
const goals = await jsonl(here('speech.jsonl'))
const stream = await jsonl(data('vosk.jsonl'))
const decoded = await jsonl(data('whisper.jsonl'))
const expected = goals.flatMap((g) => ['F2', 'M2'].map((v) => g.id + '-' + v)).sort()
assert.deepEqual(stream.map((r) => r.id).sort(), expected)
for (const model of ['faster-whisper-base', 'faster-whisper-small']) {
  assert.deepEqual(
    decoded
      .filter((r) => r.model === model)
      .map((r) => r.id)
      .sort(),
    expected
  )
}
for (const r of [...stream, ...decoded]) assert.ok(r.synthetic && r.id.startsWith(r.case + '-'))
const rows = voiceResults(goals, stream, decoded)
console.table(counts(rows))
assert.ok(rows.filter((r) => r.method === 'clean').every((r) => r.status === 'match'))

{
  const clips = await jsonl(data('coupled.jsonl'))
  const live = (await json(data('coupled-live.json'))).rows
  const ids = (names) => names.flatMap((n) => ['F2', 'M2'].map((v) => n + '-' + v)).sort()
  assert.deepEqual(clips.map((r) => r.id).sort(), ids(['demo0', 'demo1', 'demo2', 'demo3']))
  assert.deepEqual(live.map((r) => r.id).sort(), ids(scenarios.map((v) => v.id)))
  const summary = []
  for (const clip of clips) {
    const goal = scenarios.find((s) => clip.id.startsWith(s.id + '-'))
    assert.ok(clip.synthetic && clip.durationMs > 0)
    assert.equal(coupledAction(clip.text, goal), 'match', clip.text)
    const trial = live.find((row) => row.id === clip.id)
    if (goal) {
      assert.ok(
        trial.synthetic &&
          !trial.error &&
          trial.endMs <= trial.stopMs &&
          trial.stopMs <= trial.finalMs
      )
      assert.equal(trial.text, trial.events.at(-1)[1])
      assert.equal(trial.status, coupledAction(trial.text, goal))
      assert.equal(trial.actual, trial.status === 'match')
    }
    summary.push({
      id: clip.id,
      vosk: coupledAction(clip.vosk, goal),
      whisper: coupledAction(clip.whisper, goal),
      browser: trial?.status ?? 'not measured',
      endToFinal: trial ? trial.finalMs - trial.endMs : null,
    })
  }
  console.log('Separate trajectory and short answer checks on two synthetic voices')
  console.table(summary)
}

const files = await readdir(data(''))
for (const file of [
  'guided-Qwen3-4B-Instruct-2507.jsonl',
  'brief-Qwen3-4B-Instruct-2507.jsonl',
  'live-loaded.json',
  'live.json',
  'prefix.jsonl',
  'stories.jsonl',
]) {
  assert.ok(files.includes(file), 'Missing recorded trial ' + file)
}
for (const name of ['live-loaded.json', 'live.json']) {
  const { rows } = await json(data(name))
  assert.deepEqual(rows.map((r) => r.id).sort(), expected)
  for (const row of rows) {
    assert.ok(row.synthetic && !row.error && row.endMs <= row.stopMs && row.stopMs <= row.finalMs)
    assert.equal(row.text, row.events.at(-1)[1])
    // These v0.3 captures predate goal inference. Only an explicit plan
    // could have suppressed the second recognition pass in that release.
    const candidate = plan(row.candidate, plan('지출 기록 만들어 줘'))
    assert.equal(row.refined, !candidate || Boolean(proposalFor(candidate)))
    const goal = goals.find((r) => r.id === row.case)
    assert.equal(row.status, action(row.text, goal), row.id)
    assert.equal(row.actual, row.status === 'match')
  }
  const trials = rows.map((row) => {
    const goal = goals.find((g) => g.id === row.case)
    const point = replayProgram(row, goal)
    assert.equal(point.complete !== null, row.actual)
    return { ...point, endMs: row.endMs }
  })
  const countEarly = (key) => trials.filter((t) => t[key] !== null && t[key] < t.endMs).length
  const delta = (key) =>
    median(
      trials.filter((r) => r.complete !== null && r[key] !== null).map((r) => r[key] - r.endMs)
    )
  console.log(
    'New compiler replay, correct input before speech end',
    countEarly('firstInput'),
    'complete behavior',
    countEarly('complete'),
    'median vs speech end on successes',
    delta('firstInput'),
    delta('complete'),
    'any premature or wrong action',
    trials.filter((r) => r.wrongAction).length
  )
  const medianEnd = (xs) => median(xs.map((r) => r.finalMs - r.endMs))
  console.table(counts(rows.map((row) => ({ ...row, method: name, lang: row.id.slice(0, 2) }))))
  console.log(
    name,
    'added pass',
    rows.filter((r) => r.refined).length,
    'end to final ms',
    medianEnd(rows),
    'first-pass only',
    medianEnd(rows.filter((r) => !r.refined)),
    'with refinement',
    medianEnd(rows.filter((r) => r.refined))
  )
}
const results = {}
for (const name of ['Qwen3.5-0.8B', 'Qwen3.5-2B', 'Qwen3-4B-Instruct-2507']) {
  const file = name + '.jsonl'
  const result = await assess(data(file), prompts)
  assert.equal(result.metadata.model, name + '-Q4_K_M.gguf')
  results[name] = result.summary
  if (process.argv.includes('--detail')) console.table(result.scores)
}
const compact = (await readFile(here('../../examples/model/compact.txt'), 'utf8')).trim()
const grammar = await readFile(here('../../examples/model/program.gbnf'), 'utf8')
const short = (await readFile(here('../../examples/model/brief.txt'), 'utf8')).trim()
const shortRules =
  (await readFile(here('../../examples/model/brief.gbnf'), 'utf8')) +
  grammar.slice(grammar.indexOf('button ::='))
{
  const result = await assess(data('stories.jsonl'), stories, short, { brief: true })
  assert.equal(result.metadata.grammarHash, hash(shortRules))
  assert.deepEqual(result.metadata, (await jsonl(data('brief-Qwen3-4B-Instruct-2507.jsonl')))[0])
  if (process.argv.includes('--detail')) console.table(result.scores)
  console.log('Separate external calculator scenarios, edited twice per app', result.summary)
}
for (const name of files.filter((f) => /^(?:brief|guided)-.*\.jsonl$/.test(f))) {
  const brief = name.startsWith('brief-')
  const result = await assess(data(name), [...prompts, ...holdout], brief ? short : compact, {
    brief,
  })
  assert.equal(result.metadata.grammarHash, hash(brief ? shortRules : grammar))
  results[name] = result.summary
  if (process.argv.includes('--detail')) console.table(result.scores)
  for (const [set, examples] of [
    ['development', prompts],
    ['extra', holdout],
  ]) {
    const group = result.scores.filter((s) => examples.some((e) => e.id === s.id))
    console.log(name, set, 'passed', group.filter((s) => s.pass).length, 'of', group.length)
  }
}
console.table(results)
{
  const [meta, ...pairs] = await jsonl(data('prefix.jsonl'))
  assert.equal(meta.instructionHash, hash(compact))
  assert.equal(meta.grammarHash, hash(grammar))
  assert.deepEqual(
    pairs.map((r) => r.id),
    [...prompts, ...holdout].map((r) => r.id)
  )
  for (const [i, row] of pairs.entries()) {
    const words = [...prompts, ...holdout][i].request.split(/\s+/)
    assert.equal(row.partial, words.slice(0, Math.floor((words.length * 2) / 3)).join(' '))
    assert.ok(row.workMs > 0 && row.waitMs > 0 && row.earlyMs > 0 && row.cached <= row.tokens)
  }
  const med = (key) => +median(pairs.map((r) => r[key])).toFixed(1)
  console.log(
    'Matched prefixes',
    pairs.filter((r) => r.cached > 0).length,
    'first text identical',
    pairs.filter((r) => r.wait === r.early).length
  )
  console.log(
    'Median ms, wait',
    med('waitMs'),
    'prefill work',
    med('workMs'),
    'remaining',
    med('earlyMs')
  )
  console.log('Paired savings (ms) if the head start is 0, 1, 2, 3, 5, or unlimited seconds')
  console.table(
    [0, 1, 2, 3, 5, Infinity].map((s) => {
      const deltas = pairs.map((r) => r.waitMs - (Math.max(0, r.workMs - s * 1000) + r.earlyMs))
      return { s, faster: deltas.filter((x) => x > 0).length, median: +median(deltas).toFixed(1) }
    })
  )
}
const fit = experiment()
assert.deepEqual(fit, await json(data('induction.json')))
console.table(fit)
for (const file of ['dynamics.json', 'dynamics-3297026543.json']) {
  const challenge = await json(data(file))
  const summaryDynamics = auditDynamics(challenge)
  assert.deepEqual(summaryDynamics, challenge.summary)
  console.log(
    'Coupled updates in a browser, then a separate simulated follow-up on declines',
    challenge.seed
  )
  console.table(summaryDynamics)
}

for (const benchFile of [
  'program-browser-first.json',
  'program-browser-second.json',
  'program-browser.json',
]) {
  const bench = await json(here('../results/' + benchFile))
  assert.deepEqual(summary(bench.samples), bench.summary)
  assert.equal(bench.samples.length, 420)
  assert.equal(bench.environment.baseline, '4f2a38f1e3483be9cc97ab7d2780b6639ef711ef')
  const programs = new Set()
  for (const [mode, kind, i, ready, frame, digest] of bench.samples) {
    assert.ok(ready >= 0 && frame >= ready)
    const t = task(i, mode === 'current programs')
    assert.equal(t.kind, kind)
    assert.equal(hash(t.text).slice(0, 16), digest)
    if (t.title) {
      assert.ok(plan(t.text)?.[0].source.startsWith('app ' + t.title + '\n'))
      programs.add(digest)
    }
  }
  assert.equal(programs.size, 140)
  const names = [...prompts, ...holdout]
    .map((r) => [r.id, anticipate(r.request)])
    .filter((r) => r[1].length)
  assert.deepEqual(
    bench.early.map((row) => row.slice(0, 2)),
    names
  )
  console.table(bench.summary)
  console.log(
    'Provisional fields on',
    names.length,
    'of',
    prompts.length + holdout.length,
    'requests, median ms',
    median(bench.early.map((row) => row[2]))
  )
}
