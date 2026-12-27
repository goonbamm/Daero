import assert from 'node:assert/strict'
import test from 'node:test'
import { plan, designGoal, compileOutline, createMachine } from '../public/index.js'
import { attributes } from '../public/attributes.js'
import { check } from '../research/purpose/diagnose.js'

function use(text) {
  const design = designGoal(text)
  const code = plan(text)?.[0]?.source
  assert.ok(design?.outline && code, text)
  const m = createMachine(code)
  assert.equal(code, compileOutline(design.outline, m.title))
  function add(data) {
    for (const [k, v] of Object.entries(data)) m.set(k, v)
    return m.press('추가')
  }
  const data = (kind = 'list') => m.view.find((v) => v.kind === kind).value
  return { m, add, data }
}

test('unknown axes and typed attributes coexist in the same record', () => {
  const { m, add, data } = use(
    '현장과 장비별로 관리자, 수량, 점검 여부, 검사 날짜, 시작 시각을 기록하고 싶어'
  )
  const attrs = {
    현장: 'A',
    장비: '검사대',
    관리자: '소리',
    수량: 4,
    점검여부: true,
    검사날짜: '2024-02-29',
    시작시각: '09:40',
  }
  assert.equal(add({ ...attrs, 관리자: '  ' }), false)
  assert.ok(add(attrs))
  const other = { ...attrs, 현장: 'B', 점검여부: false, 시작시각: '00:00' }
  assert.ok(add(other))
  assert.deepEqual(data(), [Object.values(attrs), Object.values(other)])
  assert.ok(m.undo())
  assert.deepEqual(data(), [Object.values(attrs)])
  const lesson = use('강좌마다 제목과 과제 제출 여부가 헷갈려')
  for (const flag of [false, true])
    assert.ok(lesson.add({ 강좌: '토론', 제목: '논제', 과제제출여부: flag }))
  assert.deepEqual(
    lesson.data().map((row) => row[2]),
    [false, true]
  )
})

test('recorded dates use observation order, group identities and rollback', () => {
  const { m, add, data } = use('호실별 장비별 처음 검사한 날짜를 정리하고 싶어')
  assert.ok(add({ 호실: 'B/', 장비: 'X', 날짜: '2025-07-03' }))
  assert.ok(add({ 호실: 'B', 장비: '/X', 날짜: '2025-01-10' }))
  assert.ok(add({ 호실: 'B/', 장비: 'X', 날짜: '2023-07-14' }))
  assert.deepEqual(data('table'), [
    ['B/', 'X', '2023-07-14'],
    ['B', '/X', '2025-01-10'],
  ])
  assert.ok(m.undo())
  assert.deepEqual(data('table')[0], ['B/', 'X', '2025-07-03'])
  const last = use('마을마다 가장 최근에 언제 회의했는지 기억하고 싶어')
  for (const 날짜 of ['2026-07-04', '2026-08-22', '2024-04-03'])
    assert.ok(last.add({ 마을: '정원', 날짜 }))
  assert.deepEqual(last.data('table'), [['정원', '2026-08-22']])
})

test('a past visit differs from possible dates and repeated attendance differs from caregiving', () => {
  for (const [group, task, goal] of [
    [
      'management',
      'attendance',
      '회원이 중복 참여하지 않도록 누가 같은 날짜에 두 번 참석했는지 확인하고 싶어',
    ],
    ['schedule', 'payFirst', '우편료와 보관비를 날짜가 가까운 순서로 납부하고 싶어'],
    [
      'schedule',
      'returnFirst',
      '대여한 공구마다 반납 날짜가 다르네. 반납이 되는 날이 가까운 순으로 돌려주고 싶어',
    ],
  ]) {
    const r = check({ group, task }, plan(goal)?.[0]?.source)
    assert.ok(r.passed, goal + ' ' + r.reason)
  }
})

test('the typed attribute reader does not drop a second operation or a limit', () => {
  for (const text of [
    '기체별로 날짜와 운항 여부를 기록하고 중복을 막아 줘',
    '지역별로 품종과 온도를 기록하고 평균이 얼마인지 알려줘',
    '구역마다 품명과 무게가 35 이상인 것만 기록해 줘',
    '카메라마다 사진과 촬영 날짜를 자동으로 수집해',
    '조별로 최근 예약 날짜가 언제인지 찾아줘',
    '매일 운동할 때마다 제목과 점검 여부를 적어 줘',
  ]) {
    const c = { text, raw: text.replace(/\s/g, ''), legacy: [], has: () => false }
    // An independent relation catches unexpected selection even when
    // the result would be rejected later by the compiler.
    class Draft {
      field() {}
      step() {
        return this
      }
    }
    assert.equal(attributes(c, Draft), null, text)
  }
})
