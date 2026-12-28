// Parallel program prediction. Only numeric token positions can carry data
// from the prompt. All operations, labels and references are bounded.
import model from './wiring-weights.js'
import { createWiringNetwork } from './wiring-net.js'
import { compileWiring } from './wiring-compiler.js'
import { markProposal } from './schema.js'
import { mentionsMedication, missingCapability } from './capabilities.js'

const network = createWiringNetwork(model)
const aggregate = new Set(['sum', 'mean', 'count', 'max', 'min'])
const comparison = new Set(['ge', 'le', 'gt', 'lt'])
const action = new Set(['append', 'toggle', 'calculate', 'reject'])
const field = new Set(['input', 'param', 'fixed'])
const numeric = /^\d+(?:\.\d+)?$/
const terms = {
  add: '더하기',
  sub: '빼기',
  mul: '곱하기',
  div: '나누기',
  floorDiv: '몫',
  lo: '상한 적용',
  hi: '하한 적용',
  clamp: '범위 제한',
  discount: '할인',
  markup: '가산',
  ge: '이상',
  le: '이하',
  gt: '초과',
  lt: '미만',
  sum: '합계',
  mean: '평균',
  max: '최대',
  min: '최소',
  count: '건수',
  done: '완료',
  toggle: '기록과 완료 전환',
  append: '기록 추가',
  calculate: '즉시 계산',
}
function best(xs, allow = () => true) {
  let id = -1
  for (let i = 0; i < xs.length; i++) if (allow(i) && (id < 0 || xs[i] > xs[id])) id = i
  return id
}
function materialize(p, ops) {
  const seenMetrics = new Set()
  const nodes = [],
    literals = new Set()
  const rows = ops[15] !== 'calculate'
  let results = 0
  for (const [i, raw] of ops.entries()) {
    const op = raw === 'fixed' ? 'param' : raw
    const n = { op, scope: 'scalar', unit: '값', args: [] }
    nodes.push(n)
    if (op === 'none' || action.has(op)) continue
    if (field.has(raw)) {
      n.unit = model.units[best(p.unit[i])]
      if (op === 'input' && rows) n.scope = 'row'
      if (raw === 'fixed') {
        const at = best(
          p.start[i].map((s, j) => s + p.end[i][j]),
          (j) => numeric.test(p.tokens[j]) && !literals.has(j)
        )
        if (at < 0) return null
        literals.add(at)
        n.value = Number(p.tokens[at])
        if (!Number.isFinite(n.value) || n.value > 1e10) return null
        n.at = at
      }
      continue
    }
    if (op === 'done') {
      n.scope = 'row'
      continue
    }
    const metric = aggregate.has(op),
      filter = comparison.has(op)
    const argc = metric ? (op === 'count' ? 0 : 1) : op === 'clamp' ? 3 : 2
    for (let k = 0; k < argc; k++) {
      const j = best(p.args[k][i], (index) => {
        if (index >= i || n.args.includes(index)) return false
        const prev = nodes[index]
        if (prev.op === 'none' || comparison.has(prev.op) || prev.scope === 'group') return false
        if (filter) return prev.scope === (k === 0 ? 'row' : 'scalar')
        if (metric) return prev.scope === 'row'
        return true
      })
      if (j < 0) return null
      n.args.push(j)
    }
    if (metric) {
      n.scope = model.scopes[best(p.scope[i], (j) => ['all', 'group'].includes(model.scopes[j]))]
      const signature = [op, n.scope, ...n.args].join('/')
      if (seenMetrics.has(signature)) return null
      seenMetrics.add(signature)
      results++
    } else {
      if (n.args.some((j) => nodes[j].scope === 'row')) n.scope = 'row'
      if (!rows) results++
    }
  }
  if (nodes.some((n) => n.op === 'done') !== (ops[15] === 'toggle')) return null
  // A program must actually present a result and consume every parameter.
  if (!results || !nodes.some((n) => n.op === 'input' || n.op === 'done')) return null
  if (nodes.some((n, i) => n.op === 'param' && !nodes.some((m) => m.args.includes(i)))) return null
  return nodes
}

// Greedy plus the nearest single-operation edits by log probability cost.
// This search never sees test criteria or any expected output.
export function decodeWiring(p, width = 4) {
  if (!p.tokens.length) return null
  const alternatives = []
  const ops = p.op.map((row, i) => {
    const allowed = (j) => action.has(model.ops[j]) === (i === 15)
    const first = best(row, allowed)
    const second = best(row, (j) => j !== first && allowed(j))
    if (i !== 15) alternatives.push({ i, op: model.ops[second], cost: row[first] - row[second] })
    return model.ops[first]
  })
  const y = p.op[15],
    top = y[model.ops.indexOf(ops[15])]
  const confidence = 1 / y.reduce((z, v) => z + Math.exp(v - top), 0)
  if (ops[15] === 'reject' || confidence < 0.65) return null
  alternatives.sort((a, b) => a.cost - b.cost)
  for (let rank = 0; rank < Math.min(width, 4); rank++) {
    const choice = ops.slice()
    if (rank) {
      const { i, op, cost } = alternatives[rank - 1]
      if (cost > 3) break
      choice[i] = op
    }
    const nodes = materialize(p, choice)
    if (!nodes) continue
    const source = compileWiring(nodes)
    if (source) return { source, nodes, confidence, rank: rank + 1 }
  }
  return null
}

export function inferWiring(text, width = 4) {
  if (
    typeof text !== 'string' ||
    text.length > 270 ||
    // The digit tokenizer has neither signed numbers nor spoken multipliers.
    /[-−]\s*\d|마이너스\s*\d|\d\s*(?:억|만|천|백)(?:원|개|명|장|\s|$)|\d,(?!\d{3}(?!\d))\d/.test(
      text
    ) ||
    !/[가-힣]/.test(text) ||
    mentionsMedication(text) ||
    missingCapability(text) ||
    /비밀번호|카드번호|처방|송금해|결제해|진단|타이머|스톱워치|알람|수정해|삭제해|바꿔 줘|대신|아까|이전 앱|[{}<>;=]|\n/.test(
      text
    )
  )
    return null
  const words = text
    .normalize('NFC')
    .replace(/(?<=\d),(?=\d)/g, '')
    .match(/[가-힣a-zA-Z]+|[0-9]+(?:\.[0-9]+)?/g)
  if (!words || words.length > 48) return null
  return decodeWiring(network(text), width)
}

function propose(text) {
  const prediction = inferWiring(text)
  if (!prediction) return null
  const { nodes, source, confidence } = prediction
  const interpretation = []
  const titles = []
  for (const node of nodes) {
    let name = terms[node.op] ?? node.unit
    if (field.has(node.op) && node.value != null) name += ' ' + node.value
    if (node.scope === 'group') name = '분류별 ' + name
    titles.push(name)
    if (!field.has(node.op) && node.op !== 'none' && node.op !== 'done') {
      const args = node.args.map((j) => titles[j])
      interpretation.push(args.length ? name + ' · ' + args.join(', ') : name)
    }
  }
  return markProposal(
    [{ type: 'program', source }],
    Object.freeze({
      source,
      score: confidence,
      caption: source.split('\n')[0].slice(4),
      isolated: true,
      examples: [],
      features: ['wiring'],
      interpretation,
      graph: nodes,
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
