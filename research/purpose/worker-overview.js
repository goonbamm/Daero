// A paired comparison per model and request set. Keep independent runs
// separate: CPU scheduling and prefix setup can differ even on one host.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { median, results, report } from './decoder-report.js'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { sha } from './audit.js'

const revisions = {
  outline: 'b6493b25a79587414a521dba2fbc7bfe7b5f313b',
  implicit: 'b2078b6793ea63fed6f433a507509c676768593e',
  adaptive: '47f5e9dcbd4c6861560038cd5fd82cce30fb74a9',
}
const cached = new Map()
function verifySources(meta) {
  const ref = revisions[meta.mode ?? 'outline']
  const paths = [
    'examples/model/worker.py',
    'examples/model/outline.txt',
    'examples/model/outline.gbnf',
    'examples/model/designer.txt',
    'examples/model/program.gbnf',
    'local-model.js',
    'outline-model.js',
    'public/outline.js',
    'program-model.js',
  ]
  if (meta.mode === 'adaptive')
    paths.push('decode-policy.js', 'public/program-stream.js', 'public/capabilities.js')
  if (meta.mode === 'adaptive' || meta.mode === 'implicit')
    paths.push(
      'examples/model/implicit.txt',
      'examples/model/implicit.gbnf',
      'implicit-model.js',
      'equation-model.js'
    )
  const expected = {}
  for (const path of paths) {
    const key = ref + ':' + path
    if (!cached.has(key))
      cached.set(
        key,
        sha(
          execFileSync('git', ['show', key], {
            cwd: fileURLToPath(new URL('../..', import.meta.url)),
          })
        )
      )
    expected[path.split('/').at(-1)] = cached.get(key)
  }
  assert.deepEqual(meta.sources, expected, 'Different model inputs at ' + ref)
}

const docs = new Map([
  ['test4', ['DECODER-RESULTS.md', 'Declared fields']],
  ['bind4', ['BIND4.md', 'Inline fields']],
  ['bind08', ['BIND08.md', 'Inline fields']],
  ['adaptive4', ['ADAPTIVE4.md', 'Adaptive']],
  ['adaptive08', ['ADAPTIVE08.md', 'Adaptive']],
])
function measurements(rows, key) {
  const pass = rows.filter((r) => !r.failed[key])
  const fast = pass.filter((r) => r[key].elapsed <= 2000)
  const medianMs = median(rows.map((r) => r[key].elapsed))
  return [
    pass.length + '/' + rows.length,
    fast.length + '/' + rows.length,
    (medianMs / 1000).toFixed(2),
  ]
}
async function table(group) {
  const entries = []
  for (const [prefix, [doc, label]] of docs) {
    const name = prefix + '-' + group + '.jsonl'
    const { rows, meta } = await results(new URL('../results/purpose/' + name, import.meta.url))
    assert.equal(meta.group, group)
    assert.equal(meta.threads, 3)
    assert.equal(meta.order, 'odd full first')
    assert.equal(meta.ready.greedyCheck, true)
    assert.equal(meta.ready.gpuLayers, 0)
    assert.equal(
      meta.model,
      prefix.endsWith('08') ? 'Qwen3.5-0.8B-Q4_K_M.gguf' : 'Qwen3-4B-Instruct-2507-Q4_K_M.gguf'
    )
    if (process.argv.includes('--sources')) verifySources(meta)
    assert.equal(
      meta.mode ?? 'outline',
      prefix.startsWith('adaptive')
        ? 'adaptive'
        : prefix.startsWith('bind')
          ? 'implicit'
          : 'outline'
    )
    entries.push(
      '| ' +
        [
          prefix.endsWith('08') ? 'Qwen3.5 0.8B' : 'Qwen3 4B',
          '[' + label + '](' + doc + ')',
          ...measurements(rows, 'full'),
          ...measurements(rows, 'compact'),
        ].join(' | ') +
        ' |'
    )
  }
  return [
    '| CPU model | Alternative | Full pass | Full by 2 s | Full s | Alternative pass | Alternative by 2 s | Alternative s |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...entries,
  ].join('\n')
}
const doc = [
  '# Spending fewer tokens on a working app',
  '',
  'A local model receives an intention or instruction. Each pair runs the same resident model with the full designer and an alternative, alternating the order per request. The browser planner is disabled. These are development experiments. Compare the arms within one row.',
  '',
  'A pass means the terminal program worked after input changes. The 2 s count requires a passing program returned by the worker by that deadline. The last time for each arm is the median to a terminal answer or error, on all requests including retries and misses. Initial warmup, ASR, screen rendering and the test itself are outside this clock. A fast error can lower these medians.',
  '',
  '## Twenty existing requests',
  '',
  await table('classic'),
  '',
  'Some requests specify actions and constraints, including controls outside the short syntax. The historical 41.3-second result used different instructions, software and load. It cannot serve as the other arm of these paired runs.',
  '',
  '## Eight additional goals',
  '',
  await table('extra'),
  '',
  'The eight requests include questions about unfamiliar objects, measurement, geometry and collections. Their failure modes informed the later instruction and representation. They cannot estimate performance on unseen tasks.',
  '',
  '## What changed',
  '',
  '- With declared fields, the model lists inputs and then refers to their names again. A rejected proposal can trigger one full generation.',
  '- With inline fields, the model names an input inside an operation or formula. It can still request the full language.',
  '- The adaptive selector uses the same inline syntax for likely formulas and observations. It can skip directly to the full language. These rows actually run both routes. Separate post-hoc estimates inside the inline reports use the two previously recorded arms.',
  '',
  'Run `npm run report:worker` to replay the streams and check each report without a model. In a full Git checkout, `npm run report:worker -- --sources` also compares the recorded worker, instructions, grammar and adapter digests against the following revisions.',
  '',
  ...Object.entries(revisions).map(
    ([name, ref]) =>
      '- ' +
      name +
      ' · [' +
      ref.slice(0, 7) +
      '](https://github.com/goonbamm/realtime-genapp/tree/' +
      ref +
      ')'
  ),
  '',
  'For every request, follow the alternative link to the raw streams, startup and restart costs, fallback frequency, first usable controls and paired successes. [Reproduction](DECODER.md#reproduction) · [Design and limitations](IMPLICIT.md) · [Open-source formats with one shared workload](../comparison/FIVE.md)',
  '',
].join('\n')
if (process.argv.includes('--check')) {
  for (const [prefix, [document]] of docs) {
    const base = fileURLToPath(new URL('../results/purpose/' + prefix, import.meta.url))
    assert.equal(
      await report(base),
      readFileSync(new URL(document, import.meta.url), 'utf8'),
      document
    )
  }
  assert.equal(readFileSync(new URL('WORKER.md', import.meta.url), 'utf8'), doc)
  console.log('All paired model measurements replayed')
} else process.stdout.write(doc)
