// First-response review specific to the sealed prompts and archived apps.
// Refuse to apply the human-readable judgments to a changed candidate.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createMachine } from '../../public/program.js'

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const sha = (s) => createHash('sha256').update(s).digest('hex')
const [meta, ...runs] = read('open-runs.jsonl').trim().split('\n').map(JSON.parse)
const raw = read('open.json')
const goals = JSON.parse(raw)
const first = runs.filter((r) => r.j < 3)
const fingerprint = sha(
  JSON.stringify(
    first.map(({ id, arm, j, source, declined, tools, route, screen, message }) => [
      id,
      arm,
      j,
      source,
      declined,
      tools,
      route,
      screen,
      message,
    ])
  )
)
assert.equal(sha(raw), '6ba7c54a7b37d5a9ca23f126a6eae4b43eb3bed9c3a007c3dffecf5017a0fc36')
assert.equal(meta.goals, sha(raw))
assert.equal(fingerprint, '139f6b97960f225e7267906519932027077ae46e1dc1517850f70792f6b6ff44')
assert.deepEqual(meta.arms, ['baseline', 'graph', 'wiring'])
assert.equal(first.length, 3 * goals.length)
assert.equal(runs.length, 6 * goals.length)

// Each row is baseline, graph, wiring. null means no submission.
const schedule = '일정의 시작 시각을 입력받지만 기상·출발 시각을 역산하지 않는다.'
const reading =
  '예약 시작 시각을 직접 입력해야 한다. 종료 시각과 작품별 길이로 일정을 역산하지 않는다.'
