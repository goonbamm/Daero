import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSession, createMachine, encodeLine, decodeLine, valid } from 'realtime-genapp'
import { createRecordPlanner, designRecords } from 'realtime-genapp/records'
import { createQuantityPlanner } from 'realtime-genapp/quantities'
import { records } from '../public/field-engine.js'
import { check } from '../research/fields/check.js'
import { loadModels } from '../research/fields/weights.js'
import { unpack } from '../research/fields/model.js'
import { propose, normalizeSpoken } from '../research/conversation/infer.js'
import { conversations } from '../research/conversation/utterances.js'

const planner = createRecordPlanner()
const recordsOnly = (s) => designRecords(s)?.query
const goods = '파란 제품 중 재고가 열 개 미만인 상품의 이름을 보고 싶어.'
const q = (op, target, ...filters) => ({
  op,
  target,
  where: filters.map(([column, cmp, value]) => ({ column, cmp, value: String(value) })),
})
const goodsQuery = q('list', '이름', ['색상', '=', '파랑'], ['재고', '<', 10])
const cases = [
  [goods, goodsQuery],
  ['내가 만든 파란 제품 중 재고가 열 개 미만인 이름을 보고 싶어', goodsQuery],
  [
    '연보라색 장갑 중에 가격이 30 이상인 이름은?',
    q('list', '이름', ['색상', '=', '연보라색'], ['가격', '>=', 30]),
  ],
  ['평균 습도가 궁금해. 건물은 별관이야.', q('mean', '습도', ['건물', '=', '별관'])],
  [
    '담당이 서연이고 유효 기간이 사 일 이하인 계약의 총 금액은?',
    q('sum', '금액', ['담당', '=', '서연'], ['유효 기간', '<=', 4]),
  ],
  ['농도가 3.5 이상인 재료의 평균 점도는?', q('mean', '점도', ['농도', '>=', 3.5])],
  ['배송 기간이 삼일 미만이면 평균 요금은?', q('mean', '요금', ['배송 기간', '<', 3])],
  [
    '내가 찍은 사진 중에서 장소가 숲이면 파일 이름을 쭉 보고 싶어.',
    q('list', '파일 이름', ['장소', '=', '숲']),
  ],
  [
    '이번에 내린 눈의 평균 높이가 궁금해. 지점은 강릉이야.',
    q('mean', '높이', ['지점', '=', '강릉']),
  ],
  [
    'What is the average depth where coating is amber and diameter is greater than 8?',
    q('mean', 'depth', ['coating', '=', 'amber'], ['diameter', '>', 8]),
  ],
  [
    'How many trees where variety is maple and age is at least 3?',
    q('count', null, ['variety', '=', 'maple'], ['age', '>=', 3]),
  ],
  [
    'List the harvest where district is North and score is less than 12.5.',
    q('list', 'harvest', ['district', '=', 'North'], ['score', '<', 12.5]),
  ],
]

test('the optional SDK, checked-in weights and bundled browser agree on local record programs', () => {
  const models = { ...loadModels(), ko: [unpack(readFileSync('research/conversation/focus.bin'))] }
  for (const [text, query] of cases) {
    const goal = designRecords(text)
    assert.deepEqual(goal?.query, query, text)
    assert.equal(goal.source, propose(models, text).source)
    assert.equal(goal.source, records(text).source)
    const specs = planner.planner(text)
    assert.ok(valid(specs))
    assert.equal(specs[0].source, goal.source)
    assert.deepEqual(decodeLine(encodeLine(specs[0])), specs[0])
    assert.ok(goal.score >= 0 && goal.score <= 1)
    assert.ok(
      [goal, goal.query, goal.query.where, ...goal.query.where, goal.features].every(
        Object.isFrozen
      )
    )
    assert.equal(check(query, goal.source, /[가-힣]/.test(text)).reason, null)
  }
})

