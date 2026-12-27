// Compile inferred fields and operations to ordinary programs for the
// public 0.5.3 runtime. The user cannot supply code, HTML or event handlers.
import { isName } from '../../public/expr.js'
import { isProgram } from '../../public/program.js'

const types = new Map([
  ['', 'text'],
  ['#', 'num'],
  ['!', 'check'],
  ['@', 'num'],
  ['~', 'num'],
])
const initial = { num: '0', text: '""', check: 'false' }
const metrics = new Map([
  ['max', '최대'],
  ['min', '최소'],
  ['sum', '합계'],
  ['mean', '평균'],
  ['count', '횟수'],
  ['latest', '최근'],
  ['earliest', '처음'],
])
const symbols = new Map([
  ['ratio', '/'],
  ['product', '*'],
  ['sum', '+'],
  ['subtract', '-'],
  ['gap', '-'],
])
const array = (items) => '[' + items.join(',') + ']'
const showName = (value) => value.replaceAll('_', ' ')
function check(ok) {
  if (!ok) throw new TypeError('Inconsistent field declaration')
}

export class Relation {
  constructor(title) {
    this.title = title
    this.fields = new Map()
    this.steps = new Map()
  }
  field(name, kind = '') {
    check(typeof name === 'string' && /^[가-힣a-zA-Z][가-힣a-zA-Z0-9_]{0,20}$/.test(name))
    check(isName(name) && types.has(kind) && this.fields.size < 8)
    check(!this.fields.has(name))
    this.fields.set(name, kind)
    return name
  }
  step(op, ...args) {
    check(!this.steps.has(op))
    this.steps.set(op, args)
    return this
  }
  outline() {
    const fields = [...this.fields].map(([key, kind]) => key + kind)
    const clauses = [...this.steps].map(([op, args]) => [op, ...args].join(' '))
    if (this.calculation) {
      const { left, right } = this.calculation
      clauses.unshift('let 계산값=' + compute(this.calculation, left, right))
    }
    return [fields.join(' '), ...clauses].join(' | ')
  }
}

function compute({ operation }, a, b) {
  check(symbols.has(operation))
  const result = a + symbols.get(operation) + b
  return operation === 'gap' ? 'abs(' + result + ')' : result
}

function protections(emit, fields) {
  const guards = []
  const values = []
  for (const [name, kind] of fields) {
    const type = types.get(kind)
    emit(type + ' ' + name + ' = ' + initial[type])
    values.push(type === 'text' ? 'trim(' + name + ')' : name)
    if (kind === '') guards.push('len(trim(' + name + '))>0')
    if (kind === '#') guards.push('abs(' + name + ')<=1000000000')
    if (kind === '~') {
      guards.push(
        name + '==floor(' + name + ')&&' + name + '>=0&&' + name + '<2400&&' + name + '%100<60'
      )
    }
    if (kind === '@') {
      const y = '_' + name + 'Y',
        m = '_' + name + 'M',
        d = '_' + name + 'D'
      emit('let ' + y + ' = floor(' + name + '/10000)')
      emit('let ' + m + ' = floor(' + name + '/100)%100')
      emit('let ' + d + ' = ' + name + '%100')
      const leap = '(' + y + '%400==0||(' + y + '%4==0&&' + y + '%100!=0))'
      const last = '(' + m + '==2?(' + leap + '?29:28):includes([4,6,9,11],' + m + ')?30:31)'
      guards.push(
        name +
          '==floor(' +
          name +
          ')&&' +
          y +
          '>=1000&&' +
          y +
          '<=9999&&' +
          m +
          '>=1&&' +
          m +
          '<=12&&' +
          d +
          '>=1&&' +
          d +
          '<=' +
          last
      )
    }
  }
  if (Array.from(fields.values()).includes('@'))
    emit('section 날짜는 연월일 여덟 자리로 저장합니다')
  if (Array.from(fields.values()).includes('~')) emit('section 시각은 24시간제 시분으로 저장합니다')
  emit('let _ready = ' + (guards.join('&&') || 'true'))
  return values
}

