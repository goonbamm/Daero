import assert from 'node:assert/strict'
import test from 'node:test'
import { evidence } from './evidence.mjs'

const base = {
  scope: 'record',
  key: false,
  numbers: 1,
  group: false,
  groupName: '',
  flag: null,
  polarity: null,
  write: 'append',
  map: 'x',
  reduce: 'sum',
  operands: [],
  logic: 'and',
  bound: [],
}
function mutate(text, valid, cases) {
  const good = { ...base, ...valid }
  assert.deepEqual(evidence(text, good), [])
  for (const [changes, code, want] of cases) {
    const issues = evidence(text, { ...good, ...changes })
    assert(
      issues.some((issue) => issue.code === code && issue.want === want),
      JSON.stringify({ changes, issues })
    )
    for (const entry of issues) assert(entry.span.length && text.includes(entry.span))
  }
}

test('a time cue before a group leaves the group and aggregate visible', () => {
  mutate(
    '매번 들어올 때마다 반 이름과 점수를 기록해. 반마다 가장 높은 점수만 보고 싶어.',
    { key: true, groupName: '반', group: true, reduce: 'high' },
    [
      [{ key: false }, 'field:key', 'text'],
      [{ group: false }, 'group', '반'],
      [{ groupName: '학생' }, 'group-key', '반'],
      [{ reduce: 'low' }, 'reduce', 'high'],
      [{ numbers: 0 }, 'field:number', 'number'],
    ]
  )
  assert.deepEqual(evidence('참가할 때마다 점수를 더해 줘', base), [])
})

test('signed and inclusive bounds, connector and polarity are distinct', () => {
  mutate(
    '🪴 온도와 완료 여부를 적고, 완료하지 않은 건 중 -2.5 도 미만 또는 20도 이상인 건이 몇 건인지 알려 줘.',
    {
      flag: '완료',
      polarity: 'no',
      logic: 'or',
      bound: [
        { n: -2.5, op: 'lt' },
        { n: 20, op: 'ge' },
      ],
      reduce: 'count',
    },
    [
      [{ polarity: 'yes' }, 'polarity', 'no'],
      [{ flag: null }, 'field:flag', 'checkbox'],
      [{ logic: 'and' }, 'logic', 'or'],
      [
        {
          bound: [
            { n: -2.5, op: 'le' },
            { n: 20, op: 'ge' },
          ],
        },
        'bound',
        'lt -2.5',
      ],
      [{ bound: [{ n: -2.5, op: 'lt' }] }, 'bound', 'ge 20'],
    ]
  )
})
test('operand count and operation are independent', () => {
  mutate('단가와 수량을 곱한 값의 평균을 봐 줘', { numbers: 2, map: 'mul', reduce: 'mean' }, [
    [{ numbers: 1 }, 'field:pair', 'two numbers'],
    [{ map: 'sub' }, 'map', 'mul'],
    [{ reduce: 'sum' }, 'reduce', 'mean'],
  ])
})
test('amount per event is not a comparison and vice versa', () => {
  mutate('작업할 때마다 2,500원씩 저축해 누적 금액을 보여줘', { numbers: 0, fixed: 2500 }, [
    [{ fixed: 250 }, 'fixed', '2500'],
    [{ fixed: null, bound: [{ op: 'gt', n: 2500 }] }, 'fixed', '2500'],
  ])
  const text = '매번 2만 원 이하인 금액만 합산해'
  mutate(text, { bound: [{ op: 'le', n: 20000 }] }, [[{ bound: [] }, 'bound', 'le 20000']])
  assert.equal(evidence(text, base)[0].span, '2만 원 이하')
})
test('list deduplication and overwrite must be justified individually', () => {
  mutate(
    '코드마다 최신 값만 저장해서 목록을 중복 없이 보여 줘',
    { key: true, reduce: 'distinct', write: 'upsert' },
    [
      [{ reduce: 'raw' }, 'reduce', 'distinct'],
      [{ write: 'append' }, 'write', 'upsert'],
    ]
  )
})
test('a simple contract cannot certify additional constraints', () => {
  for (const [text, code] of [
    ['카메라로 읽어줘', 'external'],
    ['최근 세 건의 이동 평균을 보여줘', 'unsupported'],
    ['출석 여부, 납부 여부를 기록할래', 'unsupported'],
    ['합계가 25점 이상인 그룹만 알려 줘', 'unsupported'],
  ])
    assert(evidence(text, base).some((x) => x.code === code))
})
