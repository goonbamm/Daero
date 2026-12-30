// The planner supplies roles and values only. All syntax is owned by the
// compiler. probe() runs the result on a fresh VM before the caller accepts it.
const reductions = {
  high: '최댓값',
  low: '최솟값',
  sum: '합계',
  mean: '평균',
  count: '건수',
  raw: '목록',
  distinct: '중복 없는 목록',
}
const calculations = { x: '', add: '+', sub: '-', mul: '*', div: '/' }
const comparisons = { any: '', ge: '>=', gt: '>', lt: '<', le: '<=' }
const descriptions = { ge: '이상', gt: '초과', lt: '미만', le: '이하' }
const decimal = (n) =>
  Number.isFinite(n) && Math.abs(n) <= 1e12 && /^-?\d+(?:\.\d+)?$/.test(String(n))
const onOff = (s) => s === 'yes' || s === 'no'
const token = (t, map) => typeof t === 'string' && Object.hasOwn(map, t)
const program = (lines) => [{ type: 'program', source: lines.filter(Boolean).join('\n') }]

function counter({ step, goal, unit }) {
  if (!decimal(step) || step <= 0) return null
  if (goal != null && (!decimal(goal) || goal <= 0)) return null
  const u = typeof unit === 'string' && /^[가-힣a-zA-Z%]{1,10}$/.test(unit) ? unit : '회'
  const maximum = Math.min(1e12, Math.floor(1e12 / step))
  const gain = '한 번에 ' + step + u
  return program([
    'app ' + (goal ? '목표 달성' : '누적 기록'),
    'section ' + gain + (goal ? ' · 목표 ' + goal + u : ''),
    'state _count = 0',
    'button 한 번 추가 if _count<' + maximum + ' => _count+=1',
    'button 한 번 빼기 if _count>0 => _count-=1',
    'let _total = _count*' + step,
    'show 누적 · ' + u + ' = _total',
    goal && 'meter 진행률 = min(_total,' + goal + ')/' + goal,
    goal && 'alert _total>=' + goal + ' => "목표 달성"',
  ])
}

// Generate the same field references at entry, editing and filtering time.
function fields(labels, hasKey, numbers, flag) {
  const used = new Set(['결과', '추가', '저장', '수정', '삭제'])
  const names = [],
    declarations = []
  function add(kind, suggested, fallback, initial) {
    const stem =
      typeof suggested === 'string' && /^[가-힣]{1,18}$/.test(suggested) ? suggested : fallback
    let name = stem
    for (let i = 2; used.has(name); i++) name = stem + i
    used.add(name)
    names.push(name)
    declarations.push(kind + ' ' + name + ' = ' + initial)
    return name
  }
  const key = hasKey && add('text', labels?.key, '이름', '""')
  const nums = Array.from({ length: numbers }, (_, i) =>
    add('num', labels?.nums?.[i], i ? '비교값' : '수치', '0')
  )
  const check = flag !== 'no' && add('check', labels?.flag, '해당여부', 'false')
  return { key, nums, check, names, declarations }
}

function fold(reduce, rows, value) {
  if (reduce === 'count') return 'len(' + rows + ')'
  const vector = 'map(' + rows + ',' + value + ')'
  if (reduce === 'mean' || reduce === 'sum') return reduce + '(' + vector + ')'
  const op = reduce === 'high' ? 'max' : 'min'
  return '(len(' + rows + ')?' + op + '(' + vector + '):0)'
}