// Keep schema identity in the declaration so a read-only change can retain
// data. An unrelated program cannot inherit flags or participant names.
function state(emit, id, identity) {
  emit('state ' + id + ' = repeat(' + JSON.stringify(identity) + ',0)')
}

function project(emit, keys, op, operand, slot, desc, formula) {
  const position = keys.length
  const cell = (key) => 'it[' + slot(key) + ']'
  const cols = keys.map(cell)
  if (formula) cols.push(compute(formula, cell(formula.left), cell(formula.right)))
  else if (op !== 'count') cols.push(cell(operand))
  emit('let _groups = groupBy(map(_rows,' + array(cols) + '),' + position + ')')
  const result = keys.map((_, i) => 'it[0][' + i + ']')
  const fn = op === 'latest' ? 'max' : op === 'earliest' ? 'min' : op
  result.push(op === 'count' ? 'len(it)' : fn + '(map(it,it[' + position + ']))')
  emit('let _report = map(_groups,' + array(result) + ')')
  const order = desc == null ? '_report' : 'orderBy(_report,' + position + ',' + desc + ')'
  const label = metrics.get(op) + (operand ? ' ' + showName(operand) : '')
  const headers = [...keys.map(showName), label]
  emit('table 묶어 보기 = ' + JSON.stringify(headers) + ',' + order)
}

function balance(emit) {
  emit('let _summary = sumBy(map(_rows,it[1]),map(_rows,it[0]))')
  emit('let _payers = map(_summary,it[0])')
  emit('let _all = unique(concat(_roster,_payers))')
  emit('let _total = sum(map(_rows,it[1]))')
  emit('let _n = len(_all)')
  emit('let _paid = map(_all,includes(_payers,it)?_summary[index(_payers,it)][1]:0)')
  emit('let _due = map(_all,floor(_total/_n)+(i<_total%_n?1:0))')
  emit('show 전체_금액 = _total')
  emit(
    'table 정산 · 받을 돈은 양수 = ["참여자","지불","각자 몫","차액"],map(_all,[it,_paid[i],_due[i],_paid[i]-_due[i]])'
  )
  emit('list 참여자 · 눌러서 명단 해제 = _roster => _roster = remove(_roster,i)')
  emit('section 결제가 있으면 명단에서 빼도 정산에 남습니다')
  emit('section 남는 원은 명단 순서대로 나눕니다')
}

