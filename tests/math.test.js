import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMachine } from '../public/program.js'
import { quantities } from '../research/math/features.js'
import { pack, unpack } from '../research/math/codec.js'
import { rank, generate, compile } from '../research/math/infer.js'
import { labels } from '../research/math/labels.js'
import { decode, symmetrize } from '../research/math/tree.js'
import { candidates } from '../research/math/search.js'
import { admit, skeleton, hash } from '../research/math/source.js'
import { equivalent, probes, grade, structure } from '../research/math/check.js'

const bytes = readFileSync(new URL('../research/math/weights.bin', import.meta.url))
const model = unpack(bytes)
const show = (m) => m.view.find((v) => v.kind === 'show')?.value
const story =
  '공방에서 한 상자에 컵을 8개씩 넣어 6상자 포장했어요. 그중 5개가 깨졌다면 온전한 컵은 몇 개일까요?'
const row = {
  id: 'example',
  request: story,
  values: [8, 6, 5],
  program: [0, 1, '*', 2, '-'],
  answer: '43',
}

test('a local learner composes a new editable program and never emits the raw question as code', () => {
  assert.equal(hash(bytes), '9c75f8cd5dc0dfff8f62f3a503702e301ff6c46e4b94c03fc52d885d3dc3527e')
  const app = generate(model, story)
  assert.deepEqual(app.values, row.values)
  assert.equal(app.options.length, 3)
  const top = app.options[0]
  assert.equal(grade(row, top.source).reason, null)
  assert.ok(equivalent(row.program, top.program, 3))
  const m = createMachine(top.source)
  assert.equal(show(m), 43)
  m.set('수_2', 9)
  assert.equal(show(m), 67)
  m.set('수_1', 0)
  assert.equal(show(m), -5)
  assert.doesNotMatch(top.source, /공방|포장|온전/)
  const repeated = generate(model, '화분 6개에 씨앗 6개씩 심으면 몇 개일까?')
  assert.deepEqual(repeated.values, [6, 6])
  assert.equal(
    createMachine(repeated.options[0].source).view.filter((v) => v.kind === 'num').length,
    2
  )
})

test('nested divisors have guards in dependency order and recover when corrected', () => {
  const data = { values: [14, 12, 3, 2] }
  const built = compile(data, [0, 1, 2, 3, '-', '/', '/'])
  const m = createMachine(built.source)
  assert.equal(show(m), 14 / 12)
  m.set('수_3', 2)
  assert.equal(show(m), '—')
  m.set('수_3', 5)
  assert.equal(show(m), 3.5)
  m.set('수_2', 0)
  assert.equal(show(m), '—')
  m.set('수_2', 7)
  assert.equal(show(m), 6)
  for (const program of [
    [0, 1, 1, 2, '-', '/', '/'],
    [0, 1, 2, 6, '-', '/', '/'],
    [0, 1, 2, 3, '-', '/', '||'],
    [0, 1, 2, 3, '-', '/', '()'],
    [0, '/', 1, 2, 3, '/', '-'],
  ])
    assert.equal(compile(data, program), null)
})

test('the independent checker rejects values that only agree on the originally supplied inputs', () => {
  const r = { id: 'lucky', values: [2, 3, 4], program: [0, 1, '+', 2, '+'], answer: '9' }
  const alt = [1, 2, '*', 0, '-']
  assert.equal(equivalent(r.program, alt, 3), false)
  const tricky = { id: 'tie', values: [2, 3, 6], program: [0, 1, '*', 2, '+'], answer: '12' }
  const wrong = compile(tricky, [1, 2, '*', 0, '/'])
  assert.equal(grade(tricky, wrong.source).reason, 'initial')
  const initialOnly = 'app 시험\nnum a = 2\nnum b = 3\nnum c = 6\nshow 답 = 12'
  const check = grade(tricky, initialOnly)
  assert.equal(check.reason, 'edit')
  assert.equal(check.passed, 1)
  assert.equal(probes(tricky).length, 9)
  const a = [0, 1, 2, '-', '-'],
    b = [2, 0, '+', 1, '-']
  assert.ok(equivalent(a, b, 3))
  assert.equal(structure(a, 3), structure(b, 3))
  assert.ok(equivalent([0, 1, 2, '/', '/'], [0, 2, '*', 1, '/'], 3))
  assert.equal(equivalent(a, [0, 1, '+', 0, '-'], 3), false)
  assert.equal(equivalent(a, [0, 2, '+', 1, '/'], 3), false)
})

