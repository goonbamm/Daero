// One encoder and 16 parallel queries. Slot order is topological. All pointer
// heads address earlier slots, except the separate literal-span pointers.
import weights from './flow-weights.js'
import { createWiringNetwork } from './wiring-net.js'
import { compileSlots } from './flow-ops.js'
import { markProposal } from './schema.js'
import { mentionsMedication, missingCapability } from './capabilities.js'

const endOps = new Set(['reject', 'calculate', 'toggle', 'append', 'insert', 'increase'])
const metrics = new Set(['sum', 'min', 'mean', 'max', 'count'])
const fields = new Set(['input', 'param', 'fixed'])
const arity = {
  none: 0,
  input: 0,
  param: 0,
  fixed: 0,
  done: 0,
  one: 0,
  rows: 0,
  key: 0,
  state: 0,
  calculate: 0,
  toggle: 0,
  append: 0,
  space: 1,
  leaders: 1,
  clear: 1,
  select: 1,
  clamp: 3,
  replace: 3,
  decrease: 3,
}
const best = (xs, accept = () => true) => {
  let top = -1
  for (let j = 0; j < xs.length; j++) if (accept(j) && (top === -1 || xs[j] > xs[top])) top = j
  return top
}

function materialize(model, p, ops) {
  const nodes = [],
    literals = new Set()
  const store = ops[15] === 'insert'
  for (const [i, op] of ops.entries()) {
    const args = []
    const n = {
      op,
      args,
      unit: '값',
      scope: op === 'none' ? 'scalar' : model.scopes[best(p.scope[i])],
    }
    if (fields.has(op)) n.unit = model.units[best(p.unit[i])]
    if (op === 'fixed') {
      const at = best(
        p.start[i].map((s, j) => s + p.end[i][j]),
        (j) => /^\d+(?:\.\d+)?$/.test(p.tokens[j]) && !literals.has(j)
      )
      if (at < 0) return null
      literals.add(at)
      n.at = at
      n.value = Number(p.tokens[at])
      if (!Number.isFinite(n.value) || n.value > 1e10) return null
    }
    let count = arity[op] ?? 2
    if (metrics.has(op))
      count = store ? 1 + ops.filter((x) => x === 'key').length : op === 'count' ? 0 : 1
    if (op === 'increase' && ops[8] !== 'none') count = 3
    if (count > 3) return null
    for (let k = 0; k < count; k++) {
      const target = best(p.args[k][i], (j) => {
        if (j >= i || ops[j] === 'none' || args.includes(j)) return false
        if (store && metrics.has(op))
          return k > 0
            ? ops[j] === 'key'
            : op === 'count'
              ? ops[j] === 'rows'
              : ['input', 'mul', 'add', 'sub', 'lo', 'hi'].includes(ops[j])
        return true
      })
      if (target < 0) return null
      args.push(target)
    }
    nodes.push(n)
  }
  return nodes
}

export function makePredictor(model) {
  const network = createWiringNetwork(model)
  return function predict(text) {
    if (
      typeof text !== 'string' ||
      text.length > 270 ||
      !/[가-힣]/.test(text) ||
      mentionsMedication(text) ||
      missingCapability(text) ||
      /[-−]\s*\d|마이너스\s*\d|\d\s*(?:억|만|천|백)(?:원|개|명|장|\s|$)|\d,(?!\d{3}(?!\d))\d/.test(
        text
      ) ||
      /비밀번호|카드번호|처방|송금해|결제해|진단|타이머|스톱워치|알람|대신|아까|이전 앱|[{}<>;=]|\n/.test(
        text
      )
    )
      return null
    const words = text
      .normalize('NFC')
      .replace(/(?<=\d),(?=\d)/g, '')
      .match(/[가-힣a-zA-Z]+|[0-9]+(?:\.[0-9]+)?/g)
    if (!words || words.length > 48) return null
    const p = network(text),
      alternatives = []
    const ops = p.op.map((scores, i) => {
      const accept = (j) => endOps.has(model.ops[j]) === (i === 15)
      const a = best(scores, accept)
      if (i !== 15) {
        const b = best(scores, (j) => j !== a && accept(j))
        alternatives.push({ i, op: model.ops[b], cost: scores[a] - scores[b] })
      }
      return model.ops[a]
    })
    if (ops[15] === 'reject') return null
    const score = p.op[15],
      top = score[model.ops.indexOf(ops[15])]
    const confidence = 1 / score.reduce((z, s) => z + Math.exp(s - top), 0)
    if (confidence < 0.65) return null
    alternatives.sort((a, b) => a.cost - b.cost)
    for (let rank = 0; rank < 4; rank++) {
      const trial = ops.slice()
      if (rank) {
        const alt = alternatives[rank - 1]
        if (alt.cost > 3) break
        trial[alt.i] = alt.op
      }
      const nodes = materialize(model, p, trial)
      const source = nodes && compileSlots(nodes)
      if (source) return { nodes, source, confidence, rank: rank + 1 }
    }
    return null
  }
}

export const inferFlow = makePredictor(weights)
function propose(text) {
  const p = inferFlow(text)
  if (!p) return null
  const { nodes, source, confidence } = p
  const interpretation = source
    .split('\n')
    .slice(1)
    .flatMap((s) => {
      const label = s.match(/^(button|show|table) (.+?)(?: if | =| =>)/)
      return label ? [(label[1] === 'button' ? '동작 · ' : '결과 · ') + label[2]] : []
    })
  return markProposal(
    [{ type: 'program', source }],
    Object.freeze({
      source,
      score: confidence,
      caption: source.split('\n')[0].slice(4),
      isolated: true,
      examples: [],
      features: ['flow'],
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
    inferFlow(s)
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