export function programFor(r) {
  check(r instanceof Relation && r.fields.size)
  check(typeof r.title === 'string' && /^[\p{L}\p{N} ·_]{1,45}$/u.test(r.title))
  const lines = ['app ' + r.title]
  const emit = (v) => lines.push(v)
  const names = [...r.fields.keys()]
  const slot = (key) => {
    const i = names.indexOf(key)
    check(i >= 0)
    return i
  }
  const by = r.steps.get('by') ?? []
  const unique = r.steps.get('unique') ?? []
  const done = r.steps.has('done')
  const center = r.steps.has('center')
  const desc = r.steps.has('desc') ? true : r.steps.has('asc') ? false : null
  check(!r.steps.has('asc') || !r.steps.has('desc'))
  const col = desc === null ? null : r.steps.get(desc ? 'desc' : 'asc')[0]
  const found = [...r.steps.keys()].filter((k) => metrics.has(k))
  const op = found[0]
  const field = op && r.steps.get(op)[0]
  check(found.length <= 1 && by.length > 0 === !!op)
  check(by.length <= 2 && (!done || !op) && (!center || !done))
  for (const [action, args] of r.steps) {
    check(metrics.has(action) || ['by', 'unique', 'done', 'asc', 'desc', 'center'].includes(action))
    if (['by', 'unique'].includes(action)) {
      check(args.length && new Set(args).size === args.length)
      for (const name of args) slot(name)
    } else check(args.length === (['done', 'count', 'center'].includes(action) ? 0 : 1))
  }
  if (r.calculation) {
    const { left, right } = r.calculation
    check(!center && ['sum', 'mean', 'min', 'max'].includes(op) && field === '계산값')
    check(r.fields.get(left) === '#' && r.fields.get(right) === '#' && left !== right)
    check(!r.fields.has('계산값'))
  } else if (op && op !== 'count') {
    const kind = /^(latest|earliest)$/.test(op) ? '@' : '#'
    check(r.fields.get(field) === kind && !by.includes(field))
  }
  if (desc !== null) {
    if (op) check(col === (op === 'count' ? 'count' : field))
    else check(['#', '@', '~'].includes(r.fields.get(col)))
  }
  if (center)
    check(
      names.length === 2 &&
        op === 'sum' &&
        by.length === 1 &&
        r.fields.get(by[0]) === '' &&
        names[0] === by[0] &&
        desc === null &&
        !unique.length
    )
  const values = protections(emit, r.fields)
  const identity = JSON.stringify([[...r.fields], unique, done, center])
  state(emit, '_rows', identity)
  if (done) state(emit, '_closed', identity)
  if (center) state(emit, '_roster', identity)
  const guards = ['_ready', 'len(_rows)<64']
  if (r.calculation) {
    const { left, right, operation } = r.calculation
    guards.push('abs(' + left + ')<=100000', 'abs(' + right + ')<=100000')
    if (operation === 'ratio') {
      guards.push('abs(' + right + ')>=0.00001')
      emit('alert abs(' + right + ')<0.00001 => "나누는 값의 크기는 0.00001 이상이어야 해요."')
    }
    emit(
      'alert abs(' +
        left +
        ')>100000||abs(' +
        right +
        ')>100000 => "입력값의 크기는 100000 이하여야 해요."'
    )
    emit('section 각 기록에서 ' + compute(r.calculation, left, right) + ' 값을 먼저 계산합니다')
  }
  if (unique.length) {
    const test = unique.map((name) => 'it[' + slot(name) + ']==' + values[slot(name)]).join('&&')
    emit('let _duplicate = _ready&&len(filter(_rows,' + test + '))>0')
    guards.push('!_duplicate')
    emit('alert _duplicate => "같은 항목을 이미 기록했어요."')
  }
  if (center) {
    const who = values[0]
    emit(
      'button 참여자 추가 if len(' +
        who +
        ')>0&&!includes(_roster,' +
        who +
        ')&&len(unique(concat(_roster,map(_rows,it[0]))))<24 => _roster = append(_roster,' +
        who +
        ')'
    )
    guards.push(
      field + '>0',
      field + '==floor(' + field + ')',
      '(includes(concat(_roster,map(_rows,it[0])),' +
        who +
        ')||len(unique(concat(_roster,map(_rows,it[0]))))<24)'
    )
  }
  const write =
    '_rows = append(_rows,' +
    array(values) +
    ')' +
    (done ? '; _closed = append(_closed,false)' : '')
  emit('button ' + (center ? '결제 기록' : '추가') + ' if ' + guards.join('&&') + ' => ' + write)
  emit('alert len(_rows)>=64 => "기록은 64건까지 가능해요."')
  if (center) balance(emit)
  else if (op) project(emit, by, op, field, slot, desc, r.calculation)
  if (done) {
    emit('let _open = filter(range(len(_rows)),!_closed[it])')
    let ordered = '_open'
    if (desc !== null) {
      emit('let _order = orderBy(map(_open,[_rows[it][' + slot(col) + '],it]),0,' + desc + ')')
      ordered = 'map(_order,it[1])'
    }
    emit('let _queue = ' + ordered)
    emit('let _done = filter(range(len(_rows)),_closed[it])')
    emit('list 누르면 완료 = map(_queue,_rows[it]) => _closed = set(_closed,_queue[i],true)')
    emit('list 완료 · 누르면 복원 = map(_done,_rows[it]) => _closed = set(_closed,_done[i],false)')
  } else {
    if (desc !== null && !op)
      emit(
        'table 순서 = ' + JSON.stringify(names) + ',orderBy(_rows,' + slot(col) + ',' + desc + ')'
      )
    emit('list 기록 · 누르면 삭제 = _rows => _rows = remove(_rows,i)')
  }
  const source = lines.join('\n')
  check(isProgram(source))
  return source
}
