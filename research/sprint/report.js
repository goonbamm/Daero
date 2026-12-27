// node research/sprint/report.js [--sha256=<holdout digest>] [extra-dev-run.json ...]
// Extra filenames are relative to research/results/sprint, in order after pilot.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { auditEveryday } from './audit.js'

const original = '991ddb78862658adc5da5d58a377e471b15854c8c0ede434b49f0e209f4f69d6'
const reserve = 'e3f5f7a2874e450ba0a9d79f6cb823129d0bca83767721321b48f52867e6faa8'
const third = '13116ef6adf171d026e50c199e4769accc452686430d6c12aa51d47bfa43612b'
const fourth = '7899fdfec2c88aeafeef3b8487d9208000b822e08de1ada3beaba94ae198579a'
const fifth = 'cd315b5f88e176e943f75dbdb6bb830dae7495ac5be9e906b25bf86bbf1792c8'
const sixth = 'ec72f5ca2f1d4c8ea07c2097f638dc5ef990c0857239b5ac703fdef3d03962f3'
const seventh = 'b3b9ce83d64a63d7dba8eb720a590e221135c7696efcc4a6d80a8b5bf0500637'
const eighth = '9b8dc31f914b3f73b7dd6c040680d6ebb174d9d1d7fd4bde9384473687ab5a24'
const ninth = 'e96021964c2467255ee10a8b12b841fd11a137295bfacaee0d32bb3a78852cc1'
const tenth = '2a23384659f1611931aa7d491d89cfcf54401558e74a677638a93b84b6991772'
const eleventh = '4966318f4a6169a4a2ea23acc3638c879841972f2b41edf23aeee2a00932f367'
const twelfth = 'ac9cce41a837eed903e1ef3555db17e38fbbcb5da15f484bf77a70f894cb1007'
const prior = ['newgear', 'archive', 'marathon', 'buddy', 'outing', 'booth']
const everyday = {
  basic: ['newgear', 'studio', 'archive', 'marathon', 'buddy', 'bags', 'outing', 'booth'],
  applied: ['ribbon', 'pool', 'apron', 'tools'],
  novel: ['walk', 'cutout', 'discount', 'hill'],
}
const settings = {
  synthetic: true,
  zipformer: true,
  early: true,
  review: true,
  refine: true,
  tail: true,
  words: true,
  worker: false,
}

export function corpus(text, expected) {
  const digest = createHash('sha256').update(text).digest('hex')
  const blind = expected !== undefined
  if (blind) assert.equal(digest, expected, 'Holdout SHA-256')
  const goals = text
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  const ids = goals.map((g) => g.id)
  assert.ok(
    ids.every((id) => typeof id === 'string' && id.trim()),
    'Missing goal ID'
  )
  assert.equal(new Set(ids).size, ids.length, 'Duplicate goal')
  if (blind) {
    assert.equal(goals.length, 8)
    for (const group of ['applied', 'novel'])
      assert.equal(goals.filter((g) => g.group === group).length, 4, group)
    for (const g of goals) {
      assert.ok(g.inputs.length && g.output && g.vectors.length === 3, g.id)
      for (const v of g.vectors)
        assert.ok(v.length === g.inputs.length + 1 && v.every(Number.isFinite), g.id)
    }
  } else {
    assert.deepEqual(ids, Object.values(everyday).flat())
    for (const goal of goals)
      goal.group = Object.keys(everyday).find((key) => everyday[key].includes(goal.id))
  }
  return { goals, digest, blind }
}

