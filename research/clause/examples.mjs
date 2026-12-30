import { predict } from './predict.mjs'
import { build } from '../compact/compiler.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const cases = [
  [
    '모임 정산',
    '식비와 대관비를 합쳐 지원금을 빼고 인원수로 나눠 줘. 19500원 이상이면 경고해 줘.',
    ['식사', '대관', '지원금', '인원'],
    [
      [90000, 30000, 10000, 5, 22000, true],
      [90000, 30000, 22500, 5, 19500, true],
      [90000, 30000, 30000, 5, 18000, false],
      [10, 20, 40, 3, 0, false],
      [10, 20, 4, 0, 0, false],
    ],
  ],
  [
    '인쇄 견적',
    '책 단가에 권수를 곱하고 제본비를 한 번 더해 줘. 83400원 초과면 경고해 줘.',
    ['권수', '단가', '제본비'],
    [
      [20, 4200, 5000, 89000, true],
      [20, 4000, 3400, 83400, false],
      [10, 3000, 1200, 31200, false],
    ],
  ],
  [
    '온도 차',
    '최고 온도와 최저 온도의 차이를 절댓값으로 구해 줘. 13도 초과일 때 경고해 줘.',
    ['최고', '최저'],
    [
      [28, 9, 19, true],
      [24, 11, 13, false],
      [10, 17, 7, false],
    ],
  ],
  [
    '인쇄 견적',
    '책 한 권당 단가에 권수를 곱하고 제본비는 전체에 한 번만 붙여 줘. 83400원 초과인 경우에만 경고해 줘.',
    ['권수', '단가', '제본비'],
    [
      [20, 4200, 5000, 89000, true],
      [20, 4000, 3400, 83400, false],
      [10, 3000, 1200, 31200, false],
    ],
  ],
  [
    '모임 정산',
    '식사 비용과 장소 대관비를 합쳐 지원금을 빼고 참석 인원끼리 똑같이 나누려 해. 지원금이 남으면 부담은 0원이야. 19500원 이상이면 경고해 줘.',
    ['식사', '대관', '지원금', '인원'],
    [
      [90000, 30000, 10000, 5, 22000, true],
      [90000, 30000, 22500, 5, 19500, true],
      [90000, 30000, 30000, 5, 18000, false],
      [10, 20, 40, 3, 0, false],
      [10, 20, 4, 0, 0, false],
    ],
  ],
]
const examples = []
for (const [i, [name, text, keys, rows]] of cases.entries()) {
  const p = predict(text)
  const tests = rows.map((row) => ({
    inputs: Object.fromEntries(keys.map((k, j) => [k, row[j]])),
    expected: row.at(-2),
    alert: row.at(-1),
  }))
  try {
    const { machine: m } = build(p.src)
    assert.equal(p.src.split('\n')[0], 'app ' + name)
    for (const t of tests) {
      for (const [k, v] of Object.entries(t.inputs)) assert(m.set(k, v))
      assert.deepEqual(
        m.view.filter((v) => v.kind === 'show').map((v) => v.value),
        [t.expected]
      )
      assert.deepEqual(
        m.view.filter((v) => v.kind === 'alert').map((v) => v.enabled),
        [t.alert]
      )
    }
    examples.push({
      ...p,
      id: 'dev' + i,
      development: true,
      tests,
      note:
        '학습 유형을 변형한 개발 예시입니다. 계산과 경고를 ' + tests.length + '회 확인했습니다.',
    })
    console.log(i, 'verified')
  } catch (e) {
    console.log(i, 'failed', p.src, e.message.slice(0, 90))
  }
}
examples.sort((a, b) => b.tests[0].expected - a.tests[0].expected)
writeFileSync('examples.json', JSON.stringify(examples, null, 2))
assert(examples.length)
