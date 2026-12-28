// Lower model output to the same restricted language as hand-authored apps.
// The only model-supplied source fragments are checked identifiers and numbers.
import { isName, numeric } from './expr.js'
import { isProgram } from './program.js'

function requireIR(ok) {
  if (!ok) throw new Error('Invalid IR')
}
function field(fields, index, number = false) {
  requireIR(Number.isInteger(index) && index >= 0 && index < fields.length)
  const f = fields[index]
  requireIR(!number || f.kind === 'num')
  return f
}

const operators = new Map([
  ['ADD', '+'],
  ['SUB', '-'],
  ['MUL', '*'],
  ['DIV', '/'],
])
const functions = new Set(['CEIL', 'FLOOR', 'ABS', 'ROUND'])
function calculate(lines, fields, ops) {
  const stack = []
  let outputs = 0
  const pop = () => {
    requireIR(stack.length)
    return stack.pop()
  }
  // Invalid division propagates only to expressions that depend on it.
  for (const [i, { op, index, value }] of ops.entries()) {
    if (op === 'REF') stack.push(field(fields, index, true).name)
    else if (op === 'CONST') stack.push(String(numeric(value)))
    else if (op === 'SHOW') {
      const name = ++outputs === 1 ? '결과' : '결과 ' + outputs
      lines.push('show ' + name + ' = ' + pop())
    } else {
      const b = pop()
      const a = operators.has(op) ? pop() : null
      requireIR(a || functions.has(op))
      const guards = [a, b].filter((v) => v?.startsWith('_v')).map((v) => v + '=="—"')
      if (op === 'DIV') guards.push(b + '==0')
      const guard = guards.length ? guards.join('||') + '?"—":' : ''
      const expr = a ? a + operators.get(op) + b : op.toLowerCase() + '(' + b + ')'
      lines.push('let _v' + i + ' = ' + guard + expr)
      stack.push('_v' + i)
    }
  }
  requireIR(outputs && !stack.length)
}

const metrics = new Map([
  ['COUNT', '개수'],
  ['DISTINCT', '고유 개수'],
  ['SUM', '합계'],
  ['MEAN', '평균'],
  ['MAX', '최대'],
  ['MIN', '최소'],
  ['DELTA', '직전과 차이'],
])
function reduce(rows, op, index) {
  if (op === 'COUNT') return 'len(' + rows + ')'
  const values = 'map(' + rows + ',it[' + index + '])'
  if (op === 'DISTINCT') return 'len(unique(' + values + '))'
  if (op === 'DELTA')
    return 'len(' + rows + ')<2?0:' + rows + '[-1][' + index + ']-' + rows + '[-2][' + index + ']'
  return 'len(' + rows + ')>0?' + op.toLowerCase() + '(' + values + '):0'
}