// The last passing probe must still be present after final recognition.
// Match with multiplicity because two distinct inputs can share a label.
function verifyProbe(goal, row) {
  const probe = row.probes.at(-1)
  const { order, outputs, readings } = probe
  const matches = (rule, label) =>
    new RegExp(rule, 'i').test(label.replace(/[\s_·]/g, '').normalize())
  assert.ok(order.length <= 6, row.id)
  assert.equal(order.length, goal.inputs.length, row.id)
  assert.deepEqual([...order].sort(), [...probe.in].sort(), row.id)
  assert.ok(
    order.every((label, i) => matches(goal.inputs[i], label)),
    row.id
  )
  assert.deepEqual(
    outputs,
    probe.out.filter((label) => matches(goal.output, label)),
    row.id
  )
  assert.equal(readings.length, 3, row.id)
  assert.ok(
    readings.every((r) => r.length === outputs.length),
    row.id
  )

  const terminal = [...row.terminal]
  function consume(label, value) {
    const i = terminal.findIndex(
      ([name, raw]) => name === label && raw.trim() && Number(raw.replaceAll(',', '')) === value
    )
    if (i < 0) return false
    terminal.splice(i, 1)
    return true
  }
  for (const [i, label] of order.entries())
    assert.ok(consume(label, goal.vectors.at(-1)[i]), row.id)
  const correct = outputs.some((label, i) => {
    for (const [j, vector] of goal.vectors.entries()) {
      const expected = vector.at(-1)
      const value = readings[j][i]
      const tolerance = Math.max(0.006, Math.abs(expected) * 0.002)
      if (!Number.isFinite(value) || Math.abs(value - expected) >= tolerance) return false
    }
    return consume(label, readings.at(-1)[i])
  })
  assert.ok(correct, `${row.id} needs one retained output correct on all three vectors`)
}

const time = (n) => Number.isFinite(n) && n >= 0
const sum = (values) => values.reduce((total, n) => total + n, 0)
function checkRow(goal, row, audio, blind) {
  const { id, speaker, passed, events, duration, ended, audioHash, error } = row
  assert.ok(speaker && speaker === goal.speaker, id)
  assert.equal(typeof passed, 'boolean', id)
  if (error) assert.equal(passed, false, id)
  const result = { ...row, group: goal.group, timely: false }
  // A caught page exception/timeout leaves just the ID, speaker, error and empty events.
  if (error && !audioHash) {
    assert.deepEqual(events, [], id)
    return result
  }
  assert.match(audioHash, /^[a-f0-9]{64}$/, id)
  assert.ok(time(duration) && duration > 0 && time(ended), id)
  const sample = { speaker, audioHash, duration }
  if (audio.has(id)) assert.deepEqual(sample, audio.get(id), `${id} audio changed`)
  else audio.set(id, sample)
  assert.equal((row.dispatch ?? []).length, events.length, id)
  assert.ok((row.dispatch ?? []).every(time), id)
  for (const n of [row.wrong, row.lost]) assert.ok(Number.isInteger(n) && n >= 0, id)
  const end = Math.min(duration, ended)
  result.end = end
  if (error) return result
  assert.equal(events.at(-1)?.[0], row.final, id)
  assert.ok(time(row.final) && time(row.checked) && row.checked >= row.final, id)
  assert.equal(row.probes?.length ?? 0, row.wrong + row.lost + Number(passed), id)
  result.finalLag = row.final - end
  if (passed) {
    assert.ok([row.earliest, row.ready, row.finished].every(time), id)
    assert.ok(row.ready <= row.finished && row.finished <= row.checked, id)
    assert.ok(row.earliest <= row.finished, id)
    if (!row.lost) assert.equal(row.earliest, row.finished, id)
    if (blind) verifyProbe(goal, row)
    result.lag = row.finished - end
    result.timely = row.finished <= end + 250
  }
  return result
}

function count(rows) {
  return {
    timely: rows.filter((row) => row.timely).length,
    eventual: rows.filter((row) => row.passed).length,
    total: rows.length,
  }
}