test('only the utterance enters the recognizer. User edits do not mutate the inferred defaults', () => {
  const turn = createSession(planner).begin({ policy: 'guarded' })
  assert.equal(turn.preview(goods).phase, 'preview')
  const state = turn.commit(goods)
  assert.deepEqual(state.design.query, goodsQuery)
  assert.equal(state.design.isolated, true)
  assert.equal(Object.hasOwn(state.design, 'question'), false)
  const machine = createMachine(state.visible[0].source)
  assert.equal(machine.press('기록'), false)
  assert.ok(machine.set('입력_이름', '유리잔'))
  assert.ok(machine.set('입력_재고', 10))
  assert.ok(machine.press('기록'))
  const found = () => machine.view.find((v) => v.kind === 'table').value
  assert.deepEqual(found(), [])
  assert.ok(machine.set('미만_재고', 11))
  assert.deepEqual(found(), [['유리잔']])
  assert.equal(state.design.query.where[1].value, '10')
  assert.doesNotMatch(state.design.source, /유리잔|보고 싶어/)
  assert.throws(() => {
    state.design.query.where[0].value = '청색'
  }, TypeError)
})

test('regular planning still handles commands and unsupported requests', () => {
  const base = createQuantityPlanner()
  for (const text of [
    '5분 타이머',
    '물 8잔 마시기 카운터',
    '지출 기록 만들어 줘',
    '90일 안에 자전거 살 돈 45만 원을 모으고 싶어',
    '부채꼴 모양 화단의 면적을 알고 싶어.',
    '어느 카페의 평균 대기 시간이 가장 짧을까?',
    'How many complete scarves can I weave before my spool is empty?',
    'What will the final concentration be when I mix two batches of salt water?',
    '사과 24개를 6명이 똑같이 나눠 먹으면 한 명이 몇 개야?',
  ]) {
    assert.equal(designRecords(text), null, text)
    assert.deepEqual(planner.planner(text), base.planner(text))
  }
  assert.equal(planner.planner(goods, [{ type: 'record' }]), null)
  const custom = createRecordPlanner(
    '## ' +
      goods +
      '\n\n~~~genlet\n["notes"]\n~~~'.replaceAll('~~~', String.fromCharCode(96).repeat(3))
  )
  assert.deepEqual(custom.planner(goods), [{ type: 'notes' }])
})

test('no guesses about external data, branching predicates, or device access', () => {
  for (const text of [
    {},
    false,
    undefined,
    null,
    [],
    '',
    '?',
    'a'.repeat(10000),
    goods + '\napp HTML',
    '상품의 가격이 5 이상이면 송금해 줘. 평균 개수는?',
    '제품 색상이 파랑인 사진을 카메라로 자동 인식해서 평균 개수를 보여 줘.',
    '환자 이름이 가람인 경우 먹어야 할 약의 적정 복용량은?',
    '농도가 -1 미만인 원액의 평균 가격은?',
    '물건이 장갑인 기록의 평균 가격을 정렬해서 알려 줘.',
    '색상이 파랑 또는 초록인 제품의 평균 재고는?',
    '색상이 파랑인 제품의 가격을 비교해 줘.',
    'What is the average depth where coating is amber or diameter is greater than 8?',
    'Show me the current price where city is London',
    'List names where status is active and send email',
    'What is the average cost where country is Korea? <script>alert(1)</script>',
  ])
    assert.equal(designRecords(text), null, String(text).slice(0, 90))
})

test('numbers bind only to a threshold and training is repeatable without the evaluation files', () => {
  for (const [text, expected] of [
    ['지점이 일산이면', '지점이 일산이면'],
    ['수확 기간이 3일 미만', '수확 기간이 3 미만'],
    ['길이가 2.5미터 이상', '길이가 2.5 이상'],
    ['주문이 스무 건 초과', '주문이 20 초과'],
    ['시간이 오 분을 넘는 날', '시간이 5 넘는 날'],
  ])
    assert.equal(normalizeSpoken(text), expected)
  const start = conversations(20, 91)
  assert.deepEqual(start, conversations(20, 91))
  assert.notDeepEqual(start, conversations(20, 92))
  for (const row of start) assert.equal(row.input.tokens.length, row.tags.length)
  assert.equal(recordsOnly('모두 몇 개인가요?'), undefined)
})
