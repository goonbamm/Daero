// Reproduce a paired grammar comparison without the models. All timings
// come from original worker traces. The interactive checks run again.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, basename } from 'node:path'
import { focusOf } from '../../focus.js'
import { tryInline } from '../../decode-policy.js'
import { normalizeWon } from '../../public/ground.js'
import { results, median } from './decoder-report.js'
import { verifySources } from './worker-sources.js'

const custom = process.argv.find((arg) => arg.startsWith('--prefix='))?.slice(9)
const home = fileURLToPath(new URL('.', import.meta.url))
const data = join(home, '../results/purpose')
const read = (file) => readFileSync(file, 'utf8')
const times = (n) => (n / 1000).toFixed(2)
const models = [
  [
    'focus08',
    'Qwen3.5 0.8B',
    'Qwen3.5-0.8B-Q4_K_M.gguf',
    'bd258782e35f7f458f8aced1adc053e6e92e89bc735ba3be89d38a06121dc517',
  ],
  [
    'focus2',
    'Qwen3.5 2B',
    'Qwen3.5-2B-Q4_K_M.gguf',
    'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223',
  ],
  [
    'focus4',
    'Qwen3 4B',
    'Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597',
  ],
]
const table = (head, rows) =>
  [head, head.map(() => '---'), ...rows].map((r) => '| ' + r.join(' | ') + ' |').join('\n')
const arms = ['adaptive', 'focused']
const count = (rows, key) => rows.filter((r) => !r.failed[key]).length
const early = (rows, key) => rows.filter((r) => !r.failed[key] && r[key].elapsed <= 2000).length
const latency = (rows, key) => times(median(rows.map((r) => r[key].elapsed)))
const success = (r, k) => (r.failed[k] ? (r[k].source ? 'miss' : 'error') : 'pass')
const auditing = process.argv.includes('--check')
const stored = !custom
const revision = stored ? read(join(home, 'focus.rev')).trim() : null
const doc = [
  '# Restricting the inline grammar',
  '[Plan](FOCUS.md) · [Interaction checks](DECODER.md) · [Other paired experiments](WORKER.md)',
  'Both arms run the same warm local model on three CPU threads with the same user messages, system instructions, adaptive routing and retry policy. Only the focused arm can narrow the inline grammar. Each request is paired. The developer saw all requests before writing the classifier.',
  'A pass requires the final program to respond correctly to changed inputs. The two-second count uses the terminal worker response, including retries. Medians in seconds include errors and misses. Warmup, speech recognition, rendering and the checks themselves are separate.',
]
if (stored) {
  assert.match(revision, /^[0-9a-f]{40}$/)
  doc.push(
    '[Generator revision ' +
      revision.slice(0, 7) +
      '](https://github.com/goonbamm/realtime-genapp/tree/' +
      revision +
      ')'
  )
}
const details = []
let headers
for (const group of ['extra', 'classic']) {
  const rows = []
  const title = group === 'extra' ? 'Additional goals' : 'Original requests'
  for (const [base, label, expected, sha] of stored ? models : [[custom, 'New run']]) {
    const path = (stored ? join(data, base) : base) + '-' + group + '.jsonl'
    const { meta, rows: trials } = await results(path)
    assert.equal(meta.group, group)
    assert.equal(meta.mode, 'focused')
    assert.equal(meta.threads, 3)
    assert.equal(meta.ready.greedyCheck, true)
    assert.equal(meta.ready.gpuLayers, 0)
    assert.equal(meta.order, 'odd adaptive first')
    assert.equal(trials.length, group === 'extra' ? 8 : 20)
    if (stored) {
      assert.equal(meta.model, expected)
      assert.equal(meta.sha, sha)
      if (process.argv.includes('--sources')) verifySources(meta, revision)
    }
    headers ??= meta.sources
    assert.deepEqual(meta.sources, headers)
    let constrained = 0
    const detail = trials.map((r) => {
      const text = normalizeWon(r.request)
      const possible = focusOf(text)
      const allowed = tryInline(text)
      assert.equal(r.adaptive.sketch.scope, undefined)
      for (const k of arms) {
        const job = r[k]
        assert.equal(job.program.scope, undefined)
        if (!allowed) assert.equal(job.sketch.parts, 0)
        if (job.mode === 'focused' && job.sketch.parts) {
          assert.equal(job.sketch.scope ?? null, possible)
          if (possible) constrained++
        }
      }
      return [
        r.id,
        r.focused.sketch.scope ??
          (r.focused.sketch.parts ? 'open' : allowed ? 'no sketch' : 'direct'),
        ...arms.map((k) => success(r, k)),
        ...arms.map((k) => times(r[k].elapsed)),
        ...arms.map((k) => (r[k].sketch.parts && r[k].program.parts ? 'yes' : '—')),
      ]
    })
    rows.push([
      label,
      constrained,
      ...arms.flatMap((k) => [
        count(trials, k) + '/' + trials.length,
        early(trials, k),
        latency(trials, k),
      ]),
    ])
    const ref = stored ? '[Raw pairs](../results/purpose/' + basename(path) + ')' : basename(path)
    const restarts = trials
      .filter((r) => r.restart)
      .map((r) => r.id + ' +' + times(r.restart.warmMs) + ' s')
    details.push(
      '### ' + title + ' · ' + label,
      meta.model +
        ' on ' +
        meta.processor +
        ', warmup ' +
        times(meta.warmMs) +
        ' s. ' +
        ref +
        '.' +
        (restarts.length ? ' Restarts before ' + restarts.join(', ') + '.' : ''),
      table(
        [
          'ID',
          'Focus',
          'Adaptive',
          'Focused',
          'Adaptive s',
          'Focused s',
          'Adaptive retry',
          'Focused retry',
        ],
        detail
      )
    )
  }
  doc.push(
    '## ' + title,
    table(
      [
        'Model',
        'Constrained',
        'Adaptive pass',
        'By 2 s',
        'Median s',
        'Focused pass',
        'By 2 s',
        'Median s',
      ],
      rows
    )
  )
}
doc.push(
  '## Each paired attempt',
  'Constrained counts requests that returned at least one short token with a grammar identifier. Open keeps all short forms available. Direct goes straight to the full language. No sketch means the short path returned no text. Retry marks full-program text emitted after a short attempt. An error can follow an initially usable prefix. It receives no credit.',
  ...details
)
const output = doc.join('\n\n') + '\n'
if (auditing) {
  assert.equal(output, read(join(home, 'FOCUS-RESULTS.md')))
  console.log('Replayed all paired grammar decisions, output digests and behavioral checks')
} else process.stdout.write(output)
