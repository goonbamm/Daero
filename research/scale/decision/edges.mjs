// Arithmetic probe for a possible relation scorer. No optimizer, examples,
// learned weights or connection to the shipped planner. Inputs are bounded
// small integers so we can compare every score exactly, with no tolerance.
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { readFileSync, writeFileSync } from 'node:fs'
import { digest } from '../factors/load.mjs'
const D = 32,
  K = 8,
  R = 8,
  steps = 64,
  seed = 403
const order = ['012', '120', '201', '210', '021', '102']
const methods = ['expanded', 'factorized', 'oneChanged']
const configs = [16, 24]

function fixture(n) {
  let state = seed
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return (state % 7) - 3
  }
  const vector = (len) => Int8Array.from({ length: len }, rand)
  const u = vector(D * K),
    v = vector(D * K),
    role = vector(R * K),
    bias = vector(R)
  const matrix = new Int32Array(R * D * D)
  for (let r = 0; r < R; r++)
    for (let a = 0; a < D; a++)
      for (let b = 0; b < D; b++)
        for (let k = 0; k < K; k++)
          matrix[(r * D + a) * D + b] += u[a * K + k] * role[r * K + k] * v[b * K + k]
  const initial = vector(n * D)
  let current = initial
  const frames = Array.from({ length: steps }, (_, step) => {
    const i = (7 * step + 3) % n
    current = current.slice()
    current.set(vector(D), i * D)
    return { x: current, i }
  })
  return { n, u, v, role, bias, matrix, initial, frames }
}

// The expanded reference uses the very same score function with each
// relation matrix materialized once. It is not a separately fitted baseline.
function expanded({ n, matrix, bias }) {
  const scratch = new Int32Array(D),
    output = new Int32Array(n * n * R)
  return (x) => {
    for (let i = 0; i < n; i++)
      for (let r = 0; r < R; r++) {
        scratch.fill(0)
        for (let a = 0; a < D; a++)
          for (let b = 0; b < D; b++) scratch[b] += x[i * D + a] * matrix[(r * D + a) * D + b]
        for (let j = 0; j < n; j++) {
          if (i === j) continue
          let total = bias[r]
          for (let b = 0; b < D; b++) total += scratch[b] * x[j * D + b]
          output[(i * n + j) * R + r] = total
        }
      }
    return output
  }
}

function factorized({ n, u, v, role, bias }, reuse) {
  const source = new Int32Array(n * R * K),
    target = new Int32Array(n * K),
    output = new Int32Array(n * n * R)
  function project(x, i) {
    for (let k = 0; k < K; k++) {
      let a = 0,
        b = 0
      for (let d = 0; d < D; d++) {
        const val = x[i * D + d]
        a += val * u[d * K + k]
        b += val * v[d * K + k]
      }
      target[i * K + k] = b
      for (let r = 0; r < R; r++) source[(i * R + r) * K + k] = a * role[r * K + k]
    }
  }
  function pair(i, j) {
    for (let r = 0; r < R; r++) {
      let total = bias[r]
      for (let k = 0; k < K; k++) total += source[(i * R + r) * K + k] * target[j * K + k]
      output[(i * n + j) * R + r] = total
    }
  }
  return (x, changed = -1) => {
    if (reuse && changed >= 0) {
      project(x, changed)
      for (let i = 0; i < n; i++)
        if (i !== changed) {
          pair(i, changed)
          pair(changed, i)
        }
    } else {
      for (let i = 0; i < n; i++) project(x, i)
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) pair(i, j)
    }
    return output
  }
}
function prepare(n) {
  const f = fixture(n)
  const impl = [expanded(f), factorized(f, false), factorized(f, true)]
  for (const { x, i } of [{ x: f.initial, i: -1 }, ...f.frames]) {
    const wanted = impl[0](x)
    for (const fn of impl.slice(1)) assert.deepEqual(fn(x, i), wanted)
  }
  return { impl, f }
}
function run(n) {
  const { impl, f } = prepare(n)
  const clock = process.hrtime.bigint
  let checksum = 0
  function measure(arm) {
    const fn = impl[arm]
    fn(f.initial)
    const start = clock()
    for (const { x, i } of f.frames) {
      const y = fn(x, i)
      checksum += y[(i * n + ((i + 1) % n)) * R + (i % R)]
    }
    return Number(clock() - start)
  }
  for (let i = 0; i < 3; i++) for (const m of [0, 1, 2]) measure(m)
  const rows = order.map((s) =>
    Object.fromEntries([...s].map((m) => [methods[m], measure(Number(m))]))
  )
  assert.notEqual(checksum, 0)
  return { n, rows, checksum }
}
const [mode, path] = process.argv.slice(2)
assert(['--run', '--check'].includes(mode))
const source = digest(readFileSync(new URL('edges.mjs', import.meta.url)))
const log =
  mode === '--run'
    ? {
        source,
        seed,
        D,
        K,
        R,
        steps,
        order,
        started: new Date().toISOString(),
        node: process.version,
        cpu: cpus()[0].model,
        results: configs.map(run),
      }
    : JSON.parse(readFileSync(new URL('edges.json', import.meta.url)))
assert.deepEqual(
  [log.source, log.seed, log.D, log.K, log.R, log.steps, log.order],
  [source, seed, D, K, R, steps, order]
)
assert.deepEqual(
  log.results.map((x) => x.n),
  configs
)
for (const { n, rows, checksum } of log.results) {
  const { f, impl } = prepare(n)
  const onePass = f.frames.reduce(
    (s, { x, i }) => s + impl[0](x)[(i * n + ((i + 1) % n)) * R + (i % R)],
    0
  )
  assert.equal(checksum, onePass * 3 * (3 + order.length))
  assert.deepEqual(
    rows.map((row) =>
      Object.keys(row)
        .map((m) => methods.indexOf(m))
        .join('')
    ),
    order
  )
  const timing = {}
  for (const m of methods) {
    const samples = rows.map((row) => row[m] / steps / 1000).sort((a, b) => a - b)
    assert(samples.every((x) => Number.isFinite(x) && x > 0))
    timing[m] = [samples[0], (samples[2] + samples[3]) / 2, samples.at(-1)].map((x) =>
      Number(x.toFixed(2))
    )
  }
  console.log({
    n,
    coefficients: 2 * D * K + R * K + R,
    fullMACs: n * (2 * D * K + R * K) + n * (n - 1) * R * K,
    deltaMACs: 2 * D * K + R * K + 2 * (n - 1) * R * K,
    comparedScores: (steps + 1) * n * (n - 1) * R,
    usPerFrameMinMedianMax: timing,
  })
}
if (mode === '--run' && path)
  writeFileSync(path, JSON.stringify(log, null, 2) + '\n', { flag: 'wx' })
