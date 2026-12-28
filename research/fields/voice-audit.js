import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readRows, quantile, ms } from './study.js'
import { checksum, artifact, paired, tally } from './audit.js'
import { inspect, times } from './voice-check.js'
import { check } from './check.js'
import { compile } from './compile.js'

const good = (r) => !r.reason && r.passed > 0
const tallyCuts = (array, name) =>
  [0, 1, 2, 3].map((i) => array.filter((r) => r[name].ok[i]).length)
const describe = (items, arm) => {
  const points = items.filter((r) => r[arm].stable !== null).map((r) => r[arm].stable)
  const final = items.filter((r) => r[arm].delay !== null).map((r) => r[arm].delay)
  return {
    counts: tallyCuts(items, arm),
    stable: points.length ? [0.5, 0.95].map((q) => ms(quantile(points, q))) : [],
    done: final.length ? [0.5, 0.95].map((q) => ms(quantile(final, q))) : [],
    lateLosses: items.filter((r) => r[arm].stalled).map((r) => r.id),
    browser: items.filter((r) => r[arm].browser).length,
    disagreements: items.filter((r) => r[arm].browser !== r[arm].ok[3]).map((r) => r.id),
    steps: items.reduce((s, r) => s + r[arm].steps, 0),
    failures: tally(
      items.filter((r) => !r[arm].ok[3]),
      (r) => r[arm].reason
    ),
  }
}
function group(rows) {
  const typed = rows.filter((r) => r.typed).length
  const standard = tallyCuts(rows, 'standard')
  const drafts = tallyCuts(rows, 'drafts')
  return { n: rows.length, typed, standard, drafts }
}

function verifyAudio(source, reference, arm, manifest, audioDir) {
  const [header, ...rows] = readRows(source)
  assert.equal(header.artifact, artifact)
  assert.equal(header.synthetic, true)
  assert.equal(header.kind, 'speech')
  assert.equal(header.drafts, arm === 'drafts')
  assert.equal(header.order, 'alternate-pairs')
  assert.equal(header.samples, manifest.length)
  assert.equal(rows.length, manifest.length)
  assert.deepEqual(header.models, ['zip-stream', 'zip-batch'])
  assert.equal(header.cpu, reference.cpu)
  assert.equal(header.version, reference.browser)
  const checked = []
  for (const [i, row] of rows.entries()) {
    const goal = manifest[i]
    assert.equal(row.id, goal.id)
    assert.equal(row.speaker, goal.speaker)
    assert.equal(row.first, Math.floor(i / 2) % 2 === Number(header.drafts))
    assert.match(row.wav, /^[a-f0-9]{64}$/)
    if (audioDir)
      assert.equal(row.wav, checksum(join(audioDir, row.id + '-' + row.speaker + '.wav')))
    assert.ok(row.duration > 0 && row.duration < 30000)
    if (!row.error) {
      assert.ok(row.done > 0 && row.ended > 0 && row.endpoint > 0)
      assert.ok(row.events.at(-1)?.final)
      assert.ok(row.frames.length)
      assert.equal(row.frames.at(-1).text, row.events.at(-1).raw.trim())
    }
    let last = 0
    for (const e of row.events) {
      assert.ok(e.time >= last)
      last = e.time
    }
    last = 0
    for (const f of row.frames) {
      assert.ok(f.at >= last)
      assert.ok(row.events.some((e) => e.raw.trim() === f.text && e.time <= f.at))
      last = f.at
    }
    const result = times(row, goal.query)
    const browser = good(row.actions)
    if (browser && result.ok[3]) assert.equal(result.steps, row.actions.passed)
    checked.push({
      ...result,
      stable: result.stable === null ? null : ms(result.stable),
      delay: row.done ? ms(row.done - Math.min(row.duration, row.ended)) : null,
      browser,
      first: row.first,
      wav: row.wav,
      duration: row.duration,
    })
  }
  return checked
}

export function koreanAudit({ typed, standard, drafts, goals, audioDir }) {
  const manifest = readRows(goals)
  assert.equal(manifest.length, 40)
  assert.equal(checksum(goals), '576177db3e5b77cbcbb1f917172f4316ebfed384c9a7337f03ea0229805c83f8')
  const [meta, ...inputs] = readRows(typed)
  assert.equal(inputs.length, manifest.length)
  assert.equal(meta.count, manifest.length)
  assert.equal(meta.kind, 'korean')
  assert.equal(meta.html, artifact)
  assert.equal(meta.manifest, checksum(goals))
  const base = verifyAudio(standard, meta, 'standard', manifest, audioDir)
  const trial = verifyAudio(drafts, meta, 'drafts', manifest, audioDir)
  const results = manifest.map(({ id, stratum, request, query }, i) => {
    const entry = inputs[i]
    assert.equal(entry.id, id)
    assert.equal(entry.text, request)
    assert.equal(base[i].wav, trial[i].wav)
    assert.equal(base[i].duration, trial[i].duration)
    assert.notEqual(base[i].first, trial[i].first)
    assert.ok(entry.sync >= 0 && entry.frames >= entry.sync)
    const ref = check(query, compile(query, true), true)
    assert.ok(good(ref))
    const details = inspect(query, entry)
    assert.deepEqual(details, entry.graded)
    if (good(details)) assert.equal(details.passed, ref.passed)
    if (good(entry.actions)) assert.equal(entry.actions.passed, ref.passed)
    return {
      id,
      stratum,
      typed: good(details) && good(entry.actions),
      mismatch: good(details) !== good(entry.actions),
      standard: base[i],
      drafts: trial[i],
    }
  })
  const by = {}
  for (const key of new Set(results.map((r) => r.stratum)))
    by[key] = group(results.filter((r) => r.stratum === key))
  const pairedChanges = [0, 1, 2, 3].map((i) =>
    paired(
      results,
      (r) => r.drafts.ok[i],
      (r) => r.standard.ok[i]
    )
  )
  const a = describe(results, 'standard'),
    b = describe(results, 'drafts')
  const overall = group(results)
  const targets = {
    typed: overall.typed >= 32,
    early: b.counts[1] >= 20,
    late: b.counts[2] >= 32,
    beatsStandard: b.counts[1] > a.counts[1],
  }
  return {
    cpu: meta.cpu,
    browser: meta.browser,
    overall,
    by,
    pairedChanges,
    typedDisagreements: results.filter((r) => r.mismatch).map((r) => r.id),
    typedFrames: [0.5, 0.95].map((q) =>
      quantile(
        inputs.map((x) => x.frames),
        q
      )
    ),
    standard: a,
    drafts: b,
    targets,
    passed: Object.values(targets).every(Boolean),
    ids: results.map(({ id, typed, standard, drafts }) => [
      id,
      +typed,
      standard.ok.map(Number).join(''),
      drafts.ok.map(Number).join(''),
    ]),
  }
}