function log(lines, fields, ops, fresh) {
  const has = (key) => ops.some((item) => item.op === key)
  const done = has('DONE')
  const values = fields.map((f) => (f.kind === 'text' ? 'trim(' + f.name + ')' : f.name))
  const ready = ['len(_rows)<256']
  const reset = []
  for (const [i, f] of fields.entries()) {
    if (f.kind !== 'num') ready.push(values[i] + '!=""')
    if (f.kind === 'text') reset.push(f.name + ' = ""')
  }
  lines.push('state _rows = []')
  const filters = [],
    keys = [],
    reductions = [],
    summaries = []
  let order
  for (const { op, index, value } of ops) {
    if (metrics.has(op)) {
      const label =
        (op === 'COUNT' ? '' : field(fields, index, op !== 'DISTINCT').name + ' ') + metrics.get(op)
      requireIR(!reductions.some((m) => m.label === label))
      reductions.push({ op, index, label })
    } else if (op === 'GROUP') {
      field(fields, index)
      requireIR(!keys.includes(index))
      keys.push(index)
    } else if (op === 'ASC' || op === 'DESC') {
      requireIR(!order && !has('SHUFFLE'))
      order = { index: index ?? 0, desc: op === 'DESC' }
    } else if (op === 'UNIQUE') {
      field(fields, index)
      ready.push('find(_rows,it[' + index + ']==' + values[index] + ')<0')
    } else if (op === 'GE' || op === 'LE') {
      const f = field(fields, index, true)
      const param = fresh(f.name.slice(0, 20) + (op === 'GE' ? '_하한' : '_상한'))
      lines.push('num ' + param + ' = ' + numeric(value ?? 0))
      filters.push('_rows[it][' + index + ']' + (op === 'GE' ? '>=' : '<=') + param)
    } else if (op === 'TARGET' || op === 'LIMIT') {
      const f = field(fields, index, true)
      const param = fresh(op === 'TARGET' ? '목표' : '한도')
      lines.push('num ' + param + ' = ' + numeric(value ?? 100))
      const total = 'sum(map(_selected,it[' + index + ']))'
      const label = f.name + (op === 'TARGET' ? ' 목표까지' : ' 잔액')
      summaries.push('show ' + label + ' = ' + param + '-' + total)
      if (op === 'TARGET')
        summaries.push(
          'meter ' + f.name + ' 달성률 = ' + param + '>0?' + total + '/' + param + ':0'
        )
    } else if (op === 'CHART') {
      const f = field(fields, index, true)
      summaries.push('chart ' + f.name + ' 변화 = map(_selected,it[' + index + '])')
    } else requireIR(['DONE', 'PICK', 'SHUFFLE', 'FIRST'].includes(op))
  }
  const stored = values.concat(done ? ['false'] : [])
  const add = '_rows = append(_rows,[' + stored + '])'
  lines.push('button 추가 if ' + ready.join('&&') + ' => ' + [add, ...reset].join('; '))
  if (has('SHUFFLE')) lines.push('button 섞기 if len(_rows)>1 => _rows = shuffle(_rows)')

  // Indices, not display positions, identify rows after sorting or filtering.
  const all = 'range(len(_rows))'
  const n = fields.length
  const visible = (r) => (done ? 'slice(' + r + ',0,' + n + ')' : r)
  const selected = filters.length ? 'filter(' + all + ',' + filters.join('&&') + ')' : all
  // DELTA and charts are chronological. Sort the presentation only.
  lines.push('let _indices = ' + selected)
  lines.push('let _selected = map(_indices,' + visible('_rows[it]') + ')')
  let indices = '_indices'
  if (order && !keys.length) {
    const f = field(fields, order.index)
    let rank = '_rows[it][' + order.index + ']'
    if (f.kind === 'date') rank = 'dayNumber(' + rank + ')'
    if (f.kind === 'time') rank = 'minuteNumber(' + rank + ')'
    if (f.kind === 'text') {
      lines.push('let _rank = sort(unique(map(_rows,it[' + order.index + '])))')
      rank = 'index(_rank,' + rank + ')'
    }
    indices = 'map(orderBy(map(' + indices + ',[' + rank + ',it]),0,' + order.desc + '),it[1])'
  }
  lines.push('let _ids = ' + indices)
  if (has('PICK')) {
    lines.push(
      'state _picked = []',
      'button 추첨 if len(_selected)>0 => _picked = pick(_selected)',
      'show 추첨 결과 = _picked'
    )
  }
  if (has('FIRST')) {
    lines.push(
      'state _turn = 0',
      'button 다음 if len(_selected)>0 => _turn = (_turn+1)%len(_selected)',
      'show 현재 차례 = len(_selected)>0?_selected[_turn%len(_selected)]:"—"'
    )
  }
  if (keys.length) {
    if (!reductions.length) reductions.push({ op: 'COUNT', label: metrics.get('COUNT') })
    const heads = keys.map((i) => fields[i].name).concat(reductions.map((m) => m.label))
    const prefix = keys.map((i) => 'it[' + i + ']')
    lines.push(
      'let _groups = groupBy(map(_selected,concat([' + prefix + '],it)),' + keys.length + ')'
    )
    const cols = keys.map((_, i) => 'it[0][' + i + ']')
    for (const { op, index } of reductions) cols.push(reduce('it', op, index + keys.length))
    lines.push('let _table = map(_groups,[' + cols + '])')
    const rows = order ? 'orderBy(_table,' + keys.length + ',' + order.desc + ')' : '_table'
    lines.push('table 그룹별 비교 = ' + JSON.stringify(heads) + ',' + rows)
  } else {
    for (const { op, index, label } of reductions)
      lines.push('show ' + label + ' = ' + reduce('_selected', op, index))
  }
  lines.push(...summaries)
  if (done) {
    lines.push(
      'list 완료 전환 = map(_ids,concat([_rows[it][' +
        n +
        ']?"✓":"○"],' +
        visible('_rows[it]') +
        ')) => _rows = set(_rows,_ids[i],set(_rows[_ids[i]],' +
        n +
        ',!_rows[_ids[i]][' +
        n +
        ']))'
    )
  } else if (filters.length || (order && !keys.length)) {
    const shown = order && !keys.length ? 'map(_ids,_rows[it])' : '_selected'
    lines.push('table 선택한 기록 = ' + JSON.stringify(fields.map((f) => f.name)) + ',' + shown)
  }
  const history = done ? 'map(_rows,' + visible('it') + ')' : '_rows'
  lines.push('list 입력 기록 · 누르면 삭제 = ' + history + ' => _rows = remove(_rows,i)')
}

export function compileIR(ir) {
  try {
    const { mode, fields, ops = [] } = ir
    requireIR(['LOG', 'CALC', 'COUNTER'].includes(mode))
    requireIR(Array.isArray(fields) && fields.length >= 1 && fields.length <= 5)
    requireIR(Array.isArray(ops) && ops.length <= 40)
    const names = new Set()
    function fresh(base) {
      requireIR(typeof base === 'string' && isName(base) && !base.startsWith('_'))
      let name = base
      for (let i = 2; names.has(name); i++) name = base.slice(0, 29) + '_' + i
      names.add(name)
      return name
    }
    const list = fields.map(({ name, kind, value }) => {
      requireIR(kind === 'num' || (mode === 'LOG' && ['date', 'time', 'text'].includes(kind)))
      const init = kind === 'num' ? numeric(value ?? (mode === 'CALC' ? 1 : 0)) : '""'
      return { name: fresh(name), kind, init }
    })
    const title = list
      .map((f) => f.name)
      .join(' · ')
      .slice(0, 36)
    const suffix = { LOG: '기록', CALC: '계산', COUNTER: '카운터' }[mode]
    const lines = ['app ' + (title === suffix ? title : title + ' ' + suffix)]
    if (mode === 'COUNTER') {
      requireIR(!ops.length)
      for (const { name, init } of list) {
        lines.push(
          'state ' + name + ' = ' + init,
          'button ' + name + ' 추가 => ' + name + ' += 1',
          'button ' + name + ' 취소 if ' + name + '>0 => ' + name + ' -= 1',
          'show ' + name + ' = ' + name
        )
      }
    } else {
      for (const { name, kind, init } of list) lines.push(kind + ' ' + name + ' = ' + init)
      if (mode === 'CALC') calculate(lines, list, ops)
      else log(lines, list, ops, fresh)
    }
    const source = lines.join('\n')
    return isProgram(source) ? source : null
  } catch {
    return null
  }
}
