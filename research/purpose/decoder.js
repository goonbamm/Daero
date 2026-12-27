// A single warmed model. Alternate which arm runs first per pair.
// Collect self-contained terminal sources, including invalid streams, for
// later behavior checks. Never pass the test id or the probe to the worker.
import { localModel } from '../../local-model.js'
import { createMachine, plan } from '../../public/index.js'
import { passes } from '../generation/probe.js'
import { sha, lines } from './audit.js'
import { readFileSync, appendFileSync, writeFileSync, createReadStream } from 'node:fs'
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
const fingerprint = (implicit) =>
  Object.fromEntries(
    [
      ...documents,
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
async function collect(model, out, group) {
  const tests = corpora[group]
  if (!tests || !model || !out)
    throw new Error('node research/purpose/decoder.js MODEL_PATH OUTPUT_FILE classic|extra')
  const threads = Number(process.env.GENLET_THREADS || 2)
  const implicit = process.env.GENLET_OUTLINE === 'implicit'
  const meta = {
    group,
    ...(implicit ? { mode: 'implicit' } : {}),
    model: basename(model),
    sha: await modelHash(model),
    prompts: sha(JSON.stringify(tests)),
    sources: fingerprint(implicit),
    threads,
    processor: cpus()[0]?.model,
    version: process.version,
    order: 'odd full first',
    temperature: 0,
  }
  let current, start
  const clock = () => tenth(performance.now() - start)
  const worker = localModel({
    path: model,
    python: process.env.GENLET_PYTHON,
    threads,
    outlines: implicit ? 'implicit' : true,
    onEvent(packet) {
      if (!packet.token) return
      const row = packet.outline ? current.sketch : current.program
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
    writeFileSync(out, JSON.stringify(meta) + '\n', { flag: 'wx' })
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
        for await (const { source } of worker.generate({ text, full: mode === 'full' }))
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
      const first = i % 2 === 0 ? 'full' : 'compact'
      const other = first === 'compact' ? 'full' : 'compact'
      const row = { id, request }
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
            : group === 'extra'
              ? 'stored'
              : passes(id, p.source)
                ? 'pass'
                : 'miss')
        )
      }
      console.log(
        id,
        status('full'),
        '→',
        status('compact'),
        row.compact.program.parts ? 'full designer' : 'outline'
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
  for (const row of rows) {
    for (const mode of ['full', 'compact']) {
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
