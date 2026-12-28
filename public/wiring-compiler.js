// Lower a typed dependency graph to the existing bounded interpreter. No token
// or arbitrary field label from the prompt is ever interpolated into source.
import { limit } from './expr.js'
import { isProgram } from './program.js'

const units = new Set(
  '값 금액 시간 수량 단가 인원 점수 거리 무게 보유량 소요량 할인율 가산율 추가액 차감액 예산 상한 하한 기준 목표 비율 분 개수 비용 총액 판매가 원가 횟수 한도 완료 온도 단위'.split(
    ' '
  )
)
const defaults = {
  상한: 100,
  목표: 100,
  예산: 10000,
  인원: 2,
  수량: 1,
  소요량: 1,
  할인율: 10,
  가산율: 10,
}
const metrics = { sum: '합계', mean: '평균', min: '최소', max: '최대', count: '건수' }
const comparisons = { le: '<=', ge: '>=', lt: '<', gt: '>' }
const formulas = {
  add: '더한 값',
  sub: '차이',
  mul: '곱한 값',
  div: '나눈 값',
  floorDiv: '최대 수량',
  lo: '상한 적용',
  hi: '하한 적용',
  discount: '할인 후 금액',
  markup: '가산 후 금액',
  clamp: '범위 적용',
}
const invalid = '"—"'

// Arity and names are checked before lowering. A missing result propagates
// through dependent computations but does not stop unrelated ones.
function arithmetic(op, refs, byPeople) {
  const [a, b, c] = refs
  switch (op) {
    case 'add':
      return [a + '+' + b]
    case 'sub':
      return [a + '-' + b]
    case 'mul':
      return [a + '*' + b]
    case 'div':
      return [a + '/' + b, byPeople ? b + '>0&&floor(' + b + ')==' + b : b + '!=0']
    case 'floorDiv': {
      // A decimal total can be a machine epsilon below an integral number
      // of units. Tolerate one rounding step, not a fixed decimal increment.
      const q = '(' + a + '/' + b + ')'
      return ['floor(' + q + '+abs(' + q + ')*0.000000000000000222)', b + '>0']
    }
    case 'lo':
      return ['min(' + a + ',' + b + ')']
    case 'hi':
      return ['max(' + a + ',' + b + ')']
    case 'discount':
      return ['round(' + a + '*(1-' + b + '/100),8)', b + '>=0&&' + b + '<=100']
    case 'markup':
      return ['round(' + a + '*(1+' + b + '/100),8)', b + '>=0']
    case 'clamp':
      return ['clamp(' + a + ',' + b + ',' + c + ')', b + '<=' + c]
  }
}

// A reduction consumes row IDs, allowing all numeric projections to be shared
// between a filtered table, multiple group metrics and whole-list outputs.
function aggregate(node, grouped, checkFilter) {
  const ids = grouped ? 'it' : '_ids'
  const checks = checkFilter && !grouped ? ['_filterOK'] : []
  let result = 'len(' + ids + ')'
  if (node.op !== 'count') {
    const [parent] = node.parents
    const data = 'map(' + ids + ',' + parent.ref(grouped ? 'it[1]' : 'it') + ')'
    if (parent.nullable) checks.push('!includes(' + data + ',' + invalid + ')')
    result = node.op + '(' + data + ')'
    if (!grouped && (node.op === 'max' || node.op === 'min')) result = 'len(_ids)?' + result + ':0'
  }
  node.nullable = checks.length > 0
  return checks.length ? checks.join('&&') + '?' + result + ':' + invalid : result
}

function metricName(node) {
  return node.op === 'sum' && node.parents[0].op === 'done' ? '완료 수' : metrics[node.op]
}

function labels() {
  const seen = new Map()
  return (name) => {
    const n = (seen.get(name) ?? 0) + 1
    seen.set(name, n)
    return name + (n === 1 ? '' : n)
  }
}

