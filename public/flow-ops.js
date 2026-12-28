// Compact typed slots → expression trees. No prompt or task identifier enters
// the lowering step. References are slot numbers, never model-generated code.
import { compileFlow } from './flow-compiler.js'
import { compileWiring } from './wiring-compiler.js'

const symbols = {
  ge: '>=',
  le: '<=',
  lt: '<',
  gt: '>',
  add: '+',
  sub: '-',
  mul: '*',
  lo: 'min',
  hi: 'max',
}
const metrics = { sum: '합계', mean: '평균', max: '최댓값', min: '최솟값', count: '건수' }
const at = (x, n) => ['at', x, n]
const field = (s) => '$' + s
const keys = ['이름', '분류']
const list = '$기록'
const index = '$선택'
const both = (...terms) => terms.reduce((x, y) => ['&&', x, y])
function check(ok) {
  if (!ok) throw Error('Invalid slot binding')
}
function shape(nodes, i, op, ...args) {
  const n = nodes[i]
  check(n.op === op && n.args.length === args.length && args.every((x, j) => n.args[j] === x))
}
function parameter(node) {
  check(['fixed', 'param'].includes(node.op))
  const value = node.value ?? 0
  check(Number.isFinite(value) && Math.abs(value) <= 1e10)
  return ['num', node.unit, value]
}

function ledger(g) {
  const out = []
  const cells = []
  const names = []
  const refs = new Map()
  const required = []
  function column(i, name, kind) {
    refs.set(i, at('$it', cells.length))
    names.push(name)
    cells.push(kind === 'text' ? ['trim', field(name)] : field(name))
    out.push([kind, name, kind === 'text' ? '' : 0])
    if (kind === 'text') required.push(['!=', ['trim', field(name)], ''])
  }
  const group = []
  for (const i of [2, 3])
    if (g[i].op !== 'none') {
      shape(g, i, 'key')
      check(i === 2 || group.length)
      group.push(i)
      column(i, keys[i - 2], 'text')
    }
  shape(g, 0, 'input')
  column(0, g[0].unit, 'num')
  if (g[1].op !== 'none') {
    shape(g, 1, 'input')
    column(1, g[1].unit, 'num')
  }
  shape(g, 4, 'rows')
  out.push(['state', '기록', ['array']])
  if (g[5].op !== 'none') {
    out.push(parameter(g[5]))
    refs.set(5, field(g[5].unit))
  }
  const ref = (i) => {
    check(refs.has(i))
    return refs.get(i)
  }
  function formula(i, allowed) {
    const n = g[i]
    check(allowed.includes(n.op) && n.args.length === 2)
    const [a, b] = n.args
    check(a !== b && a !== 5)
    refs.set(i, [symbols[n.op], ref(a), ref(b)])
  }
  if (g[6].op !== 'none') formula(6, ['mul', 'sub', 'add'])
  if (g[7].op !== 'none') formula(7, ['lo', 'hi'])
  if (g[8].op !== 'none') formula(8, ['ge', 'le', 'gt', 'lt'])
  check((g[1].op === 'none') === (g[6].op === 'none'))
  check((g[5].op === 'none') === (g[7].op === 'none' && g[8].op === 'none'))
  shape(g, 9, 'space', 4)
  const guard = both(['<', ['len', list], 256], ...required)
  const input = ['array', ...cells]
  shape(g, 15, 'insert', 4, 9)
  out.push(['button', '추가', guard, [['기록', ['append', list, input]]]])
  const edit = g[14].op !== 'none'
  if (edit) {
    shape(g, 13, 'select', 4)
    shape(g, 14, 'replace', 4, 13, 9)
    out.push(
      ['state', '선택', -1],
      [
        'button',
        '수정',
        both(['>=', index, 0], ...required),
        [
          ['기록', ['set', list, index, input]],
          ['선택', -1],
        ],
      ]
    )
  } else shape(g, 13, 'none')
  const records = refs.has(8) ? ['filter', list, ref(8)] : list
  out.push(['let', '대상', records])
  const series = '$대상'
  const by = group.length > 0
  if (by) out.push(['let', '묶음', ['groupBy', series, group.length]])
  const headers = []
  const outputs = []
  for (const i of [10, 12]) {
    const n = g[i]
    if (i === 12 && n.op === 'none') continue
    check(Object.hasOwn(metrics, n.op))
    const [source, ...groupRefs] = n.args
    shape(g, i, n.op, source, ...group)
    check(groupRefs.length === group.length && n.scope === (by ? 'group' : 'all'))
    const rows = by ? '$it' : series
    const size = ['len', rows]
    check(source === (n.op === 'count' ? 4 : refs.has(7) ? 7 : refs.has(6) ? 6 : 0))
    const values = n.op === 'count' ? size : ['if', size, [n.op, ['map', rows, ref(source)]], 0]
    const label = metrics[n.op]
    check(!headers.includes(label))
    headers.push(label)
    outputs.push(values)
    if (!by) out.push(['show', label, values])
  }
  if (by) {
    const tuple = group.map((_, j) => at(at('$it', 0), j))
    out.push(
      ['let', '결과', ['map', '$묶음', ['array', ...tuple, ...outputs]]],
      ['table', '그룹별 결과', [...keys.slice(0, group.length), ...headers], '$결과']
    )
  }
  if (g[11].op !== 'none') {
    check(by)
    shape(g, 11, 'leaders', 10)
    const score = at('$it', group.length)
    out.push(
      ['let', '최고', ['if', ['len', '$결과'], ['max', ['map', '$결과', score]], 0]],
      [
        'table',
        '공동 선두 포함',
        [...keys.slice(0, group.length), ...headers],
        ['filter', '$결과', ['==', score, '$최고']],
      ]
    )
  }
  if (edit) {
    out.push(
      [
        'list',
        '누르면 수정할 기록 선택',
        list,
        [['선택', '$i'], ...names.map((name, j) => [name, at('$it', j)])],
      ],
      ['show', '수정할 행', ['if', ['<', index, 0], '선택 전', ['+', index, 1]]]
    )
  }
  out.push([
    'list',
    '누르면 삭제',
    list,
    [['기록', ['remove', list, '$i']], ...(edit ? [['선택', -1]] : [])],
  ])
  return { title: g[0].unit + ' 기록', nodes: out }
}

