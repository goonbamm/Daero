import assert from 'node:assert/strict'
import { testProgram } from '../grade.mjs'
import { byID, read, save, sha, lines, norm } from '../catalog.mjs'
import frozen from '../results/dev-manifest.json' with { type: 'json' }
import score from '../results/dev-report.json' with { type: 'json' }
const dir = process.argv[2]
const load = (k) =>
  read(dir, k + '.jsonl')
    .trim()
    .split('\n')
    .map(JSON.parse)
for (const [k, h] of Object.entries(frozen.sha256)) assert.equal(sha(read(dir, k)), h)
assert.equal(sha(read(dir, 'grading.jsonl')), score.details)
const requests = byID(load('requests'))
const targets = byID(load('targets'))
const clean = byID(load('grading'))
const cases = byID(load('cases').map((x) => ({ id: x.scene.id, ...x })))
const recordings = load('voice')
const streams = byID(load('streams'))
const programs = byID(load('speech-offers'))
const timings = byID(load('speech-times'))
const arms = ['direct', 'releaseLast', 'releaseStream', 'researchLast', 'researchStream']
function edits(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++)
      row.push(Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)))
    prev = row
  }
  return prev.at(-1)
}
const grades = recordings.map(({ id, text, voice }) => {
  const [key, tag] = id.split('-')
  assert.equal(tag, voice)
  assert.equal(requests.get(key).text, text)
  const { root, action, side } = targets.get(key)
  assert.equal(action, 'build')
  const { scene, solutions } = cases.get(root)
  const cache = new Map()
  function grade(specs) {
    if (!specs?.length) return 'none'
    if (specs.length !== 1 || specs[0].type !== 'program') return 'other'
    const { source } = specs[0]
    if (!cache.has(source)) cache.set(source, testProgram(source, scene, solutions[side]))
    const test = cache.get(source)
    return test.hit ? 'hit' : test.loose ? 'partial' : 'miss'
  }
  const { asr, ms } = streams.get(id)
  const o = programs.get(id)
  const ref = norm(text),
    hyp = norm(asr.last)
  const r = {
    id,
    key,
    voice,
    root,
    side,
    ms,
    changes: asr.changes.length,
    exact: ref === hyp,
    edit: edits(ref, hyp),
    length: ref.length,
  }
  for (const arm of arms) {
    const { history, final } = o[arm]
    const previews = history.map(([t, x]) => [t, grade(x)])
    const last = grade(final)
    const early = previews.filter(([t]) => t < ms)
    const hasWrong = early.some(([, z]) => z !== 'none' && z !== 'hit')
    const tail = early.slice(early.findLastIndex(([, z]) => z !== 'hit') + 1)
    r[arm] = {
      last,
      wrongPreview: hasWrong,
      leadMs: last === 'hit' && tail.length ? ms - tail[0][0] : null,
    }
  }
  for (const a of ['release', 'research']) {
    r[a + 'Original'] = Boolean(clean.get(key)[a].hit)
    r[a + 'Different'] =
      JSON.stringify(o[a + 'Last'].final) !== JSON.stringify(o[a + 'Stream'].final)
  }
  return r
})
assert.equal(grades.length, 128)
const count = (rows, pred) => rows.filter(pred).length
const total = (rows, fn) => rows.reduce((n, x) => n + fn(x), 0)
const pct = (v) => Math.round(v * 1e4) / 100
const p95 = (xs) => xs.toSorted((a, b) => a - b)[Math.ceil(0.95 * xs.length) - 1]
const result = {
  files: grades.length,
  seconds: total(grades, (x) => x.ms) / 1000,
  changes: total(grades, (x) => x.changes),
  exact: count(grades, (x) => x.exact),
  characterErrorPercent: pct(total(grades, (x) => x.edit) / total(grades, (x) => x.length)),
}
for (const a of ['asr', 'direct']) {
  const times = [...timings.values()].map((x) => x[a])
  result[a + 'Timing'] = {
    flushP95ms: p95(times.map((x) => x.flushMs)),
    processingPercent: pct(total(times, (x) => x.totalMs) / (1000 * result.seconds)),
  }
}
const paired = Object.values(Object.groupBy(grades, (r) => r.key))
assert(paired.length === 64 && paired.every((xs) => xs.length === 2 && xs[0].voice !== xs[1].voice))
for (const arm of arms) {
  const hits = (x) => x[arm].last === 'hit'
  const armResult = {
    offered: count(grades, (x) => x[arm].last !== 'none'),
    hit: count(grades, hits),
    bothVoices: count(paired, (xs) => xs.every(hits)),
    eitherVoice: count(paired, (xs) => xs.some(hits)),
    partial: count(grades, (x) => x[arm].last === 'partial'),
    wrongPreview: count(grades, (x) => x[arm].wrongPreview),
    early: count(grades, (x) => x[arm].leadMs !== null),
  }
  if (arm !== 'direct') {
    const name = arm.replace(/Last|Stream/, '')
    armResult.lost = count(grades, (x) => x[name + 'Original'] && !hits(x))
    armResult.gained = count(grades, (x) => !x[name + 'Original'] && hits(x))
    armResult.changedAcrossTextModes = count(grades, (x) => x[name + 'Different'])
  }
  result[arm] = armResult
}
save(dir, 'speech-grades.jsonl', lines(grades))
result.sha256 = Object.fromEntries(
  ['voice', 'pronunciation', 'streams', 'speech-times', 'speech-offers', 'speech-grades'].map(
    (k) => [k, sha(read(dir, k + '.jsonl'))]
  )
)
save(dir, 'speech-report.json', JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(result, null, 2))
