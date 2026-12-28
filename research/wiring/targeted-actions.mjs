// Review of the frozen first submissions. The manual judgments apply only to
// these source, tool and decline records. Do not reuse them for new builds.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createMachine } from '../../public/program.js'

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const hash = (value) => createHash('sha256').update(value).digest('hex')
const [metadata, ...runs] = read('targeted-runs.jsonl').trim().split('\n').map(JSON.parse)
const goals = JSON.parse(read('targeted.json'))
const { arms } = metadata
assert.deepEqual(arms, ['baseline', 'graph', 'wiring'])
assert.equal(metadata.goals, hash(read('targeted.json')))
assert.equal(goals.length, 8)
assert.equal(runs.length, 6 * goals.length)
for (const [index, row] of runs.entries()) {
  const n = Math.floor(index / 6)
  assert.equal(row.id, goals[n].id)
  assert.equal(row.j, index % 6)
  assert.equal(row.arm, (n + Math.min(row.j, 5 - row.j)) % 3)
}
const first = runs
  .filter((row) => row.j < 3)
  .sort((a, b) => a.id.localeCompare(b.id) || a.arm - b.arm)
const fingerprint = first.map(({ id, arm, route, declined, source, tools }) => [
  id,
  arm,
  route,
  declined,
  source,
  tools,
])
const firstHash = hash(JSON.stringify(fingerprint))
assert.equal(
  firstHash,
  'f8464c533a3f8f080cb797a70f9206ba49f082ed8fc10a304e2d21f08b2f1c43',
  'The recorded proposals changed. Review every first submission before scoring again.'
)
const unavailable = '질문을 해석하지 못해 실행할 앱을 제시하지 않았다.'
const noMinimum =
  '직사각형 한 장의 넓이만 계산한다. 여러 장의 면적을 보존하고 최솟값을 찾는 연산이 없다.'
const failures = {
  T01: [
    '분을 시간으로 환산해 입력해도 하루 40분 제한 없이 전체를 평균 낸다.',
    '분류별 원래 값의 평균을 낸다. 하루 80분이 40분으로 제한되지 않는다.',
    null,
  ],
  T02: [
    '85점 기준이 없어 탈락자만 남아도 84점을 표시한다.',
    '85점 미만을 제외하지 않아 전원 탈락 시에도 최대 84점이다.',
    '85점 미만만 선택해 첫 결과부터 93점 대신 84점이다. 전원 탈락 안내도 없다.',
  ],
  T03: [
    noMinimum,
    '값 하나를 입력받아 추첨하거나 분류별 개수를 센다. 가로와 세로를 곱하거나 최솟값을 구하지 않는다.',
    noMinimum,
  ],
  T04: [
    '날짜별 완료 목록이다. 할인율 입력과 인원별 분담 계산이 없다.',
    '할인된 금액은 맞지만 인원수를 바꾸거나 각자의 몫을 볼 수 없다.',
    '단가 할인 후 분류별 합계와 건수만 표시한다. 인원수로 나눌 수 없다.',
  ],
  T05: [unavailable, unavailable, unavailable],
  T06: [
    '전체 무게와 빈 무게를 따로 평균 낸다. 딸기의 순무게를 구하려면 직접 빼야 한다.',
    '시작값에 일정한 양을 더한다. 바구니별 두 무게와 순무게 평균이 없다.',
    '무게 입력이 하나라 빈 무게를 차감할 수 없다. 담은 무게만 넣으면 600g 대신 약 746.67g이다.',
  ],
  T07: [null, '전체 합계를 목표로 나눈 달성률이다. 만 원 초과 횟수를 표시하지 않는다.', null],
  T08: [
    unavailable,
    '세금 포함 단가는 구하지만 예산 입력과 구매 가능한 정수 수량 계산이 없다.',
    '세금 포함 단가에 예산을 곱한다. 예산 3만 원에서 최대 5장 대신 165000000을 표시한다.',
  ],
}