function plan(nodes) {
  if (!Array.isArray(nodes) || nodes.length !== 16) return null
  const action = nodes[15]?.op
  if (!['calculate', 'append', 'toggle'].includes(action)) return null
  const rows = action !== 'calculate'
  const toggled = action === 'toggle'
  const names = labels()
  const graph = []
  for (let i = 0; i < nodes.length; i++) {
    const raw = nodes[i]
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    const { op, unit = '값', args = [], value, scope } = raw
    if (typeof op !== 'string' || !units.has(unit) || !Array.isArray(args) || args.length > 3)
      return null
    if (value != null && (!Number.isFinite(value) || Math.abs(value) > 1e12)) return null
    const parents = []
    for (const j of args) {
      if (!Number.isInteger(j) || j < 0 || j >= i) return null
      const parent = graph[j]
      if (!parent || (parent.kind !== 'scalar' && parent.kind !== 'row')) return null
      parent.used = true
      parents.push(parent)
    }
    if (i === 15 || op === 'none') {
      if (args.length) return null
      graph.push(null)
      continue
    }
    const n = { id: i, op, parents, unit, value, after: parents.some((p) => p.after) }
    if (op === 'input' || op === 'param') {
      if (args.length) return null
      n.kind = op === 'input' && rows ? 'row' : 'scalar'
      n.name = names(unit)
    } else if (op === 'done') {
      if (!toggled || args.length) return null
      n.kind = 'row'
    } else if (Object.hasOwn(formulas, op)) {
      if (args.length !== (op === 'clamp' ? 3 : 2)) return null
      n.kind = parents.some((p) => p.kind === 'row') ? 'row' : 'scalar'
    } else if (Object.hasOwn(comparisons, op)) {
      // Filters are implicit predecessors of every reducer. Referencing a
      // reduction directly or via arithmetic would create a hidden cycle.
      if (args.length !== 2 || parents[0].kind !== 'row' || parents[1].kind !== 'scalar' || n.after)
        return null
      n.kind = 'filter'
    } else if (Object.hasOwn(metrics, op)) {
      if (!rows || !['group', 'all'].includes(scope)) return null
      if (
        (op !== 'count' && !args.length) ||
        args.length > 1 ||
        parents.some((p) => p.kind !== 'row')
      )
        return null
      n.kind = scope === 'group' ? 'group' : 'scalar'
      n.after = true
    } else return null
    if (
      !Object.hasOwn(metrics, op) &&
      scope != null &&
      scope !== (n.kind === 'filter' ? 'row' : n.kind)
    )
      return null
    graph.push(n)
  }
  return { rows, toggled, graph: graph.filter(Boolean) }
}

function recordControls(lines, fields, grouped, toggled) {
  const headers = grouped ? ['항목', '분류'] : ['항목']
  const stored = ['trim(항목)!=""?trim(항목):"기록 "+str(_next)']
  const ready = ['len(_rows)<' + limit.count]
  lines.push('text 항목 = ""')
  if (grouped) {
    lines.push('text 분류 = ""')
    stored.push('trim(분류)')
    ready.push('trim(분류)!=""')
  }
  for (const n of fields) {
    const index = headers.length
    n.ref = (id) => '_rows[' + id + '][' + index + ']'
    headers.push(n.name)
    stored.push(n.name)
    lines.push(n.declaration)
  }
  const done = headers.length
  if (toggled) {
    headers.push('완료 상태')
    stored.push('0')
  }
  // Schema-sensitive state initializer prevents migration of incompatible
  // data when the speaker changes the requested fields mid-utterance.
  lines.push(
    'state _rows = slice(' + JSON.stringify(headers) + ',0,0)',
    'state _next = 1',
    'button 추가 if ' +
      ready.join('&&') +
      ' => _rows = append(_rows,[' +
      stored.join(',') +
      ']); _next += 1; 항목 = ""',
    'let _all = range(len(_rows))'
  )
  return { headers, done }
}

