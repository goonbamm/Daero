// Replay the fixed requests from saved raw emissions. No model, repository
// history, network access or timing assumptions are needed for this report.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { loadRun } from './decoder.js'
import { sha } from './audit.js'
import { passes } from '../generation/probe.js'
import { extraCheck } from './extra-check.js'
import { normalizeWon } from '../../public/ground.js'
import { createMachine } from '../../public/program.js'
import { outlineProgram } from '../../outline-model.js'
import { implicitProgram } from '../../implicit-model.js'
import { tryInline } from '../../decode-policy.js'
import { programStream } from '../../program-model.js'

export const median = (values) => {
  const nums = values.filter((n) => n != null).sort((a, b) => a - b)
  const at = Math.floor(nums.length / 2)
  return !nums.length ? null : nums.length % 2 ? nums[at] : (nums[at - 1] + nums[at]) / 2
}
const seconds = (n) => (n == null ? '—' : (n / 1000).toFixed(2))
const time = (rows, key, prop = 'elapsed') => seconds(median(rows.map((r) => r[key][prop])))
export const reason = (group, id, source) =>
  group === 'extra' ? extraCheck(id, source) : passes(id, source) ? null : 'probe failed'

function usable(source) {
  return createMachine(source).view.some(
    (v) =>
      v.interactive ||
      ['text', 'num', 'check', 'date', 'time', 'slider', 'choice'].includes(v.kind) ||
      (v.kind === 'button' && v.enabled !== false)
  )
}

async function verifyEmissions(row, mode, decode) {
  const job = row[mode]
  let prev = 0
  for (const event of [job.sketch, job.program]) {
    assert.equal(typeof event.answer, 'string')
    assert.ok(Number.isInteger(event.parts) && event.parts >= 0)
    if (!event.parts) {
      assert.equal(event.answer, '')
      continue
    }
    assert.ok(event.first >= prev && event.first <= event.last && event.last <= job.elapsed)
    prev = event.last
  }
  const out = []
  if (!job.program.parts && job.source != null) {
    const spec = decode(normalizeWon(row.request), job.sketch.answer)
    assert.ok(spec, 'rejected saved outline ' + row.id)
    out.push(spec.source)
  } else if (job.program.parts) {
    // Preserve the line boundaries. If a broken final line exceeds the
    // buffer limit, replaying the entire answer as one chunk would reject
    // it before emitting any of the earlier, already published lines.
    // An interrupted response can have a syntactically valid last line.
    // Never infer a successful terminal result from that line.
    try {
      const chunks = job.program.answer.split(/(?<=\n)/)
      for await (const spec of programStream(chunks, { assist: true }))
        out.push(spec.source)
    } catch (err) {
      if (!job.error) throw err
    }
  }
  const n = job.prefixes.length
  assert.deepEqual(
    out.slice(0, n).map(sha),
    job.prefixes.map(([, h]) => h),
    row.id + ' ' + mode + ' prefixes'
  )
  if (job.source != null) {
    assert.equal(n, out.length)
    assert.equal(job.source, out.at(-1))
  }
  const index = out.slice(0, n).findIndex(usable)
  assert.equal(job.control, index < 0 ? null : job.prefixes[index][0])
}

export async function results(file, judge = reason) {
  const { meta, rows } = loadRun(file)
  assert.ok(meta.ready.ready)
  assert.equal(meta.temperature, 0)
  for (const row of rows) {
    row.failed = {}
    for (const mode of ['full', 'compact', 'local']) {
      if (mode !== 'local')
        await verifyEmissions(
          row,
          mode,
          meta.mode === 'implicit' || meta.mode === 'adaptive' ? implicitProgram : outlineProgram
        )
      row.failed[mode] = judge(meta.group, row.id, row[mode]?.source)
    }
  }
  return { meta, rows }
}

const nameOfRoute = ({ mode }) =>
  mode === 'adaptive' ? 'Adaptive' : mode === 'implicit' ? 'Inline fields' : 'Outline first'
const header = (label) =>
  '| Request | Browser planner | Full | ' + label + ' | Terminal route | Full s | ' + label + ' s |'