const knitting = '저축액과 잔액을 표시하며 실 색상과 길이 순서를 저장할 수 없다.'
const seeds = '측정값의 변화를 요약한다. 좌표나 이웃 칸을 판정하는 규칙이 없다.'
const missing = {
  K01: [
    '옷별로 숫자의 최댓값을 구한다. 색과 코스별 허용 온도의 최솟값이 없다.',
    '같은 이름의 등록을 막고 전체 최댓값을 표시한다. 색과 코스로 묶지 않는다.',
    '분류별로 최댓값을 구한다. 40도와 60도가 한 묶음이면 허용 온도 40도를 넘긴다.',
  ],
  K02: [
    '목표 금액과 저축 내역을 관리해 뜨개 순서를 알 수 없다.',
    '두 단계만 번갈아 표시한다. 겉뜨기·안뜨기·무늬뜨기를 모두 표현할 수 없다.',
    '단가에 비율을 가산한 차액을 구한다. 단수나 반복 순서가 없다.',
  ],
  K03: [
    '친구 이름별 횟수를 센다. 대여 수량과 반납 수량을 기록하지 못한다.',
    '항목과 분류를 세지만 일부 반납 시 수량 변화를 표현하지 못한다.',
    '금액과 수량을 곱하고 분류별 건수를 센다. 대여 잔량과 집에 남은 수량이 없다.',
  ],
  K04: [
    '밥값과 택시비의 합만 보여 준다. 누가 택시를 탔는지 바꿀 수 없다.',
    '항목과 값만 남긴다. 결제자와 이용자 사이의 차액을 구하지 않는다.',
    '기준 금액 이상인 지출 건수를 센다. 지출별 분담자와 송금액이 없다.',
  ],
  K05: [null, '완료 여부를 바꿀 수 있지만 단어의 뜻을 별도로 저장하고 공개할 수 없다.', null],
  K06: [
    '판별 점수를 오름차순으로 나열한다. 개인별 누적 점수와 공동 선두가 없다.',
    '두 명의 점수만 센다. 세 사람의 판별 점수와 과거 판 수정이 없다.',
    '기준 이상인 점수의 건수를 센다. 개인별 누적 점수와 선두를 구하지 않는다.',
  ],
  K07: [schedule, schedule, '분 단위 기록의 건수를 센다. 날짜 경계를 넘는 시각 계산이 없다.'],
  K08: [
    '날짜와 참여자를 기록하지만 참석자별 선호 영화의 교집합을 구하지 않는다.',
    '항목과 두 숫자를 기록한다. 영화별로 투표한 참석자를 구분하지 않는다.',
    '총액을 인원수로 나눈다. 참석자별 영화 선택이나 공동 최다 득표작이 없다.',
  ],
  C01: [reading, '숫자 기록을 추가·삭제한다. 정리 시간과 작품별 시작 시각이 없다.', reading],
  C02: [
    null,
    '분류별로 건수를 센다. 중복 단어와 첫 글자가 맞지 않는 단어를 모두 받는다.',
    '횟수와 하한을 계산한다. 중복이나 앞말의 끝 글자를 검사하지 않는다.',
  ],
  C03: [null, null, null],
  C04: [knitting, '알림 간격이 하나뿐이다. 길이가 서로 다른 색의 순서를 지정할 수 없다.', knitting],
  C05: [
    '전체 수량과 상자당 용량으로 상자 수를 구한다. 소비기한과 봉지별 배분이 없다.',
    '날짜를 받아도 수량 내림차순으로 나열한다. 먹는 날과 필요한 개수로 배분하지 않는다.',
    '분류별로 단가와 수량의 곱을 합산한다. 소비기한을 반영할 수 없다.',
  ],
  C06: [
    '참여자 간 비용을 정산한다. 가능 시간대 입력이 없다.',
    '기록한 값의 완료 여부를 바꾼다. 여러 시간대의 교집합이 없다.',
    '시간 기록의 건수를 센다. 전원이 가능한 연속 구간을 구하지 않는다.',
  ],
  C07: [seeds, '이름과 교대 간격으로 순번을 구한다. 돌이나 모종의 위치를 지정하지 못한다.', seeds],
  C08: [
    '이름을 순서대로 호출한다. 뜻을 공개하고 오답을 복습할 수 없다.',
    '완료 표시를 바꾸는 목록에 단어와 뜻을 따로 저장할 수 없다.',
    '항목과 금액을 기록해 건수를 센다. 뜻 공개와 오답 복습이 없다.',
  ],
}
function probe({ id, arm, source }) {
  if (!source) return null
  const vm = createMachine(source)
  const get = (k) => vm.view.find((x) => x.label === k).value
  const set = (inputs) => {
    for (const [name, value] of Object.entries(inputs)) assert(vm.set(name, value))
  }
  function add(inputs) {
    set(inputs)
    assert(vm.press('추가'))
  }
  if (id === 'K01' && arm === 2) {
    // Supply the missing compound key by hand, and disable the unintended cutoff.
    set({ 기준: 100 })
    const trace = []
    for (const [항목, 값] of [
      ['흰 셔츠', 40],
      ['수건', 60],
    ]) {
      add({ 항목, 분류: '흰옷 표준', 값 })
      trace.push({ 항목, 값, expected: 40, observed: get('분류별 집계')[0][1] })
    }
    assert.deepEqual(
      trace.map((x) => x.observed),
      [40, 60]
    )
    return { setup: '색과 코스를 직접 한 분류로 묶고 기준을 100으로 높였다.', trace }
  }
  if (id === 'K02' && arm === 1) {
    const setup = { 목표: 10, 첫단계: '겉뜨기', 둘째단계: '안뜨기', 첫단계길이: 2, 둘째단계길이: 1 }
    set(setup)
    const trace = []
    for (let row = 1; row <= 7; row++) {
      add({})
      if (row === 6 || row === 7)
        trace.push({
          row,
          remaining: get('목표까지'),
          expected: row === 6 ? '안뜨기' : '무늬뜨기',
          observed: get('현재 단계'),
        })
    }
    assert.deepEqual(
      trace.map((x) => x.observed),
      ['겉뜨기', '겉뜨기']
    )
    return { setup, trace }
  }
  if (id === 'K06' && (arm === 0 || arm === 2)) {
    const trace = []
    for (const points of [
      [8, 5, 4],
      [3, 6, 5],
    ]) {
      for (const [i, name] of ['수아', '준', '현'].entries())
        add({ [arm === 0 ? '사람' : '항목']: name, 점수: points[i] })
      trace.push({
        points,
        expectedLeaders: trace.length ? ['수아', '준'] : ['수아'],
        observed: get(arm === 0 ? '비교 순위 · 점수 오름차순' : '선택한 기록'),
      })
    }
    assert.equal(trace[1].observed.length, 6)
    return { trace }
  }
  if (id === 'C02') {
    const trace = []
    for (const 항목 of ['기차', '차고', '고기', '기차', '차표']) {
      add(arm === 1 ? { 항목, 분류: '단어' } : { 항목 })
      trace.push({
        항목,
        expected: Math.min(3, trace.length + 1),
        observed: get('입력 기록 · 누르면 삭제').length,
      })
    }
    assert.deepEqual(
      trace.map((x) => x.observed),
      [1, 2, 3, 4, 5]
    )
    return { trace }
  }
  return null
}
const result = goals.map(({ id }) => {
  const programs = meta.arms.map((arm, i) => {
    const r = first.find((r) => r.id === id && r.arm === i)
    assert(r)
    const note = missing[id][i]
    assert.equal(r.declined, note === null)
    return {
      arm,
      j: r.j,
      route: r.route,
      declined: r.declined,
      pass: false,
      reason: note ?? '요청을 해석하지 못했다는 안내가 나와 앱을 생성하지 않았다.',
      probe: probe(r),
    }
  })
  return { id, programs }
})
const passed = Object.fromEntries(
  meta.arms.map((arm, i) => [arm, result.filter((x) => x.programs[i].pass).map((x) => x.id)])
)
console.log(
  JSON.stringify(
    {
      scope:
        'Manual review of the sealed first submissions. VM counterexamples for selected partial programs. The fixed labels do not score new systems.',
      fingerprint,
      passed,
      result,
    },
    null,
    2
  )
)
