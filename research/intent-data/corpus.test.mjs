import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { read, byID, sha, norm } from './catalog.mjs'
import { checked } from './train.mjs'
import { records, build } from './build.mjs'
import { matches } from './exercises.mjs'
import { testProgram } from './grade.mjs'
import { compile } from './compile.mjs'
import { crossing, jsonl, resultDir } from './export.mjs'
import { validateReview } from './viewer/review.js'
import { schedule, stats } from './speech/queue.mjs'
import { createMachine } from '../../public/program.js'
import { buildOriginal } from './original/apps.mjs'
const root = process.env.DAERO_INTENT_DATA

test('value checks retain column order, type and multiplicity but permit row permutations', () => {
  assert(
    matches(
      [
        ['l', 1],
        ['r', 3],
      ],
      [
        ['r', 3],
        ['l', 1],
      ]
    )
  )
  assert(!matches([['l', 1]], [[1, 'l']]))
  assert(!matches([1, 2, 2], [1, 1, 2]))
  assert(!matches('5', 5))
  assert(!matches(false, 0))
  assert(matches(0.1 + 0.2, 0.3))
  assert(!matches(0, 1e-7))
  assert(!matches(Infinity, Infinity))
  assert(!matches([], 0))
  assert.equal(norm('１,０００원!'), norm('1000 원'))
})
test('a reviewed prompt cannot be silently relabelled, edited or left unresolved', () => {
  const [scene, draft, note] = ['sources/pack1', 'sources/pack1-more', 'reviews/pack1'].map(
    (k) => records('./' + k + '.jsonl')[0]
  )
  checked(scene, draft, note)
  assert.throws(() => checked(scene, draft, { ...note, issue: '검토 필요' }))
  assert.throws(() => checked(scene, draft, { ...note, labels: '0000' }))
  const edited = structuredClone(draft)
  edited.variants[0][0] += '!'
  assert.throws(() => checked(scene, edited, note))
})
test('both orders in the optional choice exercise have exactly the same weight', () => {
  for (const side of [0, 1]) {
    const options = ['left', 'right']
    const pair = crossing(options, side)
    assert.deepEqual(
      pair.map((x) => x.choice),
      [side, 1 - side]
    )
    for (const x of pair) {
      assert.equal(x.weight, 0.5)
      assert.equal(x.options[x.choice], options[side])
    }
  }
})
test('review imports require the sampled version, IDs, decision vocabulary and bounded plain text', () => {
  const blank = {
    version: 'demo',
    rows: [
      { id: 'first', judgement: null, note: '' },
      { id: 'second', judgement: null, note: '' },
    ],
  }
  const submit = (x) => validateReview(JSON.stringify(x), blank)
  assert.deepEqual(submit(blank), blank)
  assert.throws(() => submit({ ...blank, version: 'future' }))
  assert.throws(() => submit({ ...blank, rows: [blank.rows[0], blank.rows[0]] }))
  for (const field of [
    { judgement: true },
    { judgement: 'yes' },
    { note: 7 },
    { note: 'x'.repeat(2001) },
  ]) {
    assert.throws(() => submit({ ...blank, rows: [{ ...blank.rows[0], ...field }, blank.rows[1]] }))
  }
  const input = structuredClone(blank)
  input.rows[0].command = 'untrusted'
  assert.deepEqual(submit(input), blank)
})
test('timed replay includes waiting for packet processing at the stop signal', () => {
  const signal = {
    changes: [
      [80, '첫'],
      [160, '끝'],
    ],
    stop: 160,
    us: [200, 100000, 9000, 18000],
  }
  const plan = {
    history: [
      [80, []],
      [160, []],
    ],
    final: [],
    us: [20, 2000, 3000, 5000],
  }
  const result = schedule(signal, plan)
  assert.deepEqual(
    result.history.map(([t]) => t),
    [182, 194]
  )
  assert.equal(result.queued, 34)
  assert.equal(result.latency, 57)
  assert.equal(result.work, 137.22)
  assert.throws(() => schedule({ ...signal, stop: 159 }, plan))
  assert.throws(() =>
    schedule(
      {
        ...signal,
        changes: [
          [80, '나'],
          [80, '둘'],
        ],
      },
      plan
    )
  )
  assert.equal(stats(Array.from({ length: 20 }, (_, i) => i + 1)).p95, 19)
})
test('candidate grading catches threshold errors, field omissions and a stale overwrite', async () => {
  const bank = await build('pilot')
  const basketball = bank[3]
  const right = basketball.solutions[0]
  assert(testProgram(right.source, basketball.scene, right).hit)
  assert(!testProgram(basketball.solutions[1].source, basketball.scene, right).hit)
  const gift = bank[0]
  assert(!testProgram(gift.solutions[1].source, gift.scene, gift.solutions[0]).hit)
  const film = bank[2]
  const missing = compile({ ...film.scene, fields: film.scene.fields.slice(1) }, [
    'append',
    ['show', ['sum', '$', 0]],
  ])
  const dropped = testProgram(missing.source, film.scene, film.solutions[0])
  assert.equal(dropped.hit, false)
  assert.equal(dropped.loose, true)
})
test(
  'a verified build has no answer metadata on its training inputs or unaccounted leaks between roots',
  { skip: !root },
  () => {
    const data = join(root, 'train')
    const load = (k) => jsonl(data, k + '.jsonl')
    const req = byID(load('requests')),
      goals = byID(load('targets'))
    const examples = load('examples')
    assert.equal(new Set(examples.map((x) => x.input)).size, 1024)
    for (const { input, target, ...rest } of examples) {
      assert.deepEqual(rest, {})
      const id = sha(input).slice(0, 20)
      assert.equal(req.get(id).text, input)
      assert.equal(target.action, goals.get(id).action)
      const keys = {
        build: ['action', 'slots', 'title'],
        ask: ['action', 'question'],
        limit: ['action', 'missing', 'reply'],
      }
      assert.deepEqual(Object.keys(target).sort(), keys[target.action])
    }
    const cuts = JSON.parse(read(resultDir, 'profile-report.json')).train.isolated
    const small = load('isolated-examples')
    const subset = new Set(small.map((x) => goals.get(sha(x.input).slice(0, 20)).root))
    assert.equal(small.length, cuts.records)
    assert.equal(subset.size * 8, small.length)
    for (const k of cuts.skip) assert(!subset.has(k))
    assert.equal(load('followups').length, 256)
    assert.equal(load('comparisons').length, 1536)
    const sample = JSON.parse(read(root, 'review.json'))
    assert.equal(new Set(sample.rows.map((x) => goals.get(x.id).root)).size, 60)
    assert(sample.rows.every((x) => x.judgement === null && x.note === ''))
  }
)
test(
  'the behavior comparator accepts all 320 verified programs on all reference histories',
  { skip: !root },
  () => {
    let count = 0
    for (const group of ['dev', 'train'])
      for (const { scene, solutions } of jsonl(join(root, group), 'cases.jsonl')) {
        for (const solution of solutions) {
          const result = testProgram(solution.source, scene, solution)
          assert.equal(result.hit, true, scene.id + ' ' + solution.side)
          for (const r of solution.counterexamples) {
            const { actual, expected, trial, step } = r.witness
            assert(!matches(actual, expected))
            assert.deepEqual(solution.runs[trial][step - 1].expected, expected)
          }
          count++
        }
      }
    assert.equal(count, 320)
  }
)
test('first-goal fixtures preserve global settings and block impossible operations', () => {
  const contracts = byID(records('./original/contracts.jsonl'))
  const launch = (id) => {
    const spec = contracts.get(id)
    const { names, source, submit } = buildOriginal(spec)
    const m = createMachine(source)
    for (const row of spec.events) {
      names.forEach((key, i) => assert(m.set(key, row[i])))
      assert(m.press(submit))
    }
    return m
  }
  const a = launch('a01')
  assert(a.set('확인일', '2028-02-29'))
  assert(!a.press('확인일 변경'))
  assert(!a.press('저장'))
  const b = launch('b17')
  assert(b.view.some((x) => x.kind === 'alert' && x.enabled))
  assert(b.set('창_너비_cm', 145))
  assert(b.press('너비와 간격 변경'))
  assert(!b.view.some((x) => x.kind === 'alert' && x.enabled))
  assert(b.press('삭제', 4))
  assert.equal(b.read('최근')[0], 145)
  assert.equal(b.view.find((x) => x.label === '결과').value[0][2], 44)
  const c = launch('c11')
  assert.equal(c.view.find((v) => v.label === '보강 연결').value[0][2], '2028-03-01')
  const d = launch('d07')
  assert(d.set('표시_시', 24))
  assert(!d.press('추가'))
  assert(contracts.get('d07').manual)
})
test('raw first turns cannot contain later wishes or reference code', { skip: !root }, () => {
  const d = join(root, 'original')
  const first = jsonl(d, 'requests.jsonl')
  const raw = byID(jsonl(root, 'ideas.jsonl'))
  assert.equal(first.length, 56)
  const responses = jsonl(d, 'responses.jsonl')
  for (const { key, text, ...rest } of first) {
    assert.deepEqual(rest, {})
    const r = responses.find((x) => x.key === key)
    assert.equal(raw.get(r.id).goal, text)
    assert.equal(raw.get(r.id).wish, r.wish)
    assert.equal(key, sha(text).slice(0, 12))
  }
  assert.equal(responses.filter((x) => x.initial === 'ask').length, 17)
  for (const { negatives } of jsonl(d, 'evidence.jsonl')) {
    assert.equal(negatives.length, 2)
    for (const { witness } of negatives) assert.notDeepEqual(witness.actual, witness.expected)
  }
})
test(
  'the conservative export removes whole families across first turns, clarifications, choices and updates',
  { skip: !root },
  () => {
    const folder = join(root, 'conservative')
    const source = byID(jsonl(join(root, 'train'), 'targets.jsonl'))
    const report = JSON.parse(read(join(root, 'routing'), 'report.json'))
    const drops = new Set(report.conservative.hold.union)
    assert.equal(report.all.n, 448)
    assert.equal(drops.size, 48)
    const ratings = jsonl(join(root, 'routing'), 'ratings.jsonl')
    for (const name of ['lotus', 'pine', 'mango']) {
      const reads = ratings.filter((x) => x.reader === name)
      assert.equal(new Set(reads.map((x) => x.root)).size, reads.length)
    }
    for (const row of ratings)
      if (row.group === 'train' && row.assessment) assert(drops.has(row.root))
    const kept = new Set([...source.values()].filter((x) => !drops.has(x.root)).map((t) => t.root))
    const f = (x) => source.get(sha(x).slice(0, 20)).root
    for (const [file, weight] of Object.entries({
      examples: 8,
      followups: 2,
      comparisons: 12,
      updates: 13,
    })) {
      const rows = jsonl(folder, file + '.jsonl')
      const seen = new Map()
      for (const row of rows) {
        const key = f(row.input?.request ?? row.input ?? row.history[0])
        assert(!drops.has(key))
        seen.set(key, (seen.get(key) || 0) + 1)
      }
      assert.deepEqual(new Set(seen.keys()), kept)
      assert([...seen.values()].every((v) => v === weight))
    }
    const signatures = (part) => jsonl(join(root, part), 'profiles.jsonl')
    const dev = new Set(signatures('dev').map((x) => x.core))
    const training = signatures('train').filter((x) => kept.has(x.root))
    assert(!training.some((p) => dev.has(p.core)))
    assert.equal(new Set(training.filter((x) => !x.ambiguous).map((x) => x.core)).size, 127)
  }
)
test(
  'no branch ID or future words enter the dialogue input, and a withdrawn reply cannot submit',
  { skip: !root },
  () => {
    const dir = join(root, 'routing')
    const states = byID(jsonl(dir, 'states.jsonl'))
    assert.equal(states.size, 1664)
    const endings = jsonl(dir, 'stop-pairs.jsonl')
    assert.equal(endings.length, 256)
    for (const { input, target, id } of states.values()) {
      assert.equal(sha(JSON.stringify(input)).slice(0, 20), id)
      assert.deepEqual(
        Object.keys(input),
        input.reply ? ['request', 'question', 'reply', 'final'] : ['request']
      )
      if (!input.final || target.action !== 'build') assert(!target.slots)
      if (!input.final && input.reply) assert(['wait', 'preview'].includes(target.action))
      for (const f of target.fields || [])
        for (const [i, j] of f.spans) assert.equal(input.request.slice(i, j), f.phrase)
    }
    for (const { pending, keep, reask, preview } of endings) {
      const steps = [preview, pending, reask, keep].map((id) => states.get(id))
      assert.deepEqual(
        steps.map((s) => s.target.action),
        ['preview', 'wait', 'ask', 'build']
      )
      const [x, y, z, w] = steps.map((s) => s.input)
      assert.deepEqual(z, { ...y, final: true })
      assert.equal(w.final, true)
      assert(y.reply.startsWith(x.reply) && w.reply.startsWith(x.reply))
      assert.notEqual(z.reply, w.reply)
      assert.equal(z.question, w.question)
      assert.equal(z.request, w.request)
      assert.deepEqual(steps[0].target.fields, steps[2].target.fields)
    }
  }
)
test(
  'surface replay and retention counts preserve denominators and missing fields',
  { skip: !root },
  () => {
    const stats = JSON.parse(read(join(root, 'dev'), 'surface-report.json'))
    assert.equal(stats.rows, 3 * 2 * 3 * 128)
    for (const v of stats.viewports) {
      for (const mode of ['full', 'auto'])
        for (const arm of ['release', 'research', 'direct']) {
          const r = v[mode][arm]
          const e = r.editing
          assert.equal(e.matchingField + e.absentField, e.attempted)
          assert.equal(e.lostSameField + e.kept, e.matchingField)
          assert.equal(e.sameWriteKept + e.differentWriteKept, e.kept)
          assert(e.vmHitAndKept <= e.vmHitWithEdit && e.vmHitWithEdit <= r.vmHit)
          assert.equal(r.stopToSecondFrame.n, 128)
          assert.equal(r.stopToSecondFrameIfShown.n, r.displayed)
          if (mode === 'auto') assert.equal(r.fileToSecondFrameIfComplete.n, 115)
          else assert.equal(r.fileToSecondFrameIfComplete, null)
        }
    }
  }
)
test(
  'held-out programs distinguish unseen operations from unseen connections',
  { skip: !root },
  () => {
    const groups = jsonl(join(root, 'conservative'), 'groups.jsonl')
    const folds = new Map(groups.map(({ root, fold }) => [root, fold]))
    for (const x of groups) assert.equal(x.fold, folds.get(x.root))
    const profiles = jsonl(join(root, 'train'), 'profiles.jsonl').filter((p) => folds.has(p.root))
    const coverage = jsonl(join(root, 'routing'), 'coverage.jsonl')
    const summary = JSON.parse(read(join(root, 'routing'), 'coverage-report.json'))
    assert.equal(coverage.length, 160)
    assert.equal(new Set(coverage.map((r) => r.root + '-' + r.side)).size, 160)
    assert.equal(sha(read(join(root, 'routing'), 'coverage.jsonl')), summary.sha256)
    for (const r of coverage) {
      const expected = profiles.find((p) => p.root === r.root && p.side === r.side)
      assert.equal(r.fold, folds.get(r.root))
      const other = profiles.filter((p) => folds.get(p.root) !== r.fold)
      assert(other.every((p) => p.core !== expected.core))
      const absent = (key) => expected[key].filter((k) => !other.some((p) => p[key].includes(k)))
      assert.deepEqual(absent('operations'), r.operationsOutsideFit)
      assert.deepEqual(absent('edges'), r.linksOutsideFit)
      assert.equal(
        r.group,
        expected.ambiguous
          ? 'unresolved'
          : absent('operations').length
            ? 'newOperation'
            : absent('edges').length
              ? 'newConnection'
              : 'knownParts'
      )
    }
  }
)
test(
  'optional examples retain an external noun on both sides and never split related requests',
  { skip: !root },
  () => {
    const primary = join(root, 'conservative')
    const dir = join(primary, 'boundary')
    const folds = new Map(jsonl(primary, 'groups.jsonl').map((x) => [x.root, x.fold]))
    const pairList = jsonl(join(root, 'routing'), 'boundary-pairs.jsonl')
    const pairs = new Map(pairList.map((r) => [r.root, r]))
    assert.deepEqual(new Set(pairs.keys()), new Set(folds.keys()))
    const rows = jsonl(dir, 'boundary.jsonl')
    const index = jsonl(dir, 'groups.jsonl')
    const primaryLimits = new Set(
      jsonl(primary, 'examples.jsonl')
        .filter((r) => r.target.action === 'limit')
        .map((r) => r.input)
    )
    assert.equal(rows.length, 160)
    assert.equal(rows.length, index.length)
    const inputs = new Set()
    for (const [i, info] of index.entries()) {
      assert.equal(info.fold, folds.get(info.root))
      assert.equal(i + 1, info.line)
      assert.equal(sha(JSON.stringify(rows[i])), info.sha256)
      const pair = pairs.get(info.root)
      const { input, target, ...rest } = rows[i]
      assert.deepEqual(rest, {})
      assert.deepEqual(Object.keys(target), ['requires', 'span'])
      const asks = Boolean(target.requires.length)
      const text = asks ? pair.cue : pair.manual
      assert.equal(input.slice(...target.span), text)
      assert(text.includes(pair.anchor))
      assert.equal(sha(input).slice(0, 20), asks ? pair.id : pair.localID)
      assert.equal(primaryLimits.has(input), asks)
      assert(primaryLimits.has(input.replace(text, pair.cue)))
      inputs.add(input)
    }
    assert.equal(inputs.size, 160)
    assert.equal([...primaryLimits].filter((x) => inputs.has(x)).length, 80)
    assert.deepEqual(pairs.get('T010').requires, ['external'])
    assert.deepEqual(pairs.get('T021').requires, ['write'])
    assert.deepEqual(pairs.get('T060').requires, ['device', 'extract'])
    assert(!pairs.get('T110').requires.includes('write'))
  }
)