const mark = (row, mode) => (row.failed[mode] ? (row[mode]?.source ? 'miss' : 'none') : 'pass')
// This is an offline choice between recorded arms. A fresh adaptive
// request would have its own CPU schedule and prefix-switch costs.
export function routeChoice(request) {
  return tryInline(normalizeWon(request)) ? 'compact' : 'full'
}
function replayPolicy(rows) {
  const routed = rows.map((row) => {
    const mode = routeChoice(row.request)
    return { mode, job: row[mode], ok: !row.failed[mode], id: row.id }
  })
  const compact = routed.filter((r) => r.mode === 'compact')
  const full = routed.length - compact.length
  const correct = routed.filter((r) => r.ok)
  return [
    '### Adaptive selection on saved pairs',
    '',
    'Development replay only. [The selector](../../decode-policy.js) sees the normalized user request. It selects ' +
      full +
      ' full and ' +
      compact.length +
      ' compact responses. ' +
      compact.filter((r) => r.job.program.parts).length +
      ' selected compact requests emitted a second generation.',
    '',
    '| Pass | Pass by 2 s | Median from selected arms, s | Pass-only median, s |',
    '| ---: | ---: | ---: | ---: |',
    '| ' +
      correct.length +
      '/' +
      rows.length +
      ' | ' +
      correct.filter((r) => r.job.elapsed <= 2000).length +
      '/' +
      rows.length +
      ' | ' +
      time(routed, 'job') +
      ' | ' +
      time(correct, 'job') +
      ' |',
    '',
    'Compact route: ' + (compact.map((r) => r.id).join(', ') || 'none') + '.',
    '',
    'This is a retrospective calculation over the existing measurements. The selector was designed after seeing results. Real scheduling, token sampling and cache switching can change both timings and results.',
    '',
  ]
}
function stages(rows, label) {
  const timing = (values) => seconds(median(values))
  return [
    '#### Where the time went',
    '',
    '| Route | Emitted text | First chunk s | First to last chunk s | Elapsed p95 s |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...['full', 'compact'].map((key) => {
      const jobs = rows.map((r) => r[key])
      const spans = jobs
        .map((j) => [j.sketch, j.program].filter((p) => p.parts))
        .filter((parts) => parts.length)
      const elapsed = jobs.map((j) => j.elapsed).sort((a, b) => a - b)
      return (
        '| ' +
        (key === 'full' ? 'Full' : label) +
        ' | ' +
        spans.length +
        '/' +
        jobs.length +
        ' | ' +
        timing(spans.map((v) => v[0].first)) +
        ' | ' +
        timing(spans.map((v) => v.at(-1).last - v[0].first)) +
        ' | ' +
        seconds(elapsed[Math.ceil(0.95 * elapsed.length) - 1]) +
        ' |'
      )
    }),
    '',
    'The first two times condition on emitting text. The span includes any gap between attempts. The nearest-rank p95 includes all responses and is sensitive to individual requests at these sample sizes.',
    '',
  ]
}
function summary({ rows, meta }) {
  const n = rows.length
  const label = nameOfRoute(meta)
  const restarts = rows.flatMap(({ restart }) => (restart ? [restart] : []))
  const pass = (mode) => rows.filter((r) => !r.failed[mode]).length
  const both = rows.filter((r) => !r.failed.full && !r.failed.compact)
  const direct = (r) => meta.mode === 'adaptive' && routeChoice(r.request) === 'full'
  const bypassed = rows.filter(direct)
  for (const r of bypassed) assert.equal(r.compact.sketch.parts, 0)
  const fallbacks = rows.filter((r) => !direct(r) && r.compact.program.parts)
  const alone = rows.filter((r) => r.compact.source && !r.compact.program.parts)
  const table = []
  for (const mode of ['full', 'compact']) {
    const terminal = rows.filter((r) => r[mode].source)
    const first = rows.filter((r) => r[mode].control != null)
    const correct = rows.filter((r) => !r.failed[mode])
    table.push(
      '| ' +
        [
          mode === 'full' ? 'Full' : label,
          terminal.length + '/' + n,
          pass(mode) + '/' + n,
          correct.filter((r) => r[mode].elapsed <= 2000).length + '/' + n,
          time(rows, mode),
          time(first, mode, 'control') + ' (' + first.length + ')',
          time(correct, mode),
          time(both, mode),
          median(rows.map((r) => r[mode].sketch.parts + r[mode].program.parts)),
        ].join(' | ') +
        ' |'
    )
  }
  return [
    '## ' +
      (meta.group === 'classic' ? 'Twenty existing program requests' : 'Eight additional goals'),
    '',
    '| Route | Terminal | Pass | Pass by 2 s | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...table,
    '',
    ...stages(rows, label),
    'The browser planner passed ' +
      pass('local') +
      '/' +
      n +
      ' without the worker. The two model routes both passed ' +
      both.length +
      '/' +
      n +
      '. ' +
      alone.length +
      (alone.length === 1 ? ' request' : ' requests') +
      ' produced a terminal outline without a second generation. Of those, ' +
      alone.filter((r) => !r.failed.compact).length +
      ' passed. ' +
      fallbacks.length +
      ' emitted full program text after the compact attempt.' +
      (meta.mode === 'adaptive'
        ? ' The selector sent ' +
          bypassed.length +
          (bypassed.length === 1 ? ' request' : ' requests') +
          ' directly to full generation.'
        : ''),
    ...(fallbacks.length
      ? [
          '',
          (fallbacks.length === 1
            ? 'On the single fallback request the elapsed times were '
            : 'On the ' + fallbacks.length + ' fallback requests the elapsed medians were ') +
            time(fallbacks, 'full') +
            ' s for full generation and ' +
            time(fallbacks, 'compact') +
            ' s including the first attempt.',
        ]
      : []),
    '',
    'Warmup took ' +
      seconds(meta.warmMs) +
      ' s. The worker reported ' +
      meta.ready.restored +
      ' restored prefixes. [Raw attempts](../results/purpose/' +
      meta.file +
      ').',
    ...restarts.map(
      (r) =>
        'A worker restart after pair ' +
        r.offset +
        ' took ' +
        seconds(r.warmMs) +
        ' s and restored ' +
        r.ready.restored +
        ' prefixes. Only complete pairs were retained.'
    ),
    '',
    header(label),
    '| --- | --- | --- | --- | --- | ---: | ---: |',
    ...rows.map(
      (r) =>
        '| ' +
        [
          r.id,
          ...['local', 'full', 'compact'].map((k) => mark(r, k)),
          direct(r)
            ? 'direct'
            : r.compact.program.parts
              ? 'fallback'
              : r.compact.source
                ? 'outline'
                : 'none',
          seconds(r.full.elapsed),
          seconds(r.compact.elapsed),
        ].join(' | ') +
        ' |'
    ),
    ...(meta.mode === 'implicit' ? ['', ...replayPolicy(rows)] : []),
    ...(meta.group !== 'extra'
      ? []
      : [
          '',
          'The [additional checks](extra-check.js) require controls with usable labels. These are the failed checks on terminal programs. Rows without a terminal program are counted in the table.',
          '',
          ...rows.flatMap((r) =>
            ['local', 'full', 'compact'].flatMap((k) =>
              r[k]?.source && r.failed[k]
                ? ['- ' + r.id + ' · ' + k + ' · `' + r.failed[k].replaceAll('`', '') + '`']
                : []
            )
          ),
        ]),
    '',
  ].join('\n')
}

