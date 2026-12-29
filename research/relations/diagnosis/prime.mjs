// Is the long tail caused by first use? Exercise ONLY a new, empty earlier
// planner with one unrelated public string, before the measured request.
// Both arms use identical bytes and the same 150 ms opportunity.
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { measure } from '../ui/measure.mjs'
import { sha, withBrowser } from '../ui/browser.mjs'
import { lines, readText } from '../field/mask.mjs'
const labels = ['cold', 'primed']
const scriptHash = '161e06b876ea0e11989f4da962e646bcf3958ca67b64290f224d1f655ad822d6'
const sample = '마당에 있는 나무 높이를 모아 보고 싶어'
const [, ...earlier] = lines(new URL('./paired.jsonl.gz', import.meta.url))
const originals = earlier.filter((r) => r.arm === 'lab' && r.repeat === 1)
assert.equal(originals.length, 66)
assert(!originals.some((r) => r.text.includes(sample)))
const pilot = ['example1', 'scope-1-a', 'S13', 'external12']
function schedule(small) {
  return earlier
    .filter((r) => !small || (r.repeat === 1 && pilot.includes(r.id)))
    .map(({ id, set, text, arm, repeat, position, mode, width, height }) => ({
      id,
      set,
      text,
      arm: arm === 'lab' ? 'cold' : 'primed',
      repeat,
      position,
      mode,
      width,
      height,
    }))
}
const waitOpportunity = async (arm) => {
  const frame = () => new Promise((done) => requestAnimationFrame(() => done(performance.now())))
  const snapshot = () =>
    JSON.stringify([
      document.querySelector('#text').value,
      document.querySelector('#surface').innerHTML,
    ])
  const before = snapshot()
  const t = await frame()
  const start = performance.now()
  const result = arm === 'primed' ? globalThis.daeroProbe() : null
  const blocking = performance.now() - start
  let prev = t,
    maxFrame = 0,
    count = 0
  do {
    const time = await frame()
    maxFrame = Math.max(maxFrame, time - prev)
    prev = time
    count++
  } while (prev - t < 150)
  return { blocking, elapsed: prev - t, maxFrame, count, result, stable: snapshot() === before }
}
async function run(html, dest, flag) {
  assert(flag == null || flag === '--pilot')
  const tasks = schedule(!!flag)
  assert.equal(tasks.length, flag ? 8 : 264)
  await withBrowser(
    [html, html],
    ['measure.mjs', '../diagnosis/prime.mjs', '../diagnosis/prime.py'],
    async (meta, visit) => {
      assert(labels.every((a) => meta[a].sha256 === scriptHash))
      writeFileSync(
        dest,
        JSON.stringify({ ...meta, pilot: !!flag, schedule: sha(JSON.stringify(tasks)) }) + '\n',
        { flag: 'wx' }
      )
      for (const task of tasks) {
        const r = { ...task }
        await visit(r, async (page) => {
          r.pre = await page.evaluate(waitOpportunity, task.arm)
          await measure(page, r)
        })
        appendFileSync(dest, JSON.stringify(r) + '\n')
      }
    },
    labels
  )
}
const round = (x) => Number(x.toFixed(2))
function timing(vals) {
  const a = vals.slice().sort((x, y) => x - y)
  const n = a.length
  if (!n) return { n }
  return {
    n,
    p50: round((a[(n - 1) >> 1] + a[n >> 1]) / 2),
    p95: round(a[Math.ceil(0.95 * n) - 1]),
    max: round(a.at(-1)),
  }
}
function describe(rows) {
  const measure = (f) => timing(rows.map(f))
  return {
    visits: rows.length,
    load: measure((x) => x.load),
    prep: measure((x) => x.pre.blocking),
    prepOver50: rows.filter((r) => r.pre.blocking > 50).length,
    longestFrame: measure((x) => x.pre.maxFrame),
    idleWindow: measure((x) => x.pre.elapsed),
    sync: measure((x) => x.sync),
    present: measure((x) => x.ms),
    combined: measure((x) => x.pre.blocking + x.ms),
    windowThroughFrame: measure((x) => x.pre.elapsed + x.ms),
    slow: rows.filter((r) => r.ms > 50).length,
  }
}
function pairStats(pairs) {
  const deltas = (f) => timing(pairs.map(({ cold, primed }) => f(primed) - f(cold)))
  return {
    cold: describe(pairs.map((v) => v.cold)),
    primed: describe(pairs.map((v) => v.primed)),
    difference: deltas((r) => r.ms),
    withPreparation: deltas((r) => r.ms + r.pre.blocking),
    faster: pairs.filter((p) => p.cold.ms > p.primed.ms).length,
    ids: new Set(pairs.map((v) => v.cold.id)).size,
  }
}
function inspect(path) {
  const input = readText(path)
  const [meta, ...rows] = input.trimEnd().split('\n').map(JSON.parse)
  const tasks = schedule(meta.pilot)
  assert.equal(tasks.length, rows.length)
  assert.equal(meta.schedule, sha(JSON.stringify(tasks)))
  assert(labels.every((k) => meta[k].sha256 === scriptHash))
  for (const [name, digest] of Object.entries(meta.scripts))
    assert.equal(digest, sha(readFileSync(new URL('../ui/' + name, import.meta.url))))
  const pairs = [],
    changes = []
  for (const [i, r] of rows.entries()) {
    for (const [name, val] of Object.entries(tasks[i])) assert.equal(r[name], val)
    assert.deepEqual(r.errors, [])
    assert.equal(r.query, r.text)
    assert(r.ms >= r.sync && r.sync >= 0 && r.pre.stable && r.pre.elapsed >= 150)
    if (r.arm === 'primed') assert.equal(r.pre.result[0], sample)
    else assert.equal(r.pre.result, null)
    const first = originals.find((e) => e.id === r.id)
    const diff = [
      'query',
      'source',
      'tools',
      'declined',
      'route',
      'response',
      'fields',
      'outline',
      'screen',
      'interpretation',
    ].filter((k) => JSON.stringify(first[k]) !== JSON.stringify(r[k]))
    if (diff.length) changes.push({ id: r.id, repeat: r.repeat, arm: r.arm, diff })
    if (i % 2) {
      const p = Object.fromEntries(rows.slice(i - 1, i + 1).map((v) => [v.arm, v]))
      assert(p.primed.id === p.cold.id && p.primed.repeat === p.cold.repeat)
      p.category = first.declined
        ? 'declined'
        : first.route.startsWith('Daero · ')
          ? 'direct'
          : 'previous'
      pairs.push(p)
    }
  }
  const groups = (fn) =>
    Object.fromEntries(Object.entries(Object.groupBy(pairs, fn)).map(([k, v]) => [k, pairStats(v)]))
  return {
    pilot: meta.pilot,
    sha256: sha(input),
    visits: rows.length,
    changes,
    all: pairStats(pairs),
    byRoute: groups((p) => p.category),
    byLead: groups((p) => (p.cold.position === 1 ? 'cold' : 'primed')),
  }
}
const [command, ...args] = process.argv.slice(2)
if (command === 'run') await run(...args)
else {
  assert.equal(command, 'report')
  console.log(JSON.stringify(inspect(args[0]), null, 2))
}
