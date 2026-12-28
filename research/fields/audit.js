// Public logs contain decisions, counts, hashes and timings, never the
// third-party table rows. Pass --data=DIR for a full raw-corpus replay.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { digest } from './corpus.js'
import { ops } from './tokens.js'
import {
  study,
  modelHashes,
  sample,
  readRows,
  reference,
  methods,
  grade,
  success,
  hard,
  primary,
  quantile,
} from './study.js'

const testHash = '63cee837cd83e3fe4e7a50b53508420938a4ccaa88f1185c1c20a09af5e309a8'
const trainHash = '37b1cfb7692dedfe3497341196c2913d739acd210c6b97e667c131f5e7734877'
const devHash = '6c0f53e5549199facc94b48ff93f0541c28d70d0830b9190a28f93598a261095'
export const artifact = 'b88dcbcc9fdb7ee202799c48a4acfde15468e5576be6061a63681bc9146a94ea'
export const checksum = (file) => digest(readFileSync(file))
const hash = (text, length = 64) =>
  assert.ok(typeof text === 'string' && /^[0-9a-f]+$/.test(text) && text.length === length)
const okTime = (v) => Number.isFinite(v) && v >= 0
export const profile = (times) => [0.5, 0.95].map((q) => quantile(times, q))
export function tally(list, get) {
  const counts = {}
  for (const r of list) {
    const k = get(r)
    counts[k] = (counts[k] ?? 0) + 1
  }
  return counts
}
export function paired(rows, a, b) {
  let wins = 0,
    losses = 0,
    both = 0,
    neither = 0
  for (const x of rows) {
    if (a(x)) b(x) ? both++ : wins++
    else b(x) ? losses++ : neither++
  }
  return { both, wins, losses, neither }
}
function stats(rows) {
  const result = { n: rows.length }
  for (const name of methods) {
    const passes = rows.filter((r) => success(r, name))
    result[name] = {
      ok: passes.length,
      steps: passes.reduce((s, r) => s + r[name].passed, 0),
      timing: profile(rows.flatMap((r) => r[name].time)),
      failures: tally(
        rows.filter((r) => !success(r, name)),
        (r) => r[name].reason
      ),
    }
  }
  result.paired = paired(
    rows,
    (r) => success(r),
    (r) => success(r, 'nearest')
  )
  return result
}
function validateText(file) {
  const [head, ...rows] = readRows(file)
  assert.equal(head.part, 'test')
  assert.equal(head.kind, 'text')
  assert.deepEqual(head.weights, modelHashes())
  assert.equal(head.raw, testHash)
  assert.equal(head.train, trainHash)
  assert.equal(head.dev, devHash)
  assert.equal(head.total, 15878)
  assert.equal(head.iterations, 3)
  assert.equal(head.warm, 96)
  assert.equal(head.count, rows.length)
  assert.equal(head.total, rows.length + Object.values(head.exclusions).reduce((x, y) => x + y, 0))
  let last = -1
  for (const row of rows) {
    assert.ok(Number.isInteger(row.id) && row.id > last && row.id < head.total)
    last = row.id
    hash(row.fingerprint)
    assert.ok([null, 'local', 'earlier'].includes(row.duplicate))
    assert.equal(typeof row.form, 'boolean')
    assert.ok(ops.includes(row.op))
    assert.ok([1, 2, 3].includes(row.depth))
    assert.equal(row.columns, row.depth + Number(row.op !== 'count'))
    assert.ok(Number.isInteger(row.unknown) && row.unknown >= 0 && row.unknown <= row.columns)
    for (const name of [...methods, 'oracle']) {
      const result = row[name]
      const { reason, passed } = result
      assert.ok(
        [
          null,
          'no plan',
          'operation',
          'target',
          'conditions',
          'history',
          'interaction',
          'answer',
        ].includes(reason)
      )
      // 3 successes, one miss per condition, one extra for each numeric
      // inequality, filter round trips, edits, removal and the initial state.
      const minimum = 6 + 3 * row.depth + Number(row.op !== 'count')
      assert.ok(Number.isInteger(passed) && passed >= 0 && passed <= minimum + row.depth)
      if (!reason) assert.ok(passed >= minimum)
      if (name === 'oracle') continue
      if (reason === 'no plan') assert.equal(result.hash, null)
      else hash(result.hash, 16)
      if (!reason) assert.deepEqual({ reason, passed }, row.oracle)
      assert.equal(result.time.length, head.iterations)
      assert.ok(result.time.every(okTime))
    }
  }
  return { head, rows }
}