export function score(set, run, audio = new Map(), version = run.version) {
  assert.ok(version && run.version === version, 'Chromium version')
  for (const [key, value] of Object.entries(settings)) assert.equal(run[key], value, key)
  assert.equal(run.corpusHash, set.digest, 'Corpus SHA-256')
  assert.deepEqual(
    run.logs.map((r) => r.id),
    set.goals.map((g) => g.id),
    'Goal IDs and order'
  )
  const rows = run.logs.map((r, i) => checkRow(set.goals[i], r, audio, set.blind))
  const all = count(rows)
  const kept = set.blind ? null : count(rows.filter((r) => prior.includes(r.id)))
  const basic = set.blind ? null : count(rows.filter((r) => r.group === 'basic'))
  const applied = count(rows.filter((r) => r.group === 'applied'))
  const novel = count(rows.filter((r) => r.group === 'novel'))
  const met =
    applied.timely >= 2 &&
    novel.timely >= 2 &&
    (set.blind || (all.timely >= 10 && kept.timely === 6))
  return { rows, all, kept, basic, applied, novel, met }
}

const ms = (n) => (Number.isFinite(n) ? n.toFixed(1) : '—')
function stats(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  const n = sorted.length
  if (!n) return '—'
  const middle = Math.floor(n / 2)
  const median = n % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
  return `${ms(median)} / ${ms(sorted[Math.ceil(0.95 * n) - 1])}`
}
function table(headers, body) {
  const line = (cells) => '| ' + cells.map((x) => x ?? '—').join(' | ') + ' |'
  console.log([headers, headers.map(() => '---'), ...body].map(line).join('\n') + '\n')
}

function report(runs) {
  console.log(
    `Counts show on time (≤ +250 ms) / eventual / attempted. Prior six are ${prior.join(', ')}.\n`
  )
  const counts = (c) => c && `${c.timely} / ${c.eventual} / ${c.total}`
  table(
    ['Run', 'All', 'First eight', 'Applied', 'Novel', 'Prior six', 'Wrong', 'Lost', 'Errors'],
    runs.map(({ name, rows, all, basic, applied, novel, kept }) => [
      name,
      counts(all),
      counts(basic),
      counts(applied),
      counts(novel),
      counts(kept),
      sum(rows.map((r) => r.wrong ?? 0)),
      sum(rows.map((r) => r.lost ?? 0)),
      rows.filter((r) => r.error).length,
    ])
  )
  console.log(
    'Lags in ms use the earlier of audio duration and end callback. Negative is early. ' +
      'First lag includes successes later lost. Preserved lag covers all eventual successes.\n'
  )
  console.log(
    'Pairs show median / nearest-rank p95. Final ASR and dispatch include recorded misses. ' +
      'Dispatch measures elapsed ms in the synchronous speech handler, excluding ASR and judging.\n'
  )
  table(
    ['Run', 'Preserved lag', 'Final ASR lag', 'Events', 'Dispatch total', 'Dispatch per event'],
    runs.map(({ name, rows }) => {
      const dispatch = rows.flatMap((r) => r.dispatch ?? [])
      return [
        name,
        stats(rows.map((r) => r.lag)),
        stats(rows.map((r) => r.finalLag)),
        dispatch.length,
        ms(sum(dispatch)),
        stats(dispatch),
      ]
    })
  )
  for (const { name, rows } of runs) {
    console.log('### ' + name + '\n')
    table(
      [
        'ID',
        'Group',
        'Outcome',
        'Audio end',
        'First lag',
        'Preserved lag',
        'Final ASR lag',
        'Wrong',
        'Lost',
        'Events',
        'Dispatch',
      ],
      rows.map((r) => [
        r.id,
        r.group,
        r.error || (r.timely ? 'on time' : r.passed ? 'late' : 'miss'),
        ms(r.end),
        ms(r.earliest == null ? null : r.earliest - r.end),
        ms(r.lag),
        ms(r.finalLag),
        r.wrong,
        r.lost,
        r.events.length,
        r.dispatch && ms(sum(r.dispatch)),
      ])
    )
  }
}

