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
    // An interrupted response can have a syntactically valid last line.
    // Do not close the stream by hand and credit it with a terminal result.
    try {
      for await (const spec of programStream([job.program.answer], { assist: true }))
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

export async function results(file) {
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
          meta.mode === 'implicit' ? implicitProgram : outlineProgram
        )
      row.failed[mode] = reason(meta.group, row.id, row[mode]?.source)
    }
  }
  return { meta, rows }
}

const condition = (m) => (m === 'full' ? 'Full' : 'Outline first')
const header =
  '| Request | Browser planner | Full | Outline first | Terminal route | Full s | Outline first s |'
const mark = (row, mode) => (row.failed[mode] ? (row[mode]?.source ? 'miss' : 'none') : 'pass')
function summary({ rows, meta }) {
  const n = rows.length
  const pass = (mode) => rows.filter((r) => !r.failed[mode]).length
  const both = rows.filter((r) => !r.failed.full && !r.failed.compact)
  const fallbacks = rows.filter((r) => r.compact.program.parts)
  const alone = rows.filter((r) => r.compact.source && !r.compact.program.parts)
  const table = []
  for (const mode of ['full', 'compact']) {
    const terminal = rows.filter((r) => r[mode].source)
    const first = rows.filter((r) => r[mode].control != null)
    const correct = rows.filter((r) => !r.failed[mode])
    table.push(
      '| ' +
        [
          condition(mode),
          terminal.length + '/' + n,
          pass(mode) + '/' + n,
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
    '| Route | Terminal | Pass | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...table,
    '',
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
      ' requests produced a terminal outline without a second generation, of which ' +
      alone.filter((r) => !r.failed.compact).length +
      ' passed. ' +
      fallbacks.length +
      ' emitted full program text after the compact attempt.',
    '',
    'Warmup took ' +
      seconds(meta.warmMs) +
      ' s. The worker reported ' +
      meta.ready.restored +
      ' restored prefixes. [Raw attempts](../results/purpose/' +
      meta.file +
      ').',
    '',
    header,
    '| --- | --- | --- | --- | --- | ---: | ---: |',
    ...rows.map(
      (r) =>
        '| ' +
        [
          r.id,
          ...['local', 'full', 'compact'].map((k) => mark(r, k)),
          r.compact.program.parts ? 'fallback' : r.compact.source ? 'outline' : 'none',
          seconds(r.full.elapsed),
          seconds(r.compact.elapsed),
        ].join(' | ') +
        ' |'
    ),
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
      for (const k of ['sources', 'sha', 'model', 'threads', 'processor', 'version', 'order'])
        assert.deepEqual(run.meta[k], files[0].meta[k])
    run.meta.file = name.split('/').at(-1)
    files.push(run)
  }
  const meta = files[0].meta
  return [
    '# Can the model save time with a shorter language?',
    '',
    'Two resident CPU runs of `' +
      meta.model +
      '` on ' +
      meta.processor +
      ', ' +
      meta.threads +
      ' inference threads, temperature 0. Model SHA-256 `' +
      meta.sha +
      '`. [Plan and predeclared checks](DECODER.md). [Reproduction instructions](DECODER.md#reproduction).',
    '',
    'All times are medians. Elapsed includes rejections, incomplete streams and all retries. An early error can lower the median. First control includes only attempts that published a usable control, even if a later line failed. A pass requires the terminal program to work with changed inputs. The paired column includes only the same requests solved by both routes. The chunk count includes both attempts and is not a token count. A dash denotes an empty set.',
    '',
    'A comparison within the same run is more informative than dividing the historical 41.3 s by one of these times. The hardware, prompts and software changed. Measurements start at request submission to a warm worker and exclude recognition, rendering, the behavioral checks and initial warmup.',
    '',
    ...files.map(summary),
  ].join('\n')
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const check = process.argv.includes('--check')
  const content = await report(
    process.argv.slice(2).find((s) => s !== '--check') ?? 'research/results/purpose/test4'
  )
  if (check)
    assert.equal(content, readFileSync(new URL('DECODER-RESULTS.md', import.meta.url), 'utf8'))
  else process.stdout.write(content)
}
