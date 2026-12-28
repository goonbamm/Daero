// Post-hoc compiler probes. Each graph and every expectation was written by hand
// after reading targeted.json. No predictions, prompt parsing or model scoring.
import assert from 'node:assert/strict'
import { compileWiring } from '../../public/wiring-compiler.js'
import { createMachine } from '../../public/program.js'

const input = (unit) => ({ op: 'input', unit })
const param = (unit, value) => ({ op: 'param', unit, value })
const op = (op, ...args) => ({ op, args })
const all = (name, ...args) => ({ ...op(name, ...args), scope: 'all' })
const history = '입력 기록 · 누르면 삭제'
const report = {
  purpose: '사후 수작업 표현력 점검. 모델 추론이나 모델 점수가 아님.',
  method:
    '각 문제에서 사람이 만든 그래프를 한 번 컴파일하고 같은 머신에서 입력을 변경했다. 행 수정은 항목 번호로 원래 행을 찾아 삭제한 뒤 대체 행을 끝에 추가했다. 행 순서는 바뀔 수 있다. 상수는 수정 가능한 기본값이다.',
  checks:
    'expected는 확인한 화면 출력이고 internal은 머신에서 직접 읽은 중간값이다. 행별 계산은 표에도 표시된다. 예시 결과 일치만 확인한다. 문장 이해, 화면 명칭의 정확성이나 일반화 성능을 검증하지 않는다.',
  cases: [],
}

function probe(id, action, nodes, note, run) {
  const graph = [...nodes, ...Array(15 - nodes.length).fill({ op: 'none' }), op(action)]
  const source = compileWiring(graph)
  assert.ok(source, id)
  const vm = createMachine(source)
  const traces = []
  const fields = nodes.filter((n) => n.op === 'param').map((n) => n.unit)
  const defaults = Object.fromEntries(fields.map((name) => [name, vm.read(name)]))
  report.cases.push({ id, note, graph, defaults, traces })
  let actions = []
  function set(values) {
    for (const [name, value] of Object.entries(values)) assert.ok(vm.set(name, value))
    actions.push({ set: values })
  }
  function add(number, values) {
    set({ 항목: String(number), ...values })
    assert.ok(vm.press('추가'))
    actions.push({ press: '추가' })
  }
  function replace(number, values) {
    const index = vm.view
      .find((v) => v.label === history)
      .value.findIndex(([key]) => key === String(number))
    assert.ok(index >= 0)
    assert.ok(vm.press(history, index))
    actions.push({ press: history, index })
    add(number, values)
  }
  function check(expected, internalExpected = {}, missing) {
    const outputs = Object.fromEntries(
      vm.view
        .filter((v) => ['show', 'table', 'list'].includes(v.kind))
        .map((v) => [v.label, v.value])
    )
    for (const [key, value] of Object.entries(expected)) assert.deepEqual(outputs[key], value, id)
    const internal = {}
    for (const [key, value] of Object.entries(internalExpected)) {
      internal[key] = vm.read(key)
      assert.deepEqual(internal[key], value, id)
    }
    assert.ok(!vm.view.some((v) => v.kind === 'alert' && v.enabled))
    traces.push({ actions, expected, outputs, internal, missing })
    actions = []
  }
  run({ set, add, replace, check })
}

probe(
  'T01',
  'append',
  [input('분'), param('상한', 40), op('lo', 0, 1), all('sum', 2), all('mean', 2)],
  '하루 한 행으로 0분인 날도 직접 추가한다. 누락한 날은 자동으로 채우지 않는다.',
  ({ add, replace, check }) => {
    ;[20, 40, 80, 0].forEach((분, i) => add(i + 1, { 분 }))
    check({ 합계: 100, 평균: 25 }, { _v2: [20, 40, 40, 0] })
    replace(4, { 분: 12 })
    check({ 합계: 112, 평균: 28 }, { _v2: [20, 40, 40, 12] })
  }
)

probe(
  'T02',
  'append',
  [input('점수'), param('기준', 85), op('ge', 0, 1), all('count'), all('max', 0)],
  '부분 구현. 이상 조건과 최고점은 계산한다. 빈 집합의 최대를 0으로 표시한다. 건수 0과 빈 표는 요청한 탈락 문구가 아니다.',
  ({ add, replace, check }) => {
    ;[84, 85, 93, 79].forEach((점수, i) => add(i + 1, { 점수 }))
    check({ 건수: 2, 최대: 93 })
    replace(3, { 점수: 82 })
    check({ 건수: 1, 최대: 85 })
    replace(2, { 점수: 83 })
    check(
      { 건수: 0, '선택한 기록': [] },
      {},
      '진출자가 없다는 안내가 없다. 최대 0은 정답으로 인정하지 않는다.'
    )
  }
)