export function loadRuns(args = []) {
  const sha = args.find((arg) => arg.startsWith('--sha256='))
  const directory = args.find((arg) => arg.startsWith('--directory='))
  const extra = args
    .filter((arg) => arg !== sha && arg !== directory)
    .map((arg) => arg.replace(/\.json$/, ''))
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
  const dev = corpus(read('../goals/everyday.jsonl'))
  const blind = corpus(read('holdout.jsonl'), sha?.slice(9) ?? twelfth)
  const runs = []
  let version
  for (const [set, names] of [
    [dev, ['before', ...(directory ? [] : ['pilot', 'run2', 'run3']), ...extra, 'after']],
    ...(directory
      ? []
      : [
          [corpus(read('retired.jsonl'), original), ['retired-before', 'retired-run2']],
          [corpus(read('second.jsonl'), reserve), ['second-before', 'second-run3']],
          [corpus(read('third.jsonl'), third), ['third-before', 'third-run4']],
          [corpus(read('fourth.jsonl'), fourth), ['fourth-before', 'fourth-run5']],
          [corpus(read('fifth.jsonl'), fifth), ['fifth-before', 'fifth-mixed', 'fifth-run6b']],
          [corpus(read('sixth.jsonl'), sixth), ['sixth-before', 'sixth-run7']],
          [corpus(read('seventh.jsonl'), seventh), ['seventh-before', 'seventh-run8']],
          [corpus(read('eighth.jsonl'), eighth), ['eighth-before', 'eighth-run9']],
          [corpus(read('ninth.jsonl'), ninth), ['ninth-before', 'ninth-run10']],
          [corpus(read('tenth.jsonl'), tenth), ['tenth-before', 'tenth-run11']],
          [corpus(read('eleventh.jsonl'), eleventh), ['eleventh-before', 'eleventh-run12']],
        ]),
    [blind, ['blind-before', 'blind-after']],
  ]) {
    const audio = new Map()
    for (const name of names) {
      assert.match(name, /^[\w-][\w.-]*$/)
      assert.ok(!runs.some((r) => r.name === name), 'Duplicate run ' + name)
      const run = JSON.parse(
        directory
          ? readFileSync(join(directory.slice(12), name + '.json'), 'utf8')
          : read('../results/sprint/' + name + '.json')
      )
      version ??= run.version
      const measured = score(set, run, audio, version)
      if (!set.blind) measured.rows.forEach(auditEveryday)
      for (const [i, row] of measured.rows.entries()) {
        const { request, meaning } = set.goals[i]
        Object.assign(row, { request, meaning })
      }
      runs.push({ name, ...measured })
    }
  }
  return { runs, version, digest: blind.digest }
}

function main(args) {
  const { runs, version, digest } = loadRuns(args)
  console.log(`Chromium ${version}. Holdout SHA-256 \`${digest}\`.\n`)
  report(runs)
  const attempts = runs.filter(
    (r) =>
      r.name === 'blind-after' ||
      (!r.kept && !r.name.endsWith('-before') && !r.name.endsWith('-mixed'))
  )
  const firstAttempts = attempts.flatMap((r) => r.rows)
  const describe = (rows) => {
    const { timely, total } = count(rows)
    return timely + '/' + total
  }
  console.log(
    'Across ' +
      attempts.length +
      ' independent sets at first exposure across successive builds, on time ' +
      describe(firstAttempts) +
      ', applied ' +
      describe(firstAttempts.filter((r) => r.group === 'applied')) +
      ', novel ' +
      describe(firstAttempts.filter((r) => r.group === 'novel')) +
      '. This is a development history spanning multiple versions.\n'
  )
  for (const run of runs.filter((r) => ['after', 'blind-after'].includes(r.name))) {
    console.log(`**${run.name}** ${run.met ? 'met' : 'missed'} the +250 ms targets.\n`)
    if (!run.met) process.exitCode = 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2))
