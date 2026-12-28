// Parallel graph prediction. The compiler sees only typed features and
// numeric defaults. Text never reaches the VM as an identifier or expression.
import { createGraphNetwork } from './graph-net.js'
import model from './graph-weights.js'
import { rows } from './graph-rows.js'
import { events } from './graph-events.js'
import { formula } from './graph-formula.js'
import { markProposal } from './schema.js'
import { missingCapability, mentionsMedication } from './capabilities.js'

const network = createGraphNetwork(model)
const vocab = {
  rows: [
    'rows name value group units extra date done',
    'unique pending lower upper within',
    'count sum mean min max delta balance progress groupBy asc desc product plus minus',
    'append toggle pick draw shuffle',
  ],
  counter: [
    'counter opponent history roster phase',
    'nonnegative cap victory leadTwo',
    'balance progress period turn gap winner total',
    'increase decrease scoreOther variable reset undo',
  ],
  formula: [
    'formula price quantity rate people funds extra',
    'whole',
    'product plus minus balance discount markup share capacity remainder',
    'recalculate',
  ],
}
const order = ['state', 'condition', 'calculation', 'action']
const groups = Object.fromEntries(
  Object.entries(vocab).map(([family, sets]) => [family, sets.map((set) => set.split(' '))])
)
const firstAction = { counter: 'increase', rows: 'append', formula: 'recalculate' }
const compilers = { counter: events, rows, formula }
const names = {
  state: '상태',
  condition: '조건',
  calculation: '계산',
  action: '행동',
  rows: '기록',
  name: '항목',
  value: '값',
  group: '분류',
  units: '수량',
  extra: '추가값',
  date: '날짜',
  done: '완료 여부',
  counter: '현재 값',
  opponent: '상대 점수',
  history: '변경 내역',
  roster: '명단',
  phase: '반복 단계',
  formula: '금액',
  price: '가격',
  quantity: '수량',
  rate: '비율',
  people: '인원',
  funds: '예산',
  unique: '중복 방지',
  pending: '미완료만',
  lower: '하한 이상',
  upper: '상한 이하',
  within: '예산 초과 방지',
  nonnegative: '음수 방지',
  cap: '목표 초과 방지',
  victory: '목표 도달 시 종료',
  leadTwo: '두 점 차',
  whole: '정수 단위',
  count: '개수',
  sum: '합계',
  mean: '평균',
  min: '최소',
  max: '최대',
  delta: '직전과 차이',
  balance: '남은 양',
  progress: '진행률',
  groupBy: '분류별 집계',
  asc: '오름차순',
  desc: '내림차순',
  product: '수량 곱하기',
  plus: '추가액 합산',
  minus: '차감',
  period: '주기',
  turn: '교대',
  gap: '점수 차이',
  winner: '승자',
  total: '총점',
  discount: '할인',
  markup: '비율 가산',
  share: '균등 분담',
  capacity: '최대 수량',
  remainder: '나머지',
  append: '추가',
  toggle: '완료 전환',
  pick: '추첨',
  draw: '중복 없이 추첨',
  shuffle: '섞기',
  increase: '증가',
  decrease: '감소',
  scoreOther: '상대 득점',
  variable: '변경량 입력',
  reset: '다시 시작',
  undo: '실행 취소',
  recalculate: '다시 계산',
}

export function compileGraph(graph) {
  const family = Object.keys(groups).find((k) => graph.state.includes(k))
  return family ? compilers[family](graph) : null
}

export function inferGraph(text) {
  if (typeof text !== 'string' || text.length > 270 || !/[가-힣]/.test(text)) return null
  const { scores, numbers, pointerScores } = network(text)
  const strength = (k) => Math.min(scores[k], scores[firstAction[k]])
  const [family] = Object.keys(groups).sort((a, b) => strength(b) - strength(a))
  if (!(strength(family) >= 0.72)) return null
  const graph = { numbers: {} }
  for (const [i, keys] of groups[family].entries()) {
    graph[order[i]] = keys.filter((k) => scores[k] >= 0.5)
  }
  for (const [k, n] of Object.entries(numbers))
    if (pointerScores[k] >= 0.55 && Number.isFinite(n) && n <= 1e10) graph.numbers[k] = n
  const resolve = (part, options) => {
    const sorted = options
      .filter((k) => graph[part].includes(k))
      .sort((a, b) => scores[b] - scores[a])
    graph[part] = graph[part].filter((k) => !sorted.slice(1).includes(k))
  }
  resolve('calculation', ['plus', 'minus'])
  resolve('calculation', ['asc', 'desc'])
  resolve('calculation', ['discount', 'markup'])
  resolve('calculation', ['share', 'capacity'])
  resolve('action', ['draw', 'pick', 'shuffle'])
  resolve('state', ['opponent', 'roster', 'phase'])
  if (
    family === 'rows' &&
    graph.state.length === 1 &&
    !graph.calculation.length &&
    graph.action.length === 1
  )
    return null
  if (family === 'formula' && !graph.calculation.length) return null
  const source = compileGraph(graph)
  if (!source) return null
  const selected = order.flatMap((part) => graph[part])
  const confidence = selected.reduce((a, key) => a + scores[key], 0) / selected.length
  return { graph, source, confidence, family }
}

function propose(text) {
  if (
    typeof text !== 'string' ||
    text.length > 270 ||
    mentionsMedication(text) ||
    missingCapability(text) ||
    /비밀번호|카드번호|처방|송금해|결제해|진단|타이머|스톱워치|알람|수정해|삭제해|바꿔 줘|대신|아까|이전 앱|[{}<>;=]|\n/.test(
      text
    )
  )
    return null
  const prediction = inferGraph(text)
  if (!prediction) return null
  const { graph, source, confidence } = prediction
  const interpretation = order
    .filter((part) => graph[part].length)
    .map((part) => names[part] + ' · ' + graph[part].map((k) => names[k]).join(', '))
  return markProposal(
    [{ type: 'program', source }],
    Object.freeze({
      source,
      score: confidence,
      caption: source.split('\n')[0].slice(4),
      isolated: true,
      examples: [],
      features: ['decomposition'],
      interpretation,
      graph,
    })
  )
}

// Preserve recipe priority. Use one forward pass for a preview followed by
// an unchanged commit. No cache of earlier goals or of rendered input data.
export function withTransformer(book) {
  let recipes = false
  const drafts = new WeakMap()
  for (const s of [
    '금액 1000원 이상 평균',
    '팀별로 점수를 기록하고 높은 순으로 평균을 비교하고 싶어',
    '시합 중에 우리랑 상대가 몇 점인지 세고 누가 앞서는지 확인하고 싶어',
  ])
    network(s)
  const scratch = Object.freeze([])
  book.interimPlanner('금액을 기록하고 평균을 보고 싶어', scratch)
  book.planner('금액을 기록하고 평균을 보고 싶어', scratch)
  function run(text, base, preview) {
    const prior = preview ? book.interimPlanner : book.planner
    if (recipes) return prior(text, base)
    const slot = base && Object.isFrozen(base) ? base : null
    const draft = slot && !preview ? drafts.get(slot) : null
    if (slot) drafts.delete(slot)
    const result = draft?.text === text && draft ? draft.result : propose(text)
    if (preview && slot) drafts.set(slot, { text, result })
    return result ?? prior(text, base)
  }
  return {
    ...book,
    planner: (text, base) => run(text, base, false),
    interimPlanner: (text, base) => run(text, base, true),
    disableForRecipes(flag) {
      recipes = flag
    },
  }
}
