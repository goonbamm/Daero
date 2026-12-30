import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMachine } from '../../public/program.js'
import { valid } from '../../public/schema.js'
import { compile } from './machine.mjs'

// Reference traces are independent of the compiler's transition table.
// A prefixed minus means an action must be blocked without changing state.
const traces = {
  loan: ['대여 가능', '-반납', '대여/대여 중', '-대여', '반납/대여 가능'],
  repair: [
    '대여 가능',
    '-훼손 반납',
    '대여/대여 중',
    '반납/대여 가능',
    '대여/대여 중',
    '훼손 반납/수리 중',
    '-대여',
    '-반납',
    '수리 완료/대여 가능',
    '대여/대여 중',
  ],
  review: [
    '작성 중',
    '-승인',
    '제출/검토 중',
    '-제출',
    '반려/반려',
    '-승인',
    '재제출/검토 중',
    '승인/승인',
    '-재제출',
    '-반려',
  ],
  order: [
    '접수',
    '-픽업',
    '제작 시작/제작 중',
    '-취소',
    '완성/완성',
    '픽업/수령 완료',
    '-제작 시작',
  ],
  paid: [
    '입금 대기',
    '-제작 시작',
    '예약금 확인/접수',
    '-예약금 확인',
    '제작 시작/제작 중',
    '-취소',
    '-픽업',
    '완성/완성',
    '픽업/수령 완료',
    '-픽업',
  ],
  booking: ['예약', '-참석', '확정/확정', '참석/참석 완료', '-취소'],
  task: ['할 일', '-완료', '시작/진행 중', '완료/완료', '-시작', '다시 열기/할 일'],
  check: ['미완료', '-완료 취소', '완료/완료', '-완료', '완료 취소/미완료'],
  machine: [
    '사용 가능',
    '-수거',
    '사용 시작/사용 중',
    '-수거',
    '종료/수거 대기',
    '-사용 시작',
    '수거/사용 가능',
    '사용 시작/사용 중',
  ],
  attendance: ['입장 전', '-퇴장', '입장/입장', '-입장', '퇴장/퇴장', '-퇴장'],
}

const read = (m, label) => m.view.find((v) => v.label === label).value
const register = (m, name) => {
  assert(m.set('이름', name))
  assert(m.press('등록'))
}
for (const [label, [start, ...steps]] of Object.entries(traces)) {
  test(label + ' guards, independent records, undo', () => {
    const specs = compile(label)
    assert(valid(specs))
    const m = createMachine(specs[0].source)
    for (const v of m.view.filter((v) => v.kind === 'button')) assert.equal(m.press(v.id), false)
    register(m, '  A ')
    register(m, 'B')
    assert.equal(read(m, '선택한 이름'), 'B')
    assert(m.press('선택', 0))
    let status = start
    for (const step of steps) {
      const [action, next] = step.split('/')
      if (action.startsWith('-')) assert.equal(m.press(action.slice(1)), false)
      else {
        assert(m.press(action))
        assert.equal(read(m, '현재 상태'), next)
        assert(m.undo())
        assert.equal(read(m, '현재 상태'), status)
        assert(m.press(action))
        status = next
      }
      assert.deepEqual(read(m, '현황'), [
        ['A', status],
        ['B', start],
      ])
    }
    assert(m.press('선택', 1))
    assert.equal(read(m, '현재 상태'), start)
    assert(m.press(steps.find((s) => !s.startsWith('-')).split('/')[0]))
    assert.equal(read(m, '현황')[0][1], status)
  })
}
test('cancellation guards before fulfilment', () => {
  for (const [label, pre] of [
    ['order'],
    ['paid'],
    ['paid', '예약금 확인'],
    ['booking'],
    ['booking', '확정'],
  ]) {
    const m = createMachine(compile(label)[0].source)
    register(m, 'A')
    if (pre) assert(m.press(pre))
    assert(m.press('취소'))
    assert.equal(read(m, '현재 상태'), '취소')
    assert(m.view.filter((v) => v.kind === 'button').every((v) => !v.enabled))
  }
})
test('trimmed unique keys, bound, preview isolation', () => {
  const m = createMachine(compile('loan')[0].source)
  register(m, '가')
  for (const name of [' 가 ', ' ', 'X'.repeat(81)]) {
    m.set('이름', name)
    assert.equal(m.press('등록'), false)
  }
  register(m, '다'.repeat(80))
  for (let i = 2; i < 100; i++) register(m, String(i))
  m.set('이름', '추가')
  assert.equal(m.press('등록'), false)
  assert.equal(read(m, '현황').length, 100)
  assert(m.press('대여'))
  for (const sameTurn of [true, false]) {
    const next = m.fork(compile('review')[0].source, { sameTurn })
    assert.deepEqual(read(next, '현황'), [])
  }
  assert.throws(() => compile('__proto__'))
})
