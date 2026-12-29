// Post hoc development control. Only public or development prompts are input.
// Test the one-line change in direct.py. Never submit a field task.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { sha, withBrowser } from '../ui/browser.mjs'
import { measure } from '../ui/measure.mjs'
import { challenge } from '../checks/contrast.mjs'
import { goals as contrast } from '../ui/action-report.mjs'
import old from '../../flow/open.json' with { type: 'json' }
import outside from '../dev/out.json' with { type: 'json' }

const original = readFileSync(new URL('../../../public/app.js', import.meta.url), 'utf8')
const block = original.split('const goals = [')[1].split('const ideas = [')[0]
const examples = Array.from(block.matchAll(/\['[^']+', '[^']+', '([^']+)'\]/g), (v) => v[1])
assert.equal(examples.length, 6)
assert.equal(outside.length, 12)
assert.equal(old.length, 32)
const tagged = (set, rows) => rows.map(({ id, text }) => ({ id, set, text }))
const named = (set, texts) =>
  tagged(
    set,
    texts.map((text, i) => ({ id: set + (i + 1), text }))
  )
const cohort = [
  ...tagged('contrast', contrast),
  ...tagged('public', old),
  ...named('external', outside),
  ...named('example', examples),
]
assert.equal(new Set(cohort.map((t) => t.text)).size, 66)
assert.equal(new Set(cohort.map((t) => t.id)).size, 66)
const schedule = (smoke = false) => {
  const selected = smoke
    ? [cohort[0], cohort[16], cohort[48], cohort[60]]
    : [...cohort].sort((a, b) => (sha(a.id) < sha(b.id) ? -1 : 1))
  return selected.flatMap((q, i) =>
    (smoke ? [0] : [0, 1]).flatMap((n) => {
      const arms = ['lab', 'omit']
      if ((n + i) % 2) arms.reverse()
      return arms.map((arm, j) => ({
        ...q,
        arm,
        position: j + 1,
        repeat: n + 1,
        mode: 'submit',
        width: 390,
        height: 844,
      }))
    })
  )
}
const scripts = ['measure.mjs', '../diagnosis/paired.mjs']
const labHash = 'cbd7669dfccdb882053aa0bb02c10db5f40e5159f9728da4b68e008f186bf09b'
const ablatedHash = '048abeccd8062e9a361f36f433554fb06cca29334a19f976a8ca51fb3a1cf976'
async function run(lab, direct, out, flag) {
  assert(flag == null || flag === '--smoke')
  const tasks = schedule(!!flag)
  await withBrowser(
    [lab, direct],
    scripts,
    async (meta, visit) => {
      assert.equal(meta.lab.sha256, labHash)
      assert.equal(meta.omit.sha256, ablatedHash)
      assert(meta.cssEqual)
      writeFileSync(
        out,
        JSON.stringify({ ...meta, smoke: !!flag, digest: sha(JSON.stringify(tasks)) }) + '\n',
        { flag: 'wx' }
      )
      for (const task of tasks) {
        const row = { ...task }
        await visit(row, (page) => measure(page, row))
        appendFileSync(out, JSON.stringify(row) + '\n')
      }
    },
    ['lab', 'omit']
  )
}
function timing(values) {
  const n = values.length
  const s = [...values].sort((a, b) => a - b)
  const round = (x) => Number(x.toFixed(2))
  return n
    ? { n, p50: round((s[(n - 1) >> 1] + s[n >> 1]) / 2), p95: round(s[Math.ceil(n * 0.95) - 1]) }
    : { n }
}
function inspect(bytes) {
  const [meta, ...rows] = bytes.toString().trimEnd().split('\n').map(JSON.parse)
  const tasks = schedule(meta.smoke)
  assert.equal(tasks.length, rows.length)
  assert.equal(meta.lab.sha256, labHash)
  assert.equal(meta.omit.sha256, ablatedHash)
  assert.equal(meta.digest, sha(JSON.stringify(tasks)))
  for (const [name, v] of Object.entries(meta.scripts))
    assert.equal(v, sha(readFileSync(new URL('../ui/' + name, import.meta.url))))
  for (const [i, r] of rows.entries()) {
    for (const k of Object.keys(tasks[i])) assert.equal(r[k], tasks[i][k])
    assert.equal(r.query, r.text)
    assert(!r.errors.length && r.ms >= r.sync && r.ms >= 0)
    r.branch = r.declined
      ? 'decline'
      : r.route === 'Daero · 관계 모델' || r.route === 'Daero · 타입 규칙'
        ? 'direct'
        : 'other'
    if (r.set === 'contrast')
      r.test = !!(
        r.source &&
        challenge(
          r.source,
          contrast.find((q) => q.id === r.id)
        ).pass
      )
  }
  const pairs = []
  const changes = []
  for (let i = 0; i < rows.length; i += 2) {
    const pair = Object.fromEntries(rows.slice(i, i + 2).map((r) => [r.arm, r]))
    const { lab, omit } = pair
    assert(lab.id === omit.id && lab.repeat === omit.repeat)
    const same =
      lab.source === omit.source && lab.tools === omit.tools && lab.branch === omit.branch
    if (!same) changes.push({ id: lab.id, repeat: lab.repeat, old: lab.branch, new: omit.branch })
    pairs.push({ ...pair, same, delta: omit.ms - lab.ms })
  }
  const summarize = (pairs) => {
    const stats = {}
    for (const arm of ['lab', 'omit']) {
      const rows = pairs.map((p) => p[arm])
      const count = (k) => rows.filter((r) => r.branch === k).length
      stats[arm] = {
        delay: timing(rows.map((r) => r.ms)),
        sync: timing(rows.map((r) => r.sync)),
        load: timing(rows.map((r) => r.load)),
        direct: count('direct'),
        oldRoute: count('other'),
        declined: count('decline'),
        contrastCorrect: rows.filter((r) => r.test).length,
      }
    }
    return {
      ...stats,
      withinPair: timing(pairs.map((p) => p.delta)),
      changed: pairs.filter((p) => !p.same).length,
      faster: pairs.filter((p) => p.delta < 0).length,
    }
  }
  const grouped = (f) =>
    Object.fromEntries(Object.entries(Object.groupBy(pairs, f)).map(([k, p]) => [k, summarize(p)]))
  const unstable = []
  for (const [k, values] of Object.entries(Object.groupBy(rows, (r) => r.id + '-' + r.arm)))
    if (new Set(values.map((r) => [r.response, r.route, r.source, r.tools].join('|'))).size > 1)
      unstable.push(k)
  return {
    sha256: sha(bytes),
    visits: rows.length,
    smoke: meta.smoke,
    all: summarize(pairs),
    bySet: grouped((p) => p.lab.set),
    byLab: grouped((p) => p.lab.branch),
    byLead: grouped((p) => (p.lab.position === 1 ? 'lab' : 'omit')),
    changes,
    unstable,
  }
}
const [cmd, ...args] = process.argv.slice(2)
if (cmd === 'run') await run(...args)
else {
  assert(cmd === 'report')
  const raw = readFileSync(args[0])
  console.log(JSON.stringify(inspect(args[0].endsWith('.gz') ? gunzipSync(raw) : raw), null, 2))
}
