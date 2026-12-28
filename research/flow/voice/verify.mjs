// Validate paired evidence before independent scoring. No semantic verdicts here.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
const [goals, traces, paired, audio] = process.argv.slice(2)
if (!paired)
  throw Error('Usage: node verify.mjs goals.json traces.jsonl paired.jsonl [wav-directory]')
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const read = (file) => readFileSync(file, 'utf8').trimEnd().split('\n')
const [header, ...lines] = read(traces)
const [run, ...results] = read(paired).map(JSON.parse)
const raw = readFileSync(goals)
const ids = JSON.parse(raw).map((g) => g.id)
assert.deepEqual(JSON.parse(header), run.meta)
const { count, smoke, sampleRate, block, goals: digest } = run.meta
assert.equal(hash(raw), digest)
assert.equal(count, smoke ? 1 : 32)
assert.equal(lines.length, count)
assert.equal(results.length, 2 * count)
assert.equal(new Set(ids).size, ids.length)
for (const [i, line] of lines.entries()) {
  const { id, wav, sha256, speechEnd, events, decodeMs, processedMs } = JSON.parse(line)
  assert.equal(id, ids[i])
  assert.equal(wav, String(i + 1).padStart(2, '0') + '.wav')
  if (audio) assert.equal(hash(readFileSync(join(audio, wav))), sha256)
  let clock = 0
  const ticks = decodeMs.map((cost, i) => {
    clock = Math.max(clock, Math.min(((i + 1) * block * 1000) / sampleRate, processedMs)) + cost
    return clock
  })
  assert(Math.abs(ticks.at(-1) - events.at(-1)[0]) < 0.001)
  for (const [i, [at]] of events.entries()) {
    assert(at > 0 && (!i || at >= events[i - 1][0]))
    assert(ticks.some((t) => Math.abs(t - at) < 0.001))
  }
  for (const arm of [0, 1]) {
    const pair = results.filter((r) => r.id === id && r.arm === arm)
    assert.equal(pair.length, 1)
    const [r] = pair
    assert.equal(r.trace, hash(line))
    assert.equal(r.speechEnd, speechEnd)
    assert.equal(r.asrFinalMs, events.at(-1)[0] - speechEnd)
    if (r.arrivals) {
      assert.equal(r.arrivals.length, events.length)
      assert(r.arrivals.every((at, i) => at >= events[i][0]))
      assert.equal(r.finalMs, r.arrivals.at(-1) - speechEnd)
      assert(r.retentionCheckMs >= r.finalMs)
      if (r.retained) assert(r.action?.changed && r.final.active && r.actionConfirmedMs != null)
    } else assert(r.errors.length && !r.retained)
    assert.equal(r.retained250, !r.errors.length && r.retained && r.actionConfirmedMs <= 250)
  }
}
for (const [arm, name] of run.arms.entries()) {
  const rows = results.filter((r) => r.arm === arm)
  const n = (key) => rows.filter((r) => r[key]).length
  console.log({
    name,
    smoke,
    count,
    first: n('first'),
    action: n('action'),
    retained: n('retained'),
    retained250: n('retained250'),
    errors: rows.filter((r) => r.errors.length).length,
  })
}