function emit(config) {
  const { rows, toggled, graph } = config
  const grouped = graph.filter((n) => n.kind === 'group')
  const inputs = graph.filter((n) => n.name)
  const columns = inputs.filter((n) => n.kind === 'row')
  const filters = graph.filter((n) => n.kind === 'filter')
  const denominators = new Set(
    graph.filter((n) => ['div', 'floorDiv'].includes(n.op)).map((n) => n.parents[1])
  )
  const title = (columns.length ? columns : inputs)
    .slice(0, 3)
    .map((n) => n.name)
    .join(' · ')
  const lines = [
    'app ' + (title ? title + ' ' : '') + (toggled ? '완료 기록' : rows ? '기록' : '계산'),
  ]
  for (const n of inputs) {
    const value = n.value ?? defaults[n.unit] ?? (denominators.has(n) ? 1 : 0)
    const literal = String(value).includes('e') ? 'number("' + value + '")' : value
    n.declaration = 'num ' + n.name + ' = ' + literal
    n.ref = () => n.name
  }
  const record = rows && recordControls(lines, columns, grouped.length, toggled)
  for (const n of inputs) if (n.kind === 'scalar') lines.push(n.declaration)
  const projections = []
  const outputs = []
  const labelsForOutput = labels()
  const warnings = []
  let checkFilter = false

  function compute(n) {
    const key = '_v' + n.id
    const row = n.kind === 'row'
    n.ref = row ? (id) => key + '[' + id + ']' : () => key
    if (Object.hasOwn(metrics, n.op)) {
      const result = aggregate(n, false, checkFilter)
      lines.push('let ' + key + ' = ' + result)
      outputs.push('show ' + labelsForOutput(metricName(n)) + ' = ' + key)
      return
    }
    const refs = n.parents.map((p) => p.ref('it'))
    const [formula, guard] = arithmetic(n.op, refs, n.parents[1].unit === '인원')
    // Match the precision of percentage adjustments when displaying a balance.
    const balance = n.op === 'sub' && n.parents[0].unit === '예산'
    const raw = balance ? 'round(' + formula + ',8)+0' : formula
    const checks = refs.filter((_, i) => n.parents[i].nullable).map((r) => r + '!=' + invalid)
    if (guard) checks.push(guard)
    n.nullable = checks.length > 0
    const expr = n.nullable ? checks.join('&&') + '?' + raw + ':' + invalid : raw
    lines.push('let ' + key + ' = ' + (row ? 'map(_all,' + expr + ')' : expr))
    if (guard) warnings.push(row ? 'includes(' + key + ',' + invalid + ')' : key + '==' + invalid)
    const label =
      n.op === 'div' && n.parents[1].unit === '인원'
        ? '한 사람당'
        : balance
          ? '잔액'
          : n.op === 'sub' && n.parents[0].unit === '보유량'
            ? '잔량'
            : formulas[n.op]
    if (row) projections.push({ name: labelsForOutput(label), ref: n.ref('it') })
    else if (!n.used || n.op === 'floorDiv')
      outputs.push('show ' + labelsForOutput(label) + ' = ' + key)
  }

  for (const n of graph) {
    if (n.op === 'done') n.ref = (id) => '_rows[' + id + '][' + record.done + ']'
    if (!n.after && Object.hasOwn(formulas, n.op)) compute(n)
  }
  if (rows) {
    const conditions = filters.map(
      (n) => n.parents[0].ref('it') + comparisons[n.op] + n.parents[1].ref('it')
    )
    const valid = new Set()
    for (const f of filters) {
      for (const p of f.parents) {
        if (p.nullable)
          valid.add(
            p.kind === 'row'
              ? '!includes(_v' + p.id + ',' + invalid + ')'
              : p.ref() + '!=' + invalid
          )
      }
    }
    checkFilter = valid.size > 0
    if (checkFilter) lines.push('let _filterOK = ' + [...valid].join('&&'))
    const selected = filters.length ? 'filter(_all,' + conditions.join('&&') + ')' : '_all'
    lines.push('let _ids = ' + (checkFilter ? '_filterOK?' + selected + ':[]' : selected))
  }
  for (const n of graph) if (n.after && n.kind !== 'group') compute(n)
  if (!rows && !outputs.length) return null
  if (warnings.length)
    lines.push('alert ' + warnings.join('||') + ' => "나눗셈, 비율 또는 상하한을 확인하세요."')
  lines.push(...outputs)
  if (grouped.length) {
    const names = labels()
    const headers = ['분류', ...grouped.map((n) => names(metricName(n)))]
    const values = ['it[0][0]', ...grouped.map((n) => aggregate(n, true, false))]
    lines.push(
      'let _groups = groupBy(map(_ids,[_rows[it][1],it]),1)',
      'table 분류별 집계 = ' + JSON.stringify(headers) + ',map(_groups,[' + values.join(',') + '])'
    )
  }
  if (rows) {
    if (projections.length || filters.length) {
      const headers = [...record.headers, ...projections.map((n) => n.name)]
      const extras = projections.length ? '+[' + projections.map((n) => n.ref).join(',') + ']' : ''
      lines.push(
        'table 선택한 기록 = ' + JSON.stringify(headers) + ',map(_ids,_rows[it]' + extras + ')'
      )
    }
    if (toggled) {
      const d = record.done
      lines.push(
        'list 완료 전환 = map(_rows,[it[' +
          d +
          ']?"✓":"○"]+slice(it,0,' +
          d +
          ')) => _rows = set(_rows,i,set(_rows[i],' +
          d +
          ',1-_rows[i][' +
          d +
          ']))'
      )
    }
    const history = toggled ? 'map(_rows,slice(it,0,' + record.done + '))' : '_rows'
    lines.push('list 입력 기록 · 누르면 삭제 = ' + history + ' => _rows = remove(_rows,i)')
  }
  const source = lines.join('\n')
  return isProgram(source) ? source : null
}

export function compileWiring(nodes) {
  const config = plan(nodes)
  return config ? emit(config) : null
}