probe(
  'T03',
  'append',
  [input('거리'), input('거리'), op('mul', 0, 1), all('min', 2)],
  '거리와 거리2를 가로와 세로(cm)로 해석해야 한다. 최소에는 넓이 단위 cm²가 표시되지 않는다.',
  ({ add, replace, check }) => {
    add(1, { 거리: 90, 거리2: 180 })
    add(2, { 거리: 110, 거리2: 130 })
    add(3, { 거리: 120, 거리2: 125 })
    check({ 최소: 14300 }, { _v2: [16200, 14300, 15000] })
    replace(1, { 거리: 90, 거리2: 150 })
    check({ 최소: 13500 }, { _v2: [14300, 15000, 13500] })
  }
)

probe(
  'T04',
  'calculate',
  [input('총액'), input('할인율'), input('인원'), op('discount', 0, 1), op('div', 3, 2)],
  '할인율은 퍼센트 수치로 넣는다. 할인 후 총액은 내부에서 계산되고 한 사람당 금액이 표시된다.',
  ({ set, check }) => {
    set({ 총액: 84000, 할인율: 15, 인원: 4 })
    check({ '한 사람당': 17850 }, { _v3: 71400 })
    set({ 할인율: 20, 인원: 5 })
    check({ '한 사람당': 13440 }, { _v3: 67200 })
  }
)

probe(
  'T05',
  'append',
  [input('금액'), param('하한', 500), op('hi', 0, 1), { ...op('sum', 2), scope: 'group' }],
  '친구 이름을 분류에 입력해야 한다. 금액은 건별 원래 수고비다.',
  ({ add, replace, check }) => {
    add(1, { 분류: '민지', 금액: 200 })
    add(2, { 분류: '준호', 금액: 800 })
    add(3, { 분류: '민지', 금액: 900 })
    add(4, { 분류: '준호', 금액: 300 })
    check(
      {
        '분류별 집계': [
          ['민지', 1400],
          ['준호', 1300],
        ],
      },
      { _v2: [500, 800, 900, 500] }
    )
    replace(4, { 분류: '민지', 금액: 300 })
    check(
      {
        '분류별 집계': [
          ['민지', 1900],
          ['준호', 800],
        ],
      },
      { _v2: [500, 800, 900, 500] }
    )
  }
)

probe(
  'T06',
  'append',
  [input('무게'), input('무게'), op('sub', 0, 1), all('mean', 2)],
  '무게는 총무게, 무게2는 빈 바구니 무게로 해석해야 한다. 단위 g는 표시되지 않는다.',
  ({ add, replace, check }) => {
    add(1, { 무게: 840, 무게2: 140 })
    add(2, { 무게: 730, 무게2: 130 })
    add(3, { 무게: 670, 무게2: 170 })
    check({ 평균: 600 }, { _v2: [700, 600, 500] })
    replace(1, { 무게: 840, 무게2: 200 })
    check({ 평균: 580 }, { _v2: [600, 500, 640] })
  }
)

probe(
  'T07',
  'append',
  [input('금액'), param('기준', 10000), op('gt', 0, 1), all('count')],
  '이번 달 식사만 한 끼씩 입력한다고 가정한다. 날짜 필터는 없으며 10,000원 경계와 중복 금액을 확인했다.',
  ({ add, replace, check }) => {
    ;[9500, 10000, 10500, 10500, 8000].forEach((금액, i) => add(i + 1, { 금액 }))
    check({ 건수: 2 })
    replace(2, { 금액: 10001 })
    check({ 건수: 3 })
  }
)

probe(
  'T08',
  'calculate',
  [input('단가'), input('예산'), param('가산율', 10), op('markup', 0, 2), op('floorDiv', 1, 3)],
  '가산율을 부가세율로 사용한다. 세금 포함 단가는 내부값이다. 예산과 결제액이 같은 경우를 확인했다.',
  ({ set, check }) => {
    set({ 단가: 5000, 예산: 30000 })
    check({ '최대 수량': 5 }, { _v3: 5500 })
    set({ 예산: 33000 })
    check({ '최대 수량': 6 }, { _v3: 5500 })
  }
)

console.log(JSON.stringify(report, null, 2))
