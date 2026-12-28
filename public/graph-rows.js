// Lower only typed graph slots. Neither labels nor expressions come from the
// utterance. Row positions are stable through filtering, sorting and sampling.
import { limit } from './expr.js'
import { isProgram } from './program.js'

const fields = [
  ['name', '항목', 'text', '""'],
  ['value', '값', 'num', '0'],
  ['group', '분류', 'text', '""'],
  ['units', '수량', 'num', '1'],
  ['extra', '추가값', 'num', '0'],
  ['date', '날짜', 'date', '""'],
]
const labels = new Map([
  ['count', '개수'],
  ['sum', '합계'],
  ['mean', '평균'],
  ['min', '최소'],
  ['max', '최대'],
  ['delta', '직전과 차이'],
])

function literal(value, fallback) {
  if (!Number.isFinite(value) || Math.abs(value) > 1e12) return fallback
  // The VM's decimal token grammar does not include exponent notation.
  return String(value).includes('e') ? 'number("' + value + '")' : String(value)
}

function metric(op, data, grouped) {
  const values = grouped ? 'map(it,it[1])' : data
  if (op === 'count') return 'len(' + data + ')'
  if (op === 'delta') {
    const col = grouped ? '[1]' : ''
    return 'len(' + data + ')<2?0:' + data + '[-1]' + col + '-' + data + '[-2]' + col
  }
  const result = op + '(' + values + ')'
  return !grouped && (op === 'min' || op === 'max') ? 'len(' + data + ')?' + result + ':0' : result
}

function report(lines, metrics, group, order) {
  if (group < 0) {
    for (const op of metrics)
      lines.push('show ' + labels.get(op) + ' = ' + metric(op, '_selected', false))
    return
  }
  if (!metrics.length) metrics.push('count')
  const headings = ['분류', ...metrics.map((op) => labels.get(op))]
  const cells = ['it[0][0]', ...metrics.map((op) => metric(op, 'it', true))]
  const table = order ? 'orderBy(_summary,1,' + (order === 'desc') + ')' : '_summary'
  lines.push(
    'let _groups = groupBy(map(_ids,[_rows[it][' + group + '],_values[it]]),1)',
    'let _summary = map(_groups,[' + cells.join(',') + '])',
    'table 분류별 집계 = ' + JSON.stringify(headings) + ',' + table
  )
}

function sampling(lines, pick, draw, count) {
  if (!pick && !draw) return
  lines.push('state _picked = []')
  if (pick) lines.push('button 추첨 if len(_ids)>0 => _picked = _display[pick(_ids)]')
  if (draw) {
    // One flag per observation. Identical display values can be separate
    // tickets. Keep the records and their aggregates intact after a draw.
    lines.push(
      'state _ticket = -1',
      'let _pool = filter(_ids,!_used[it])',
      'button 중복 없이 추첨 if len(_pool)>0 => _ticket = pick(_pool); _picked = _display[_ticket]; _used = set(_used,_ticket,true)',
      'button 추첨 초기화 if includes(_used,true) => _used = repeat(false,len(_rows)); _picked = []'
    )
  }
  lines.push('show 추첨 결과 = _picked')
  if (draw && count) lines.push('show 남은 후보 = len(_pool)')
}

