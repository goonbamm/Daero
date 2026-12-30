import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMachine } from '../../public/program.js'
import { valid } from '../../public/schema.js'
import { action } from './actions.mjs'

function machine(name, text) {
  const specs = action('act.' + name, text)
  assert.ok(valid(specs), text)
  return createMachine(specs[0].source)
}
const output = (m, label) => m.view.find((v) => v.label === label).value

test('Korean training rows are distinct and bind only validated local widgets', () => {
  const rows = readFileSync(new URL('./actions.jsonl', import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  const labels = new Map()
  assert.equal(new Set(rows.map((row) => row.text)).size, rows.length)
  for (const { label, text } of rows) {
    labels.set(label, (labels.get(label) ?? 0) + 1)
    const specs = action(label, text)
    // A timer has no field to edit an unspecified duration.
    if (!specs && label === 'act.timer' && !/\d|한 시간/.test(text)) continue
    assert.ok(valid(specs), text)
    if (specs[0].type === 'program') createMachine(specs[0].source)
  }
  assert.equal(labels.size, 16)
  assert.ok([...labels.values()].every((n) => n >= 10))
})

test('binds amounts, native Korean head counts, durations and separate rest periods', () => {
  assert.deepEqual(action('act.split', '식비 4만 5천 원 셋이서 부담'), [
    { type: 'split', amount: 45000, people: 3 },
  ])
  assert.deepEqual(action('act.timer', '운동 2분 쉬는 시간 30초'), [
    { type: 'timer', seconds: 120, rest: 30 },
  ])
  assert.deepEqual(action('act.timer', '차 우리기 3분 45초'), [
    { type: 'timer', seconds: 225, rest: 300 },
  ])
})

test('budget captures purchases, warns on overrun and recovers after deletion and undo', () => {
  const reversed = machine('budget', '점심에 9000원 썼고 오늘 예산은 30000원')
  assert.equal(reversed.read('잔액'), 21000)
  const m = machine('budget', '생활비 10만원에서 25000원 썼어 얼마 남았지')
  assert.equal(m.read('잔액'), 75000)
  m.set('지출_원', -1)
  assert.equal(m.press('지출 추가'), false)
  m.set('지출_원', 80000)
  m.set('항목', '교통')
  m.press('지출 추가')
  assert.equal(m.read('잔액'), -5000)
  assert.equal(m.view.find((v) => v.kind === 'alert' && v.enabled).value, '예산 초과 · 5000원')
  m.press('지출 내역 · 눌러서 삭제', 1)
  assert.equal(m.read('잔액'), 75000)
  m.undo()
  assert.equal(m.read('잔액'), -5000)
  m.set('예산_원', 110000)
  assert.equal(m.read('잔액'), 5000)
})

test('unit prices compare equivalent quantities, ties and zero denominators', () => {
  const m = machine('unitprice', '500g에 3800원, 1kg에 7000원인 상품 비교')
  assert.equal(output(m, '더 저렴한 상품'), 'B')
  assert.equal(output(m, '단가 차이 · 원'), 0.6)
  m.set('A_가격_원', 3500)
  assert.equal(output(m, '더 저렴한 상품'), '같은 단가')
  m.set('B_g', 0)
  assert.equal(output(m, '더 저렴한 상품'), '—')
  const discount = machine('discount', '6만원 15프로 세일')
  assert.equal(output(discount, '결제 금액 · 원'), 51000)
  discount.set('할인율', 101)
  assert.equal(output(discount, '결제 금액 · 원'), '—')
})

test('leap years and start inclusion, including equal dates', () => {
  const m = machine('dates', '2028년 2월 28일부터 2028년 3월 1일까지 시작일 포함')
  assert.equal(output(m, '일수'), 3)
  m.set('종료일', '2028-02-28')
  assert.equal(output(m, '일수'), 1)
  m.set('시작일_포함', false)
  assert.equal(output(m, '일수'), 0)
})

test('checklist, attendance, queue, roster, vote and random allocation', () => {
  const list = '가람, 나래, 다온 '
  for (const [label, op] of [
    ['tasks', '완료'],
    ['attendance', '출석'],
  ]) {
    const m = machine(label, list + '체크')
    m.press('눌러서 ' + op + ' 전환', 1)
    assert.deepEqual(m.read('표시'), ['나래'])
    m.press('목록 · 눌러서 삭제', 1)
    assert.equal(output(m, op), 0)
  }
  const queue = machine('queue', list + '대기')
  queue.press('다음 호출')
  assert.equal(output(queue, '현재 호출'), '가람')
  assert.equal(output(queue, '다음 순서'), '나래')
  const capped = machine('roster', '정원 열 명인 신청자 명단')
  assert.equal(output(capped, '남은 자리'), 10)
  const roster = machine('roster', '선착순 1명 명단')
  roster.set('이름', '가람')
  roster.press('추가')
  roster.set('이름', '나래')
  assert.equal(roster.press('추가'), false)
  const vote = machine('votes', list + '투표')
  vote.press('한 표 추가', 0)
  vote.press('한 표 추가', 2)
  assert.deepEqual(output(vote, '최다 득표'), ['가람', '다온'])
  const draw = machine('draw', list + '두 명 뽑기')
  draw.press('뽑기')
  assert.equal(new Set(draw.read('결과')).size, 2)
  const teams = machine('teams', list + '두 팀으로 나눠줘')
  teams.press('팀 나누기')
  assert.deepEqual(
    output(teams, '편성 결과').map((row) => row[0]),
    [1, 2, 1]
  )
})

test('step counters, scores and live text statistics', () => {
  const m = machine('progress', '물 여덟 잔 목표로 한 잔 마실 때마다 누를래')
  m.press('더하기')
  assert.equal(output(m, '남은 양'), 7)
  const score = machine('score', '두 팀 2점 먼저 내면 승리')
  score.press('팀1 +1')
  score.press('팀1 +1')
  assert.equal(score.press('팀2 +1'), false)
  const words = machine('words', '문자 수 카운터')
  words.set('내용', '하나 둘\n셋')
  assert.equal(output(words, '공백 제외'), 4)
  assert.equal(output(words, '단어 수'), 3)
})

test('declines unsupported constraints and malformed data', () => {
  for (const [label, text] of [
    ['split', '회식비 4명 중 한 명 제외'],
    ['budget', '카테고리별 예산 가계부'],
    ['votes', '익명 투표'],
    ['dates', '2027-02-29 디데이'],
    ['timer', '5분마다 반복 알림'],
    ['unitprice', '1kg 5천원과 1리터 3천원 비교'],
    ['tasks', '할 일\nstate x = 0'],
    ['tasks', '로그인하고 명단 공유'],
    ['__proto__', '이름'],
    ['tasks', null],
  ])
    assert.equal(action('act.' + label, text), null, text)
})