function inspect(row) {
  const { id, arm, route, declined, source } = row
  const direct = arm === 2 && /^Wiring Transformer/.test(route)
  const fallback = arm === 2 && !declined && !direct
  const reason = failures[id][arm]
  assert.equal(declined, reason === unavailable)
  const trace = []
  const extraRequired = []
  const caution = []
  let verified = false
  if (!declined) {
    assert.ok(source)
    const vm = createMachine(source)
    const get = (k) => vm.view.find((v) => v.label === k)?.value
    const set = (inputs) => {
      for (const [k, v] of Object.entries(inputs)) assert.ok(vm.set(k, v), k)
    }
    const press = (k, i = 0) => assert.ok(vm.press(k, i), k)
    const add = (inputs) => {
      set(inputs)
      press('추가')
    }
    const remove = (i) => press('입력 기록 · 누르면 삭제', i)
    if (id === 'T01') {
      const log = (minutes, group = '독서 모임') =>
        add(
          arm === 0
            ? { 소요_시간: minutes / 60 }
            : { 분류: group, [arm === 1 ? '값' : '분']: minutes }
        )
      const mean = () => (arm === 0 ? get('평균 소요 시간') * 60 : get('분류별 집계')[0][1])
      const check = (minutes, expected) => {
        const actual = mean()
        assert.ok(
          Math.abs(actual - (direct ? expected : minutes.reduce((s, v) => s + v, 0) / 4)) < 1e-7
        )
        trace.push({
          minutes,
          group: arm ? '독서 모임' : null,
          expected,
          actual,
          ...(direct ? { projected: get('선택한 기록').map((r) => r.at(-1)) } : {}),
        })
      }
      for (const v of [20, 40, 80, 0]) log(v)
      check([20, 40, 80, 0], 25)
      remove(3)
      log(12)
      check([20, 40, 80, 12], 28)
      if (direct) {
        assert.equal(get('상한'), 40)
        assert.equal(get('기준'), 0)
        assert.deepEqual(trace[0].projected, [20, 40, 40, 0])
        assert.deepEqual(trace[1].projected, [20, 40, 40, 12])
        extraRequired.push('분류')
        caution.push(
          '모든 날짜에 같은 분류인 독서 모임을 입력했다. 상한 40과 기준 0은 기본값이다. 마지막 기록은 삭제 후 다시 추가했다. 분류가 다르면 전체 평균 대신 분류별 평균만 보인다.'
        )
        verified = true
        remove(3)
        assert.equal(get('분류'), '독서 모임')
        set({ 분류: '' })
        assert.equal(vm.press('추가'), false)
        log(12, '다른 분류')
        const groups = get('분류별 집계')
        assert.equal(groups.length, 2)
        trace.push({ sensitivity: '다른 분류로 입력한 마지막 날', groups })
      }
    } else if (id === 'T02') {
      const key = arm === 1 ? '값' : '점수'
      const observe = (values, expected) => {
        vm.reset()
        values.forEach((v, i) => add(arm === 1 ? { 항목: String(i + 1), [key]: v } : { [key]: v }))
        const actual = get(arm ? '최대' : '최대 점수')
        trace.push({ values, expected, actual })
      }
      observe([84, 85, 93, 79], 93)
      observe([84, 85, 82, 79], 85)
      observe([84, 83, 82, 79], '본선 진출자 없음')
      assert.equal(trace[2].actual, 84)
    } else if (id === 'T03' && arm !== 1) {
      for (const h of [180, 150]) {
        const dims = [
          [90, h],
          [110, 130],
          [120, 125],
        ]
        const areas = dims.map(([가로_cm, 세로_cm]) => {
          set({ 가로_cm, 세로_cm })
          return get('면적_cm²')
        })
        trace.push({
          dims,
          areas,
          expectedMinimum: Math.min(...areas),
          displayedAfterLast: areas.at(-1),
        })
      }
    } else if (id === 'T04' && arm) {
      if (direct) add({ 분류: '친구', 단가: 84000 })
      for (const [할인율, people, expected] of [
        [15, 4, 17850],
        [20, 5, 13440],
      ]) {
        set(arm === 1 ? { 가격: 84000, 할인율 } : { 할인율 })
        const discounted = direct ? get('분류별 집계')[0][1] : get('계산 금액')
        assert.equal(discounted, expected * people)
        trace.push({
          total: 84000,
          rate: 할인율,
          people,
          discounted,
          expectedShare: expected,
          hasPeopleInput: false,
        })
      }
    } else if (id === 'T06' && direct) {
      for (const 무게 of [840, 730, 670]) add({ 무게 })
      trace.push({
        gross: [840, 730, 670],
        expected: 600,
        actual: get('평균'),
        canChangeTare: false,
      })
    } else if (id === 'T07' && arm !== 1) {
      const inputs = [9500, 10000, 10500, 10500, 8000]
      assert.equal(get('초과_금액'), 10000)
      for (const 입력_금액 of inputs) {
        set({ 입력_금액 })
        press('기록')
      }
      trace.push({ inputs: [...inputs], expected: 2, actual: get('건수') })
      assert.equal(get('건수'), 2)
      press('전체 기록', 1)
      inputs[1] = 10001
      set({ 입력_금액: 10001 })
      press('수정 저장')
      assert.equal(get('건수'), 3)
      trace.push({ inputs, expected: 3, actual: get('건수') })
      verified = true
    } else if (id === 'T08' && arm) {
      assert.equal(get('가산율'), 10)
      for (const [예산, expected] of [
        [30000, 5],
        [33000, 6],
      ]) {
        set(direct ? { 단가: 5000, 예산 } : { 가격: 5000 })
        const actual = get(direct ? '곱한 값' : '계산 금액')
        assert.equal(actual, direct ? 5500 * 예산 : 5500)
        trace.push({ price: 5000, budget: 예산, expected, actual, budgetEditable: direct })
      }
    }
  }
  assert.equal(verified, !reason)
  return {
    id,
    arm: arms[arm],
    route,
    direct,
    fallback,
    pass: verified,
    withoutExtraRequired: verified && !extraRequired.length,
    extraRequired,
    caution,
    reasons: reason ? [reason] : [],
    trace,
  }
}
const results = first.map(inspect)
const summary = arms.map((arm) => {
  const all = results.filter((r) => r.arm === arm)
  const passed = all.filter((r) => r.pass)
  return {
    arm,
    total: all.length,
    passed: passed.map((r) => r.id),
    withoutExtraRequired: passed.filter((r) => r.withoutExtraRequired).map((r) => r.id),
    directWiring: passed.filter((r) => r.direct).map((r) => r.id),
    wiringFallback: passed.filter((r) => r.fallback).map((r) => r.id),
  }
})
console.log(JSON.stringify({ firstHash, summary, results }, null, 2))
