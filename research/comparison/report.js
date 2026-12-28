// Validate saved attempts independently of optional frameworks and native inference.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { encode } from 'gpt-tokenizer/encoding/o200k_base'
import { pathToFileURL } from 'node:url'
import { arms, tasks, mountable, reversed, verdict, supplementary } from './score.js'
import { records, json, file, digest } from './deps.js'
import { names, renderStats, modelStats } from './stats.js'
import { tables } from './tables.js'
const positive = (n) => Number.isFinite(n) && n > 0
const hash = (s) => /^[a-f0-9]{64}$/.test(s)
const all = (a, b) => a.flatMap((k) => b.map((j) => k + '/' + j))

async function checkFixed(name, waitFrames) {
  const [meta, ...rows] = await records(name)
  const { cells, rounds, environment } = meta
  assert.deepEqual(
    cells.map((c) => c.arm + '/' + c.task),
    all(arms, tasks)
  )
  assert.equal(meta.tokenizer, 'o200k_base')
  assert.equal(meta.waitFrames, waitFrames)
  assert.ok(Number.isInteger(rounds) && rounds > 0)
  assert.equal(environment.lock, digest(await readFile(file('package-lock.json'))))
  assert.ok(hash(environment.bundle))
  for (const c of cells) {
    assert.equal(c.sha256, digest(c.source))
    assert.equal(c.bytes, Buffer.byteLength(c.source))
    assert.equal(c.tokens, encode(c.source).length)
  }
  assert.equal(rows.length, (rounds + 1) * cells.length)
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const round = Math.floor(i / cells.length) - 1
    const t = Math.floor(i / arms.length) % tasks.length
    assert.equal(row.round, round)
    assert.equal(row.waitFrames, waitFrames)
    assert.equal(row.task, tasks[(t + round + tasks.length) % tasks.length])
    assert.equal(row.arm, arms[((i % arms.length) + t + round + arms.length) % arms.length])
    if (row.error) {
      assert.equal(typeof row.error, 'string')
      continue
    }
    const times = [row.readyMs, row.dispatchedMs, row.actionMs, row.stableMs, row.checkedMs]
    assert.ok(times.every((v, j) => Number.isFinite(v) && v >= 0 && (!j || v >= times[j - 1])))
  }
  return { meta, warmup: rows.slice(0, cells.length), rows: rows.slice(cells.length) }
}

async function checkModel() {
  return validateRun('pilot.json', arms, await records('pilot'), await records('replay'))
}
export async function validateRun(input, arms, answers, results) {
  const pilot = await json(input)
  const [model, ...raw] = answers
  assert.equal(model.cases, digest(await readFile(file(input))))
  assert.equal(model.sha256, '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597')
  assert.equal(model.threads, 2)
  assert.ok(positive(model.load))
  const setup = raw.splice(0, arms.length)
  assert.deepEqual(
    setup.map((r) => r.arm),
    arms
  )
  for (const row of setup) assert.ok(positive(row.tokens) && positive(row.setup))
  const [{ environment }, ...checks] = results
  assert.equal(raw.length, arms.length * pilot.goals.length)
  assert.equal(checks.length, raw.length)
  const runs = raw.map((r, i) => {
    const index = Math.floor(i / arms.length)
    const goal = pilot.goals[index]
    const check = checks[i]
    assert.equal(r.arm, arms[(i + index) % arms.length])
    assert.equal(r.goal, goal.id)
    assert.equal(check.arm, r.arm)
    assert.equal(check.goal, r.goal)
    assert.equal(check.sha256, digest(r.raw))
    assert.ok(positive(r.done) && Number.isInteger(r.retokenized) && r.retokenized >= 0)
    assert.ok(r.first == null || (positive(r.first) && r.done >= r.first))
    assert.ok(['stop', 'length', 'timeout'].includes(r.finish))
    if (!check.error) {
      assert.equal(r.finish, 'stop')
      mountable(r.arm, r.raw)
      assert.equal(check.labels.length, 3)
      assert.equal(check.readings.length, pilot.vectors.length)
    }
    const result = verdict(goal, check)
    for (const [k, v] of Object.entries(result)) assert.equal(check[k], v)
    const swap = !check.error && reversed(goal, check.labels)
    assert.equal(!!check.swapped, swap)
    if (swap && !check.swapped.error) assert.deepEqual(check.swapped.labels, check.labels)
    for (const [k, v] of Object.entries(supplementary(goal, check))) assert.equal(check[k], v)
    return { ...r, ...check }
  })
  return { model, setup, runs, environment, pilot }
}

export async function checkedData() {
  const main = await checkFixed('render', 2)
  const stress = await checkFixed('immediate', 0)
  const model = await checkModel()
  assert.deepEqual(main.meta.cells, stress.meta.cells)
  assert.deepEqual(main.meta.environment, stress.meta.environment)
  assert.deepEqual(main.meta.environment, model.environment)
  return { main, stress, ...model }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = await checkedData()
  const { main, stress, runs } = data
  for (const [ko, document, guide] of [
    [true, '../../docs/comparison.md', '../../docs/research-guide.ko.md'],
    [false, 'README.md', '../../docs/research-guide.md'],
  ]) {
    const { model, render } = tables(data, ko)
    const doc = await readFile(file(document), 'utf8')
    assert.ok(doc.includes(model) && doc.includes(render), 'Refresh both tables in ' + document)
    assert.ok(
      (await readFile(file(guide), 'utf8')).includes(model),
      'Refresh the table in ' + guide
    )
  }
  for (const arm of arms) {
    console.log('model', names[arm], JSON.stringify(modelStats(runs.filter((r) => r.arm === arm))))
    for (const group of [main, stress]) {
      const scope = group.meta.waitFrames ? 'render' : 'immediate'
      const selected = group.rows.filter((r) => r.arm === arm)
      console.log(scope, names[arm], JSON.stringify(renderStats(selected)))
      for (const task of tasks) {
        const stats = renderStats(selected.filter((r) => r.task === task))
        console.log(' ', task, stats.passed + '/' + stats.n, stats.stable.p50, stats.stable.p95)
      }
    }
  }
}
