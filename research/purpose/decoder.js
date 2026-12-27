// A single warmed model. Alternate which arm runs first per pair.
// Collect self-contained terminal sources, including invalid streams, for
// later behavior checks. Never pass the test id or the probe to the worker.
import { localModel } from '../../local-model.js'
import { createMachine, plan } from '../../public/index.js'
import { passes } from '../generation/probe.js'
import { sha, lines } from './audit.js'
import { readFileSync, appendFileSync, writeFileSync, createReadStream, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import { pathToFileURL } from 'node:url'
import { cpus } from 'node:os'
import assert from 'node:assert/strict'

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')
export const corpora = {
  classic: [
    ...lines(read('../generation/prompts.jsonl')),
    ...lines(read('../generation/holdout.jsonl')),
  ],
  extra: lines(read('extra.jsonl')),
  get situations() {
    // Only the wording is available at inference. Omit the setting, task
    // description, speaker assignment, seeds and raw writer response.
    return lines(read('corpus/situations.jsonl')).map(({ id, request }) => ({ id, request }))
  },
}
const documents = [
  '../../examples/model/worker.py',
  '../../examples/model/outline.txt',
  '../../examples/model/outline.gbnf',
  '../../examples/model/designer.txt',
  '../../examples/model/program.gbnf',
  '../../local-model.js',
  '../../outline-model.js',
  '../../public/outline.js',
  '../../program-model.js',
]
const fingerprint = (implicit, adaptive, focused) =>
  Object.fromEntries(
    [
      ...documents,
      ...(focused ? ['../../focus.js', '../../examples/model/focus.py'] : []),
      ...(adaptive
        ? [
            '../../decode-policy.js',
            '../../public/program-stream.js',
            '../../public/capabilities.js',
          ]
        : []),
      ...(implicit
        ? [
            '../../examples/model/implicit.txt',
            '../../examples/model/implicit.gbnf',
            '../../implicit-model.js',
            '../../equation-model.js',
          ]
        : []),
    ].map((file) => [basename(file), sha(read(file))])
  )
const modelHash = async (file) => {
  const h = createHash('sha256')
  for await (const block of createReadStream(file)) h.update(block)
  return h.digest('hex')
}
function enabled(source) {
  return createMachine(source).view.some(
    (v) =>
      ['text', 'num', 'slider', 'time', 'date', 'choice', 'check'].includes(v.kind) ||
      (v.kind === 'button' && v.enabled !== false) ||
      v.interactive
  )
}

const tenth = (ms) => Math.round(ms * 10) / 10

export const arms = (meta) =>
  meta.mode === 'focused' ? ['adaptive', 'focused'] : ['full', 'compact']

// A long CPU run may lose its host. Only continue an intact sequence of
// complete pairs. Never overwrite the original timings, drop a failure,
// append behind a truncated line, or change the alternating arm order.
export function resumeOffset(raw, meta, tests) {
  assert.ok(raw.endsWith('\n'), 'Partial line at end of run')
  const [prior, ...rows] = lines(raw)
  const steady = ({ warmMs, ready, ...rest }) => ({
    ...rest,
    worker: {
      cached: ready.cached,
      outlineCached: ready.outlineCached,
      formulaCached: ready.formulaCached,
      gpuLayers: ready.gpuLayers,
      greedyCheck: ready.greedyCheck,
    },
  })
  assert.equal(prior.ready.ready, true)
  assert.equal(meta.ready.ready, true)
  assert.deepEqual(steady(prior), steady(meta), 'Model, code or experiment changed')
  assert.deepEqual(
    rows.map(({ id, request }) => ({ id, request })),
    tests.slice(0, rows.length)
  )
  for (const row of rows) {
    for (const arm of arms(meta)) {
      const item = row[arm]
      assert.equal(item?.mode, arm)
      assert.ok(Number.isFinite(item.elapsed) && item.elapsed >= 0)
      assert.ok(Array.isArray(item.prefixes) && (item.error || item.source))
    }
  }
  return rows.length
}

async function collect(model, out, group) {
  const tests = corpora[group]
  if (!tests || !model || !out)
    throw new Error(
      'node research/purpose/decoder.js MODEL_PATH OUTPUT_FILE classic|extra|situations'
    )
  const threads = Number(process.env.GENLET_THREADS || 2)
  const focused = process.env.GENLET_OUTLINE === 'focused'
  const adaptive = focused || process.env.GENLET_OUTLINE === 'adaptive'
  const implicit = adaptive || process.env.GENLET_OUTLINE === 'implicit'
  const meta = {
    group,
    ...(implicit ? { mode: focused ? 'focused' : adaptive ? 'adaptive' : 'implicit' } : {}),
    model: basename(model),
    sha: await modelHash(model),
    prompts: sha(JSON.stringify(tests)),
    sources: fingerprint(implicit, adaptive, focused),
    threads,
    processor: cpus()[0]?.model,
    version: process.version,
    order: focused ? 'odd adaptive first' : 'odd full first',
    temperature: 0,
  }
  let current, start
  const clock = () => tenth(performance.now() - start)
  const worker = localModel({
    path: model,
    python: process.env.GENLET_PYTHON,
    threads,
    outlines: meta.mode ?? true,
    onEvent(packet) {
      if (!packet.token) return
      const row = packet.outline ? current.sketch : current.program
      if (packet.scope) {
        assert.ok(packet.outline && current.mode === 'focused')
        assert.ok(!row.scope || row.scope === packet.scope)
        row.scope = packet.scope
      }
      row.first ??= clock()
      row.last = clock()
      row.parts++
      row.answer += packet.token
    },
  })
  try {
    start = performance.now()
    meta.ready = await worker.warm()
    meta.warmMs = clock()
    let offset = 0,
      resumed = false
    if (process.env.GENLET_RESUME === '1' && existsSync(out)) {
      offset = resumeOffset(readFileSync(out, 'utf8'), meta, tests)
      resumed = true
    } else writeFileSync(out, JSON.stringify(meta) + '\n', { flag: 'wx' })
    console.log('ready', meta.ready)
    async function attempt(text, mode) {
      const row = (current = {
        mode,
        sketch: { parts: 0, answer: '' },
        program: { parts: 0, answer: '' },
        control: null,
        source: null,
        error: null,
      })
      const specs = []
      start = performance.now()
      try {
        for await (const { source } of worker.generate({
          text,
          full: mode === 'full',
          adaptiveControl: mode === 'adaptive',
        }))
          specs.push({ time: clock(), source })
        row.elapsed = clock()
        row.source = specs.at(-1)?.source ?? null
      } catch (err) {
        row.elapsed = clock()
        row.error = String(err.message).slice(0, 150)
      }
      row.control = specs.find((s) => enabled(s.source))?.time ?? null
      row.prefixes = specs.map((s) => [s.time, sha(s.source)])
      return row
    }
    for (const [i, { id, request }] of tests.entries()) {
      if (i < offset) continue
      const [baseline, treatment] = arms(meta)
      const [first, other] = i % 2 === 0 ? [baseline, treatment] : [treatment, baseline]
      const row = { id, request }
      if (resumed && i === offset) row.restart = { offset, warmMs: meta.warmMs, ready: meta.ready }
      row[first] = await attempt(request, first)
      row[other] = await attempt(request, other)
      const spec = plan(request)?.[0]
      row.local = spec || null
      appendFileSync(out, JSON.stringify(row) + '\n')
      const status = (mode) => {
        const p = row[mode]
        return (
          (p.elapsed / 1000).toFixed(1) +
          's ' +
          (p.error
            ? 'error'
            : group !== 'classic'
              ? 'stored'
              : passes(id, p.source)
                ? 'pass'
                : 'miss')
        )
      }
      console.log(
        id,
        status(baseline),
        '→',
        status(treatment),
        row[treatment].program.parts ? 'full designer' : (row[treatment].sketch.scope ?? 'outline')
      )
    }
  } finally {
    worker.close()
  }
}

export function loadRun(file) {
  const [meta, ...rows] = lines(readFileSync(file, 'utf8'))
  const source = corpora[meta.group]
  assert.equal(meta.prompts, sha(JSON.stringify(source)))
  assert.deepEqual(
    rows.map(({ id, request }) => ({ id, request })),
    source
  )
  for (const [i, row] of rows.entries()) {
    if (row.restart) {
      assert.equal(row.restart.offset, i)
      assert.equal(row.restart.ready.ready, true)
      assert.ok(Number.isFinite(row.restart.warmMs) && row.restart.warmMs >= 0)
    }
    for (const mode of arms(meta)) {
      const job = row[mode]
      assert.ok(Number.isFinite(job.elapsed) && job.elapsed >= 0)
      assert.equal(job.mode, mode)
      let previous = 0
      for (const [time] of job.prefixes) {
        assert.ok(time >= previous && time <= job.elapsed)
        previous = time
      }
      if (job.control != null) assert.ok(job.prefixes.some(([at]) => at === job.control))
      if (mode === 'full') assert.equal(job.sketch.parts, 0)
      if (job.source) {
        assert.equal(job.error, null)
        createMachine(job.source)
        assert.equal(sha(job.source), job.prefixes.at(-1)[1])
      } else assert.ok(job.error)
    }
  }
  return { meta, rows }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await collect(...process.argv.slice(2))