export function rows(g) {
  const slots = (key) => new Set(Array.isArray(g?.[key]) ? g[key] : [])
  const state = slots('state')
  if (!state.has('rows')) return null
  const condition = slots('condition')
  const action = slots('action')
  const calc = slots('calculation')
  const metrics = [...calc].filter((op) => labels.has(op))
  const adjust = [...calc].find((op) => op === 'plus' || op === 'minus')
  const order = [...calc].find((op) => op === 'asc' || op === 'desc')
  const product = calc.has('product')
  const grouped = calc.has('groupBy')
  const budget = condition.has('within') || calc.has('balance')
  const done = state.has('done') || condition.has('pending') || action.has('toggle')
  const draw = action.has('draw')
  const shuffle = action.has('shuffle')

  // Complete missing dependencies without introducing numeric inputs for
  // plain rosters, sampling, completion or counts.
  if (condition.has('unique')) state.add('name')
  if (grouped) state.add('group')
  if (product) state.add('units')
  if (adjust) state.add('extra')
  if (
    product ||
    adjust ||
    budget ||
    calc.has('progress') ||
    condition.has('lower') ||
    condition.has('upper') ||
    metrics.some((op) => op !== 'count')
  )
    state.add('value')
  if (!fields.some(([key]) => state.has(key))) state.add('name')
  const schema = fields.filter(([key]) => state.has(key))
  const column = (key) => schema.findIndex(([k]) => k === key)
  const names = schema.map(([, name]) => name)
  const width = names.length
  const lines = ['app ' + names.join(' · ') + ' 기록']
  const ready = ['len(_rows)<' + limit.count]
  const reset = []
  const values = []
  for (const [, name, kind, initial] of schema) {
    lines.push(kind + ' ' + name + ' = ' + initial)
    const value = kind === 'text' ? 'trim(' + name + ')' : name
    if (kind !== 'num') ready.push(value + '!=""')
    if (kind === 'text') reset.push(name + ' = ""')
    values.push(value)
  }
  const parameter = (label, key, fallback) =>
    lines.push('num ' + label + ' = ' + literal(g.numbers?.[key], fallback))
  if (budget) parameter('예산', 'budget', 100)
  if (calc.has('progress')) parameter('목표', 'goal', 100)
  if (condition.has('lower')) parameter('하한', 'lower', 0)
  if (condition.has('upper')) parameter('상한', 'upper', 100)

  const effective = (source) => {
    const ref = (key) => (source ? source + '[' + column(key) + ']' : names[column(key)])
    if (!state.has('value')) return '1'
    let expr = ref('value')
    if (adjust) expr = '(' + expr + (adjust === 'minus' ? '-' : '+') + ref('extra') + ')'
    return product ? expr + '*' + ref('units') : expr
  }
  // Include the layout in the initializer so VM forks only transfer rows
  // between compatible schemas. Store raw values for reversible projections.
  const layout = names.slice()
  if (done) layout.push('완료')
  if (draw) layout.push('추첨')
  if (shuffle) layout.push('순서')
  const empty = 'slice(' + JSON.stringify(layout) + ',0,0)'
  lines.push('state _rows = ' + empty, 'let _values = map(_rows,' + effective('it') + ')')
  if (done) values.push('false')
  const alerts = []
  if (condition.has('unique')) {
    lines.push('let _duplicate = find(_rows,it[0]==trim(항목))>=0')
    ready.push('!_duplicate')
    alerts.push('alert _duplicate => "이미 등록한 항목입니다."')
  }
  if (condition.has('within')) {
    lines.push('let _over = sum(_values)+' + effective('') + '>예산')
    ready.push('!_over')
    alerts.push('alert _over => "추가하면 예산을 초과합니다."')
  }
  if (calc.has('progress')) alerts.push('alert 목표<=0 => "목표를 0보다 크게 설정하세요."')
  if (condition.has('lower') && condition.has('upper'))
    alerts.push('alert 하한>상한 => "하한이 상한보다 큽니다."')
  const add = []
  const remove = []
  if (draw) {
    lines.push('state _used = ' + empty)
    add.push('_used = append(_used,false)')
    remove.push('_used = remove(_used,_history[i])')
  }
  remove.push('_rows = remove(_rows,_history[i])')
  if (shuffle) {
    lines.push('state _order = ' + empty)
    add.push('_order = append(_order,len(_rows))')
    // In a list, row is the clicked position even inside a nested map
    // where i now denotes the current loop index.
    remove.push('_order = map(remove(_order,i),it>_history[row]?it-1:it)')
  }
  add.push('_rows = append(_rows,[' + values.join(',') + '])', ...reset)
  lines.push('button 추가 if ' + ready.join('&&') + ' => ' + add.join('; '))
  if (shuffle) lines.push('button 섞기 if len(_rows)>1 => _order = shuffle(_order)')

  const filters = []
  if (condition.has('pending')) filters.push('!_rows[it][' + width + ']')
  if (condition.has('lower')) filters.push('_values[it]>=하한')
  if (condition.has('upper')) filters.push('_values[it]<=상한')
  const all = 'range(len(_rows))'
  const ids = filters.length ? 'filter(' + all + ',' + filters.join('&&') + ')' : all
  const raw = done ? 'slice(it,0,' + width + ')' : 'it'
  const display = product || adjust ? raw + '+[_values[i]]' : raw
  lines.push(
    'let _history = ' + (shuffle ? '_order' : all),
    'let _display = map(_rows,' + display + ')',
    'let _ids = ' + ids,
    'let _selected = map(_ids,_values[it])'
  )
  sampling(lines, action.has('pick'), draw, calc.has('count'))
  lines.push(...alerts)
  report(lines, metrics, grouped ? column('group') : -1, order)
  if (calc.has('balance'))
    lines.push('show 잔액 = 예산-sum(' + (condition.has('within') ? '_values' : '_selected') + ')')
  if (calc.has('progress')) lines.push('meter 달성률 = 목표>0?sum(_selected)/목표:0')
  if (!grouped && (filters.length || order || product || adjust)) {
    const headers = product || adjust ? [...names, '계산값'] : names
    let sorted = '_ids'
    if (order) {
      let rank = '_values[it]'
      if (!state.has('value')) {
        lines.push('let _rank = sort(unique(map(_rows,it[0])))')
        rank = 'index(_rank,_rows[it][0])'
      }
      sorted = 'map(orderBy(map(_ids,[' + rank + ',it]),0,' + (order === 'desc') + '),it[1])'
    }
    lines.push(
      'table 선택한 기록 = ' + JSON.stringify(headers) + ',map(' + sorted + ',_display[it])'
    )
  }
  // Completion and deletion stay available even for filtered-out records.
  if (done) {
    const row = '_rows[_history[i]]'
    lines.push(
      'list 완료 전환 = map(_history,[_rows[it][' +
        width +
        ']?"✓":"○"]+_display[it]) => _rows = set(_rows,_history[i],set(' +
        row +
        ',' +
        width +
        ',!' +
        row +
        '[' +
        width +
        ']))'
    )
  }
  lines.push('list 입력 기록 · 누르면 삭제 = map(_history,_display[it]) => ' + remove.join('; '))
  const source = lines.join('\n')
  return isProgram(source) ? source : null
}
