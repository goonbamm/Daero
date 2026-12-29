import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { schedule, originals, scripts, artifacts, firstMeta } from './thread-trial.mjs'
import { readText } from '../field/mask.mjs'
import { sha } from '../ui/browser.mjs'

const rounded = (n) => Number(n.toFixed(2))
function dist(values) {
  const a = values.filter((x) => x != null).sort((x, y) => x - y)
  const n = a.length
  if (!n) return { n }
  assert(a.every(Number.isFinite))
  return {
    n,
    p50: rounded((a[(n - 1) >> 1] + a[n >> 1]) / 2),
    p95: rounded(a[Math.ceil(0.95 * n) - 1]),
    max: rounded(a[n - 1]),
  }
}
function describe(rows) {
  const times = (get) => dist(rows.map(get))
  const count = (get) => rows.filter(get).length
  return {
    n: rows.length,
    ids: new Set(rows.map((r) => r.id)).size,
    created: count((r) => r.stats.started),
    readyAtRequest: count((r) => r.stats.readyAtRequest),
    calls: count((r) => r.stats.used),
    load: times((r) => r.load),
    setup: times((r) => r.stats.createMs),
    ready: times((r) => r.stats.readyMs),
    prime: times((r) => r.stats.primeMs),
    work: times((r) => r.stats.workMs),
    waited: times((r) => r.stats.waitMs),
    idleGap: times((r) => r.idleGap),
    idleOver50: count((r) => r.idleGap > 50),
    elapsed: times((r) => r.sync),
    responseGap: times((r) => r.responseGap),
    responseOver50: count((r) => r.responseGap > 50),
    present: times((r) => r.ms),
    windowThroughFrame: times((r) => r.times.end),
    slow: count((r) => r.ms > 50),
  }
}
function paired(rows, arm) {
  const pairs = rows
    .filter((r) => r.arm === arm)
    .map((r) => {
      const cold = rows.find(
        (c) => c.arm === 'cold' && c.id === r.id && c.repeat === r.repeat && c.idle === r.idle
      )
      assert(cold)
      return [r, cold]
    })
  return {
    delta: dist(pairs.map(([a, b]) => a.ms - b.ms)),
    faster: pairs.filter(([a, b]) => a.ms < b.ms).length,
    gapDelta: dist(pairs.map(([a, b]) => a.responseGap - b.responseGap)),
  }
}
function summary(rows) {
  return Object.fromEntries(
    Object.entries(Object.groupBy(rows, (r) => r.arm)).map(([arm, group]) => [
      arm,
      {
        ...describe(group),
        ...(arm === 'cold' ? {} : { vsCold: paired(rows, arm) }),
      },
    ])
  )
}

function audit(path) {
  const input = readText(path)
  const [meta, ...rows] = input.trimEnd().split('\n').map(JSON.parse)
  const tasks = schedule(meta.pilot)
  assert.equal(tasks.length, rows.length)
  assert.equal(meta.schedule, sha(JSON.stringify(tasks)))
  assert.deepEqual(meta.artifacts, artifacts)
  for (const label of ['cold', 'lazy', 'early']) {
    assert.deepEqual(meta[label], meta.cold)
    assert.equal(meta[label].sha256, artifacts['worker.html'])
    for (const k of ['head', 'header', 'css', 'widgets'])
      assert.equal(meta[label][k], firstMeta.lab[k])
  }
  for (const file of ['browser.mjs', ...scripts])
    assert.equal(meta.scripts[file], sha(readFileSync(new URL('../ui/' + file, import.meta.url))))
  const changes = []
  for (const [i, r] of rows.entries()) {
    const orig = originals.find((e) => e.id === r.id)
    for (const [key, value] of Object.entries(tasks[i])) assert.equal(r[key], value)
    assert.deepEqual(r.errors, [])
    assert.deepEqual(r.requests, [['GET', 'document', 'http:']])
    assert.equal(r.statusCode, 200)
    assert.equal(r.stats.trouble, null)
    assert(r.pre.stable && r.pre.elapsed >= r.idle)
    assert.equal(r.stats.started, r.arm === 'early' || (r.arm === 'lazy' && r.stats.used))
    assert.equal(!!r.stats.consumed, r.arm !== 'cold')
    assert(r.ms >= r.sync && r.sync >= 0 && r.sync <= r.first && r.first <= r.ms)
    const { start, returned, end } = r.times
    assert(start >= r.pre.elapsed && start <= returned && returned <= end)
    assert(Math.abs(end - start - r.ms) < 0.001)
    assert(returned - start <= r.sync + 0.001)
    if (r.stats.used) {
      assert(r.stats.workMs >= 0 && r.stats.waitMs >= 0)
      assert(!r.stats.readyAtRequest || r.arm === 'early')
    }
    // The polling callback can run once more while the inspector is being
    // serialized. The presentation clock already ended at that point.
    const frames = r.frames.filter((t) => t <= end)
    assert.equal(frames[0], 0)
    assert(frames.filter((t) => t > start).length >= 2)
    const gaps = frames.slice(1).map((time, i) => [time, time - frames[i]])
    assert(gaps.every(([, gap]) => gap >= 0))
    // The transition interval straddling submit is assigned to the response.
    r.idleGap = Math.max(...gaps.filter(([t]) => t <= start).map(([, gap]) => gap))
    r.responseGap = Math.max(...gaps.filter(([t]) => t > start).map(([, gap]) => gap))
    const keys = [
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
    ]
    const diff = keys.filter((k) => JSON.stringify(orig[k]) !== JSON.stringify(r[k]))
    if (diff.length) changes.push({ ...tasks[i], diff })
    r.category = orig.declined
      ? 'declined'
      : orig.route.startsWith('Daero · ')
        ? 'direct'
        : 'previous'
    if (r.arm !== 'cold' && r.category === 'previous') assert(r.stats.used)
    if (r.category === 'direct') assert(!r.stats.used)
  }
  const windows = {}
  for (const idle of [150, 500]) {
    const selected = rows.filter((r) => r.idle === idle)
    for (const r of selected.filter((r) => r.arm !== 'cold')) {
      const other = selected.filter((o) => o.arm !== 'cold' && o.id === r.id)
      assert(other.every((o) => o.stats.used === r.stats.used))
    }
    const ids = new Set(selected.filter((r) => r.stats.used).map((r) => r.id))
    windows[idle] = {
      all: summary(selected),
      byRoute: Object.fromEntries(
        Object.entries(Object.groupBy(selected, (r) => r.category)).map(([k, v]) => [k, summary(v)])
      ),
      called: summary(selected.filter((r) => ids.has(r.id))),
      uncalled: summary(selected.filter((r) => !ids.has(r.id))),
    }
  }
  return {
    sha256: sha(input),
    visits: rows.length,
    pilot: meta.pilot,
    original: firstMeta.lab.bytes,
    bytes: meta.cold.bytes,
    changes,
    windows,
  }
}
console.log(JSON.stringify(audit(process.argv[2]), null, 2))