function records(p) {
  const { write, map, flag, reduce, where, window, n, limit } = p
  if (
    !onOff(p.key) ||
    !onOff(p.group) ||
    !['no', 'yes', 'negative'].includes(flag) ||
    !['append', 'upsert'].includes(write) ||
    !['all', 'last'].includes(window) ||
    !token(reduce, reductions) ||
    !token(map, calculations) ||
    !token(where, comparisons) ||
    (where !== 'any' && !decimal(limit)) ||
    (window === 'last' && (!Number.isInteger(n) || n < 1 || n > 6))
  )
    return null
  const upsert = write === 'upsert',
    grouped = p.group === 'yes'
  const listing = reduce === 'raw' || reduce === 'distinct'
  const hasKey = p.key === 'yes'
  const measure = where !== 'any' || (!listing && reduce !== 'count')
  if (
    ((upsert || grouped || listing) && !hasKey) ||
    (listing && grouped) ||
    (!measure && map !== 'x')
  )
    return null
  const numbers = !measure ? 0 : map === 'x' ? 1 : 2
  const { key, nums, check, names, declarations } = fields(p.labels, hasKey, numbers, flag)
  if (!names.length) return null

  // State migration between previews is safe only when the row schema matches.
  const schema = JSON.stringify(write + ':' + declarations.join('|'))
  const init = 'repeat(' + schema + ',0)'
  const row = '[' + names.map((s) => (s === key ? 'trim(' + key + ')' : s)).join(',') + ']'
  const ready = [
    key && 'trim(' + key + ')!=""',
    map === 'div' && nums[1] + '!=0',
    '(_slot>=0||len(_rows)<256)',
  ]
    .filter(Boolean)
    .join('&&')
  const store = '_rows = _slot<0?append(_rows,' + row + '):set(_rows,_slot,' + row + ')'
  const terms = []
  if (window === 'last') terms.push('최근 ' + n + '건')
  if (check) terms.push(check + (flag === 'negative' ? ' 미표시만' : ' 표시만'))
  if (where !== 'any') terms.push(limit + ' ' + descriptions[where])
  const metric = reductions[reduce]
  const lines = [
    'app ' + (grouped ? key + '별' : key || nums[0] || check) + ' ' + metric,
    terms.length && 'section ' + terms.join(' · '),
    ...declarations,
    'state _rows = ' + init,
    upsert
      ? 'let _slot = index(map(_rows,it[0]),trim(' + key + '))'
      : 'state _slot = len(' + init + ')-1',
    'button ' +
      (upsert ? '저장' : '추가') +
      ' if ' +
      ready +
      ' => ' +
      store +
      (upsert ? '' : '; _slot=-1'),
    'alert len(_rows)>=256 => "기록 한도에 도달했어요."',
    map === 'div' && 'alert ' + nums[1] + '==0 => "나누는 값은 0일 수 없어요."',
  ]

  // Take the requested window before filtering. The output is the only
  // noninteractive readout; the two history lists expose raw saved rows.
  const source = window === 'last' ? 'slice(_rows,-' + n + ')' : '_rows'
  const x = hasKey ? 'it[1]' : 'it[0]'
  const y = hasKey ? 'it[2]' : 'it[1]'
  const value = map === 'x' ? x : '(' + x + calculations[map] + y + ')'
  const predicates = []
  if (check) predicates.push((flag === 'negative' ? '!' : '') + 'it[' + (names.length - 1) + ']')
  if (where !== 'any') predicates.push(value + comparisons[where] + limit)
  const active = predicates.length ? 'filter(' + source + ',' + predicates.join('&&') + ')' : source
  if (listing) {
    const keys = 'map(' + active + ',it[0])'
    lines.push('list 결과 = ' + (reduce === 'distinct' ? 'unique(' + keys + ')' : keys))
  } else if (grouped) {
    const result = 'map(groupBy(' + active + ',1),[it[0][0],' + fold(reduce, 'it', value) + '])'
    lines.push('table 결과 = ' + JSON.stringify([key, metric]) + ',' + result)
  } else {
    lines.push(
      'let _selected = ' + active,
      'show ' + metric + ' = ' + fold(reduce, '_selected', value)
    )
  }

  const load = names.map((v, i) => v + '=it[' + i + ']').join('; ')
  lines.push(
    'list 수정 = _rows => ' + (upsert ? '' : '_slot=i; ') + load,
    'list 삭제 = _rows => _rows=remove(_rows,i)' +
      (upsert ? '' : '; _slot=_slot==i?-1:(_slot>i?_slot-1:_slot)')
  )
  return program(lines)
}

export function compile(plan) {
  if (plan?.mode === 'step') return counter(plan)
  if (plan?.mode === 'record') return records(plan)
  return null
}
