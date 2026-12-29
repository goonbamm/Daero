// Microbenchmark only. Real speech, browsers and semantic accuracy are out of scope.
import assert from 'node:assert/strict'
import { cpus, arch, platform } from 'node:os'
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { model, digest } from '../factors/load.mjs'
import { scores } from '../factors/reader.js'
import { local } from '../local/load.mjs'
import { evidence, makeLocal, compact } from '../local/positions.js'
import { open, pack, planner } from './packed.mjs'

const file = (path) => readFileSync(new URL(path, import.meta.url))
const base = model('plus'),
  aligned = local('aligned')
const original = makeLocal(base, aligned)
const steps = file('../../flow/voice/traces.jsonl').toString().trim().split('\n').map(JSON.parse)
const meta = steps.shift()
assert(meta.synthetic && meta.count === 32 && steps.length === 32)
const traces = steps.map((row) => row.events.map(([, text]) => text))
const full = JSON.parse(file('../../flow/reading.json')).map((x) => [x.text])
assert.equal(full.length, 32)
const rereads = traces.reduce(
  (a, xs) => a + xs.filter((s, i) => i && !s.startsWith(xs[i - 1])).length,
  0
)
const methods = ['original', 'shared', 'incremental']
const sequence = ['012', '120', '201', '210', '021', '102']
const datasets = { scores: traces, planner: traces, submitted: full }
const hashes = Object.fromEntries(
  [
    'packed.mjs',
    'bench.mjs',
    '../../flow/voice/traces.jsonl',
    '../../flow/reading.json',
    '../local/positions.js',
    '../factors/reader.js',
    '../local/model/aligned.json.gz',
    '../factors/model/plus.json.gz',
    '../../../public/flow-ops.js',
    '../../../public/flow-compiler.js',
    '../../../public/capabilities.js',
    '../../../public/expr.js',
    '../../../public/program.js',
  ].map((x) => [x, digest(file(x))])
)
const clock = process.hrtime.bigint
const start = clock()
const data = pack(base, aligned)
const buildMs = Number(clock() - start) / 1e6
const dict = open(data)
const arrays = [data.offsets, data.edges, data.chars, data.weights]
const disk = Buffer.concat([
  ...arrays.map((a) => Buffer.from(a.buffer)),
  Buffer.from(
    JSON.stringify({
      lengths: arrays.map((x) => x.length),
      bias: data.bias,
      labels: data.labels,
    })
  ),
])
const compressed = gzipSync(disk)
const cursor = dict.cursor()
const stream = planner(dict, dict.cursor(), true)
const plain = planner(dict, dict.cursor(), false)
const controls = [
  '',
  '질문',
  '질문',
  '기록 0.3',
  '기록 ０',
  '12,400원 중에',
  '12,400원',
  '한글',
  'ABC🐟',
  '주주주주'.repeat(60),
  '주주주',
  '서울 몇 번',
  '취소',
  '',
  '가'.repeat(270),
]
const noise = []
let seed = 403
const next = (n) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed % n
}
const fragments = [
  '메뉴',
  '최대',
  '백',
  '건수',
  '2.3',
  '123',
  '가',
  'ᄀ',
  'ᅡ',
  '다시',
  '100',
  '_',
  '?',
  'A',
  '분',
  '현금',
  '총',
  '초과',
  '평균',
  '10',
  '일',
  '㎏',
  '→',
  ' ',
]
let sentence = ''
for (let i = 0; i < 768; i++) {
  const from = next(sentence.length + 1)
  sentence =
    sentence.slice(0, from) + fragments[next(fragments.length)] + sentence.slice(from + next(5))
  noise.push(sentence)
}
function validate() {
  const counts = {}
  const other = dict.cursor()
  for (const [name, input] of Object.entries({
    trace: traces,
    submitted: full,
    controls: [controls, noise],
  })) {
    let n = 0,
      emitted = 0
    for (const texts of input) {
      cursor.reset()
      for (const text of texts) {
        const expected = { scores: scores(base, text), evidence: evidence(aligned, text) }
        assert.deepEqual(cursor.read(text), expected)
        assert.deepEqual(other.read(text, false), expected)
        const app = original(text)
        assert.deepEqual(stream(text), app)
        assert.deepEqual(plain(text), app)
        if (app) emitted++
        n++
      }
    }
    counts[name] = { n, emitted }
  }
  assert.throws(() => cursor.read('가'.repeat(271)), RangeError)
  assert.equal(stream('가'.repeat(271)), null)
  assert.equal(counts.trace.n, 788)
  let total = 0,
    preserved = 0
  for (const items of traces) {
    let old = ''
    for (const s of items) {
      const now = compact(s)
      let i = 0
      while (i < now.length && now[i] === old[i]) i++
      total += now.length
      preserved += now === old ? now.length : Math.max(0, i - 3)
      old = now
    }
  }
  return {
    hashes,
    counts,
    rereads,
    characters: total,
    unchangedCenters: preserved,
    states: dict.size,
    indexBytes: arrays.reduce((a, x) => a + x.byteLength, 0),
    cursorArrayBytes: cursor.bufferBytes,
    oldGzipBytes:
      file('../factors/model/plus.json.gz').length + file('../local/model/aligned.json.gz').length,
  }
}
function variant(task, method) {
  const c = dict.cursor()
  const originalScore = (t) => ({ scores: scores(base, t), evidence: evidence(aligned, t) })
  const reuse = method === 'incremental'
  const read =
    method === 'original'
      ? task === 'scores'
        ? originalScore
        : original
      : task === 'scores'
        ? (t) => c.read(t, reuse)
        : planner(dict, c, reuse)
  return { read, reset: method === 'original' ? () => {} : c.reset }
}
let sink = 0
function measure(task, x) {
  const ns = []
  let emitted = 0
  for (const texts of datasets[task]) {
    for (const [index, text] of texts.entries()) {
      const before = clock()
      if (index === 0) x.reset()
      const result = x.read(text)
      const end = clock()
      ns.push(Number(end - before))
      if (result) emitted++
      sink += task === 'scores' ? result.evidence[0].probability : (result?.source.length ?? 0)
    }
  }
  return { ns, emitted }
}
function run(diagnostics) {
  const result = {
    diagnostics,
    env: {
      node: process.version,
      arch: arch(),
      os: platform(),
      cpu: cpus()[0].model,
      started: new Date().toISOString(),
      buildMs,
      gzipBytes: compressed.length,
    },
    timings: {},
  }
  for (const task of Object.keys(datasets)) {
    const arms = methods.map((m) => variant(task, m))
    for (let i = 0; i < 2; i++) for (const arm of arms) measure(task, arm)
    const rows = []
    for (const order of sequence)
      for (const i of order) rows.push({ method: methods[i], ...measure(task, arms[i]) })
    result.timings[task] = rows
  }
  assert(sink > 0)
  return result
}
const sorted = (xs) => [...xs].sort((a, b) => a - b)
const median = (xs) => {
  const a = sorted(xs)
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2
}
const p95 = (xs) => sorted(xs)[Math.ceil(0.95 * xs.length) - 1]
function summarize(log, diagnostics) {
  assert.deepEqual(log.diagnostics, diagnostics)
  console.log(log.env, { ...diagnostics, hashes: undefined })
  const table = []
  for (const [task, units] of Object.entries(datasets)) {
    const rows = log.timings[task],
      n = units.flat().length
    assert.deepEqual(
      rows.map((x) => x.method),
      sequence
        .join('')
        .split('')
        .map((i) => methods[i])
    )
    for (const method of methods) {
      const trials = rows.filter((x) => x.method === method)
      for (const x of trials) {
        assert.equal(x.ns.length, n)
        assert.equal(
          x.emitted,
          task === 'scores'
            ? n
            : diagnostics.counts[task === 'submitted' ? 'submitted' : 'trace'].emitted
        )
        assert(x.ns.every((t) => Number.isSafeInteger(t) && t > 0))
      }
      const times = trials[0].ns.map((_, i) => median(trials.map((x) => x.ns[i])) / 1000)
      const allTimes = trials.flatMap((x) => x.ns.map((t) => t / 1000))
      const roundMedians = trials.map((x) => median(x.ns) / 1000)
      const dec = (x) => Number(x.toFixed(2))
      table.push({
        task,
        method,
        n,
        us50: dec(median(times)),
        us95: dec(p95(times)),
        pooled95: dec(p95(allTimes)),
        msPerPass: dec(median(trials.map((x) => x.ns.reduce((a, b) => a + b, 0) / 1e6))),
        minRound50: dec(Math.min(...roundMedians)),
        maxRound50: dec(Math.max(...roundMedians)),
      })
    }
  }
  console.table(table)
}
const [mode, path] = process.argv.slice(2)
assert(['--run', '--check', '--parity'].includes(mode))
const diagnostics = validate()
if (mode === '--parity') console.log({ ...diagnostics, hashes: undefined })
else {
  const result =
    mode === '--run' ? run(diagnostics) : JSON.parse(gunzipSync(file('timings.json.gz')))
  summarize(result, diagnostics)
  if (mode === '--run' && path)
    writeFileSync(path, gzipSync(JSON.stringify(result)), { flag: 'wx' })
}