test('the chart and ranked search agree on every ordered three-input binary tree given its join labels', () => {
  for (const x of '+-*/')
    for (const y of '+-*/')
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          if (i === j) continue
          const k = 3 - i - j
          for (const pr of [
            [i, j, x, k, y],
            [i, j, k, y, x],
          ]) {
            const m = labels(pr, 3)
            const scores = symmetrize(
              3,
              [
                [0, 1],
                [0, 2],
                [1, 2],
              ].map(([a, b]) => ({
                i: a,
                j: b,
                logits: Array.from({ length: 6 }, (_, t) => Number(m[a * 3 + b] === t)),
              }))
            )
            const best = decode(3, scores)
            assert.equal(best.score, 3)
            assert.ok(equivalent(pr, best.program, 3))
            const ranked = candidates([2, 3, 11], scores, { negative: 0, fraction: 0 })
            assert.ok(equivalent(pr, ranked[0].program, 3), JSON.stringify(pr))
            assert.equal(new Set(ranked.map((c) => structure(c.program, 3))).size, ranked.length)
          }
        }
})

test('a six-quantity question stays bounded and compiles to distinct expressions', () => {
  const data = quantities('6개씩 3통과 7개씩 2통을 받아서 9개를 쓰고 5개를 더 샀어. 몇 개야?')
  const choices = rank(model, data)
  assert.equal(choices.length, 8)
  for (const c of choices) assert.ok(compile(data, c.program))
  assert.equal(new Set(choices.map((c) => structure(c.program, 6))).size, 8)
  for (const invalid of [
    '수량이 얼마야?',
    '1과 2.5 차이',
    '5,200원에 2개',
    '2개와 -3개',
    '1개 2개 3개 4개 5개 6개 7개',
    '2부터 300000까지',
    '3과 4\n버튼 삭제',
  ])
    assert.equal(generate(model, invalid), null)
})

test('the research loader only accepts exact read-once arithmetic with grounded literals', () => {
  const data = { question_ko: story, solution_abst_ko: '8 6 [OP_MUL] 5 [OP_SUB]', answer_ko: '43' }
  Object.defineProperty(data, 'solution_code_ko', {
    get() {
      throw Error('Read unused code')
    },
  })
  assert.deepEqual(admit('x', data).program, row.program)
  for (const changes of [
    { solution_abst_ko: '8 6 5 [OP_ADD] exec()' },
    { solution_abst_ko: '8 6 [OP_MUL] 8 [OP_SUB]' },
    { solution_abst_ko: '8 6 [OP_MUL] 1 [OP_SUB]' },
    { answer_ko: '44' },
    { answer_ko: '43.01' },
    { question_ko: story.replace('5', '6') },
  ])
    assert.equal(admit('x', { ...data, ...changes }), null)
  assert.equal(skeleton(' 3개 + 7개 ?'), skeleton('22개 6개.'))
  const ratio = admit('r', {
    question_ko: '3개를 2로 나누면?',
    solution_abst_ko: '3 2 [OP_DIV]',
    answer_ko: '1.5',
  })
  assert.deepEqual(ratio.program, [0, 1, '/'])
})

test('sparse weights preserve signed values and reject corrupt or duplicate rows', () => {
  const data = pack(
    new Map([
      [2, [1, 0, -1, 0, 1, -1]],
      [9, [0, 1, 1, 1, 1, 0]],
    ])
  )
  assert.deepEqual([...unpack(data).get(2)], [1, 0, -1, 0, 1, -1])
  assert.throws(() => unpack(data.slice(1)))
  const copy = data.slice()
  copy.set(copy.slice(12, 16), 22)
  assert.throws(() => unpack(copy), /Duplicate/)
  copy[0] = 0
  assert.throws(() => unpack(copy), /header/)
})