export function replay(data, head, rows) {
  const { inputs, engines, header } = study(data, 'test')
  for (const key of Object.keys(header)) assert.deepEqual(header[key], head[key])
  assert.equal(inputs.length, rows.length)
  for (const [i, { row, info }] of inputs.entries()) {
    const test = rows[i]
    for (const key of Object.keys(info)) assert.deepEqual(info[key], test[key])
    assert.deepEqual(reference(row), test.oracle)
    for (const name of methods) {
      const app = engines[name](row.question)
      const { hash, reason, passed } = test[name]
      assert.equal(app ? digest(app.source).slice(0, 16) : null, hash)
      assert.deepEqual(grade(row, app), { reason, passed })
    }
  }
}
function browser(file, text, rows) {
  const [meta, ...dom] = readRows(file)
  assert.equal(meta.kind, 'dom')
  assert.equal(meta.part, 'test')
  assert.equal(meta.html, artifact)
  assert.equal(meta.text, checksum(text))
  assert.equal(meta.count, 100)
  assert.deepEqual(
    dom.map((d) => d.id),
    sample(rows, 'test')
  )
  const differences = []
  const records = new Map(rows.map((r) => [r.id, r.learned]))
  for (const item of dom) {
    const result = records.get(item.id)
    assert.ok(Number.isInteger(item.passed) && item.passed >= 0)
    assert.ok(okTime(item.sync) && okTime(item.frames) && item.sync <= item.frames)
    if (
      result.hash !== item.hash ||
      !!result.reason !== !!item.reason ||
      (!result.reason && result.passed !== item.passed)
    )
      differences.push(item.id)
  }
  return {
    browser: meta.browser,
    n: dom.length,
    differences,
    ok: dom.filter((v) => !v.reason).length,
    steps: dom.filter((v) => !v.reason).reduce((s, v) => s + v.passed, 0),
    sync: profile(dom.map((v) => v.sync)),
    frames: profile(dom.map((v) => v.frames)),
  }
}

export function englishAudit(text, display, data) {
  const { head, rows } = validateText(text)
  if (data) replay(data, head, rows)
  const cases = rows.filter(primary)
  const by = {
    admitted: stats(rows),
    primary: stats(cases),
    form: stats(cases.filter((x) => x.form)),
    any: stats(cases.filter((x) => x.unknown > 0)),
    all: stats(cases.filter((x) => x.unknown === x.columns)),
    hard: stats(cases.filter(hard)),
  }
  for (const op of ops) by[op] = stats(cases.filter((r) => r.op === op))
  for (const n of [1, 2, 3]) by['conditions' + n] = stats(cases.filter((r) => r.depth === n))
  const ui = browser(display, text, rows)
  const targets = {
    coverage: cases.length / head.total >= 0.2,
    primary: by.primary.learned.ok >= 0.7 * cases.length,
    hard: by.hard.n >= 100 && by.hard.learned.ok >= 0.5 * by.hard.n,
    wins: by.primary.learned.ok > by.primary.nearest.ok,
    timing: by.primary.learned.timing[1] <= 50,
    agreement: ui.differences.length === 0,
  }
  return {
    total: head.total,
    exclusions: head.exclusions,
    duplicates: tally(rows, (r) => r.duplicate ?? 'primary'),
    reference: rows.filter((r) => !r.oracle.reason).length,
    by,
    ui,
    targets,
    passed: Object.values(targets).every(Boolean),
    cpu: head.cpu,
    node: head.version,
  }
}