export async function report(prefix) {
  const files = []
  for (const group of ['classic', 'extra']) {
    const name = prefix + '-' + group + '.jsonl'
    const run = await results(name)
    assert.equal(run.meta.group, group)
    if (files.length)
      for (const k of [
        'mode',
        'sources',
        'sha',
        'model',
        'threads',
        'processor',
        'version',
        'order',
        'temperature',
      ])
        assert.deepEqual(run.meta[k], files[0].meta[k])
    run.meta.file = name.split('/').at(-1)
    files.push(run)
  }
  const meta = files[0].meta
  return [
    '# ' + nameOfRoute(meta) + ' compared with full generation',
    '',
    'Two resident CPU runs of `' +
      meta.model +
      '` on ' +
      meta.processor +
      ', ' +
      meta.threads +
      ' inference threads, temperature 0. Model SHA-256 `' +
      meta.sha +
      '`. [Plan and predeclared checks](DECODER.md). [Reproduction instructions](DECODER.md#reproduction).' +
      (meta.mode ? ' [Follow-up design](IMPLICIT.md). This is a development retest.' : '') +
      (meta.mode === 'adaptive'
        ? ' The adaptive arm was run on the worker with the selector enabled.'
        : ''),
    '',
    'Times are medians unless marked p95. Pass by 2 s requires a correct terminal response within 2 seconds of worker submission. This is separate from the speech test. Elapsed includes rejections, incomplete streams and all retries. An early error can lower the median. First control includes only attempts that published a usable control, even if a later line failed. A pass requires the terminal program to work with changed inputs. The paired column includes only the same requests solved by both routes. The chunk count includes both attempts and is not a token count. A dash denotes an empty set.',
    '',
    'A comparison within the same run is more informative than dividing the historical 41.3 s by one of these times. The hardware, prompts and software changed. Measurements start at request submission to a warm worker and exclude recognition, rendering, the behavioral checks and initial warmup.',
    '',
    ...files.map(summary),
  ].join('\n')
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const check = process.argv.includes('--check')
  const prefix =
    process.argv.slice(2).find((s) => s !== '--check') ?? 'research/results/purpose/test4'
  const content = await report(prefix)
  if (check) {
    const docs = new Map([
      ['test4', 'DECODER-RESULTS.md'],
      ['bind4', 'BIND4.md'],
      ['bind08', 'BIND08.md'],
      ['adaptive4', 'ADAPTIVE4.md'],
      ['adaptive08', 'ADAPTIVE08.md'],
      ['adaptive2', 'ADAPTIVE2.md'],
    ])
    const document = docs.get(prefix.split('/').at(-1))
    assert.ok(document, 'Unknown decoder experiment')
    assert.equal(content, readFileSync(new URL(document, import.meta.url), 'utf8'))
    console.log(document + ' · all terminal results and streamed prefixes replayed')
  } else process.stdout.write(content)
}