function counter(g) {
  const out = []
  for (const [i, n] of g.entries())
    if (![0, 1, 4, 6, 7, 8, 9, 10, 12, 13, 14, 15].includes(i)) check(n.op === 'none')
  const target = g[0].op !== 'none'
  if (target) out.push(parameter(g[0]))
  const variable = g[1].op === 'input'
  if (variable) out.push(['num', g[1].unit, 1])
  else shape(g, 1, 'one')
  const step = variable ? field(g[1].unit) : 1
  const read = '$현재'
  shape(g, 4, 'state')
  out.push(['state', '현재', 0])
  const refs = new Map([
    [1, step],
    [4, read],
  ])
  if (target) refs.set(0, field(g[0].unit))
  const ref = (i) => {
    check(refs.has(i))
    return refs.get(i)
  }
  for (const i of [6, 7, 8, 9, 10]) {
    const n = g[i]
    if (n.op === 'none') continue
    const [a, b] = n.args
    check(n.args.length === 2 && a !== b && ['add', 'sub', 'le', 'ge', 'lt', 'gt'].includes(n.op))
    refs.set(i, [symbols[n.op], ref(a), ref(b)])
  }
  if (target) {
    shape(g, 10, 'sub', 0, 4)
    out.push(
      ['show', '남은 양', ['max', 0, ref(10)]],
      ['show', '상태', ['if', ['>=', read, ref(0)], '목표 달성', '진행 중']]
    )
  } else shape(g, 10, 'none')
  out.push(['show', '현재 값', read])
  for (const i of [15, 14]) {
    const n = g[i]
    if (i === 14 && n.op === 'none') continue
    const up = i === 15
    const value = up ? 6 : 7
    shape(g, value, up ? 'add' : 'sub', 4, 1)
    const condition = up ? 8 : 9
    const guarded = g[condition].op !== 'none'
    shape(g, i, up ? 'increase' : 'decrease', 4, value, ...(guarded ? [condition] : []))
    const guard = ['>', step, 0]
    out.push([
      'button',
      up ? '늘리기' : '줄이기',
      guarded ? both(guard, ref(condition)) : guard,
      [['현재', ref(value)]],
    ])
  }
  if (g[13].op !== 'none') {
    shape(g, 13, 'clear', 4)
    out.push(['button', '다시 시작', ['!=', read, 0], [['현재', 0]]])
  }
  shape(g, 12, 'none')
  return { title: '진행 기록', nodes: out }
}
export function lowerFlow(g) {
  try {
    check(Array.isArray(g) && g.length === 16)
    g.forEach((n, i) =>
      check(
        n.args.length <= 3 &&
          n.args.every((j) => Number.isInteger(j) && j >= 0 && j < i && g[j].op !== 'none')
      )
    )
    if (g[15].op === 'insert') return ledger(g)
    if (g[15].op === 'increase') return counter(g)
  } catch {
    return null
  }
  return null
}
export function compileSlots(g) {
  if (['calculate', 'toggle', 'append'].includes(g?.[15]?.op))
    return Array.isArray(g)
      ? compileWiring(g.map((n) => (n?.op === 'fixed' ? { ...n, op: 'param' } : n)))
      : null
  const graph = lowerFlow(g)
  return graph ? compileFlow(graph) : null
}
