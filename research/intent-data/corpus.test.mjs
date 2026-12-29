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
