import assert from 'node:assert/strict'
import { byID, lines, save, read, sha, norm } from '../catalog.mjs'
import { jsonl, resultDir } from '../export.mjs'
import { testProgram } from '../grade.mjs'
import { schedule, stats } from './queue.mjs'
const dir = process.argv[2]
const frozen = JSON.parse(read(resultDir, 'speech-report.json'))
const corpus = JSON.parse(read(resultDir, 'dev-manifest.json'))
for (const [k, v] of Object.entries(corpus.sha256)) assert.equal(sha(read(dir, k)), v)
for (const [k, v] of Object.entries(frozen.sha256)) assert.equal(sha(read(dir, k + '.jsonl')), v)
const get = (name) => jsonl(dir, name + '.jsonl')
const sources = byID(get('streams'))
const old = byID(get('speech-offers'))
const samples = byID(get('speech-grades'))
const texts = byID(get('voice'))
const signals = get('timed'),
  clocks = byID(get('plan-times'))
const limits = byID(get('limits')),
  energy = byID(get('energy'))
const cases = new Map(get('cases').map((x) => [x.scene.id, x]))
for (const map of [byID(signals), sources, old, samples, texts, limits, energy, clocks])
  assert.equal(map.size, 128)
assert.equal(signals.length, 128)
const methods = ['direct', 'release', 'research']
const modes = ['full', 'auto']
function analyze(signal) {
  const { id } = signal
  const sample = samples.get(id),
    ref = sources.get(id),
    stats = limits.get(id)
  assert.equal(ref.sha256, stats.sha256)
  const clip = energy.get(id)
  const { root, side, voice } = sample
  assert.equal(stats.ms, ref.ms)
  assert.equal(stats.delta, stats.stop - stats.ms)
  assert.equal(clip.clipped, stats.delta < 0)
  const { scene, solutions } = cases.get(root)
  const cache = new Map()
  function grade(specs) {
    if (!specs.length) return 'none'
    if (specs.length !== 1 || specs[0].type !== 'program') return 'other'
    const { source } = specs[0]
    if (!cache.has(source)) {
      const result = testProgram(source, scene, solutions[side])
      cache.set(source, result.hit ? 'hit' : result.loose ? 'partial' : 'miss')
    }
    return cache.get(source)
  }
  const out = {
    id,
    root,
    side,
    voice,
    ms: ref.ms,
    trigger: stats.trigger,
    delta: stats.delta,
    tail: clip.beyondStopMs.minus40,
    changed: norm(signal.full.asr.last) !== norm(signal.auto.asr.last),
  }
  for (const mode of modes) {
    const { asr, direct } = signal[mode]
    assert.equal(asr.stop, direct.stop)
    if (mode === 'full') {
      for (const key of ['asr', 'direct']) {
        const { stop, changes, last } = signal[mode][key]
        assert.deepEqual({ stop, changes, last }, ref[key])
      }
    } else assert.equal(asr.stop, stats.stop)
    out[mode] = { stop: asr.stop, exact: norm(asr.last) === norm(texts.get(id).text) }
    for (const name of methods) {
      const plan = clocks.get(id)[mode][name]
      if (name !== 'direct') {
        assert(plan)
        if (mode === 'full')
          assert.deepEqual(
            { history: plan.history, final: plan.final },
            old.get(id)[name + 'Stream']
          )
      }
      const { history, final, ...clock } = schedule(name === 'direct' ? direct : asr, plan)
      const last = grade(final)
      if (mode === 'full')
        assert.equal(last, sample[name === 'direct' ? name : name + 'Stream'].last)
      const before = history
        .filter(([at]) => at < Math.min(ref.ms, asr.stop))
        .map(([t, x]) => [t, grade(x)])
      const stable = before.slice(before.findLastIndex(([, g]) => g !== 'hit') + 1)
      const wrongPreview = before.some(([, g]) => g !== 'hit' && g !== 'none')
      const endReady = asr.stop + clock.latency
      out[mode][name] = {
        ...clock,
        last,
        wrongPreview,
        leadMs: last === 'hit' && stable.length ? ref.ms - stable[0][0] : null,
        endAfterFileMs: endReady - ref.ms,
      }
    }
  }
  return out
}
const rows = signals.map(analyze)
const sum = (fn, xs = rows) => xs.reduce((a, b) => a + fn(b), 0)
const count = (fn, xs = rows) => xs.filter(fn).length
const pct = (n) => Math.round(1e4 * n) / 100
const clip = rows.filter((r) => r.delta < 0)
const keep = rows.filter((r) => r.delta >= 0)
const report = {
  n: rows.length,
  lengths: stats(rows.map((x) => x.ms)),
  limit: {
    cap: count((r) => r.trigger === 'cap'),
    early: clip.length,
    earlyQuiet: count((r) => r.trigger === 'quiet', clip),
    tailAboveMinus40ms: stats(clip.map((r) => r.tail)),
    lagMsIfComplete: stats(keep.map((r) => r.delta)),
    shortfallMsIfClipped: stats(clip.map((r) => -r.delta)),
    transcriptChanged: count((r) => r.changed),
    changedIfClipped: count((r) => r.changed, clip),
    changedIfComplete: count((r) => r.changed, keep),
  },
  voices: {},
}
for (const voice of ['F5', 'M5']) {
  const set = rows.filter((x) => x.voice === voice)
  report.voices[voice] = {
    n: set.length,
    early: count((x) => x.delta < 0, set),
    cap: count((x) => x.trigger === 'cap', set),
    earlyQuiet: count((x) => x.delta < 0 && x.trigger === 'quiet', set),
    exactFull: count((x) => x.full.exact, set),
    exactAuto: count((x) => x.auto.exact, set),
  }
}
for (const mode of modes) {
  report[mode] = { exact: count((x) => x[mode].exact) }
  for (const name of methods) {
    const result = (x) => x[mode][name]
    const hit = (x) => result(x).last === 'hit'
    const timing = rows.map(result)
    report[mode][name] = {
      offered: count((x) => result(x).last !== 'none'),
      hit: count(hit),
      early: count((x) => result(x).leadMs != null),
      wrongPreview: count((x) => result(x).wrongPreview),
      latencyMs: stats(timing.map((x) => x.latency)),
      lastPacketLagMs: stats(timing.map((x) => x.queued)),
      processingPercent: pct(sum((x) => result(x).work) / sum((x) => x[mode].stop)),
      relativeToWavPercent: pct(sum((x) => result(x).work) / sum((x) => x.ms)),
      ...(mode === 'auto'
        ? {
            lost: count((x) => x.full[name].last === 'hit' && !hit(x)),
            gained: count((x) => x.full[name].last !== 'hit' && hit(x)),
            endAfterFileMsIfComplete: stats(keep.map((x) => result(x).endAfterFileMs)),
          }
        : {}),
    }
  }
}
save(dir, 'latency.jsonl', lines(rows))
report.sha256 = Object.fromEntries(
  [
    'limits.jsonl',
    'energy.jsonl',
    'timed-env.json',
    'timed.jsonl',
    'plan-times.jsonl',
    'latency.jsonl',
  ].map((file) => [file, sha(read(dir, file))])
)
save(dir, 'latency-report.json', JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
