import { check, size, encode } from '../../relations/codec.js'
import { lower } from '../../relations/lower.js'

const metrics = { sum: '합계', mean: '평균', high: '최댓값', low: '최솟값', count: '건수' }
const grouped = { sum: 'gSum', mean: 'gMean', high: 'gHigh', low: 'gLow', count: 'gCount' }
const names = {
  add: '합산',
  sub: '차이',
  mul: '곱',
  div: '비율',
  minutes: '분',
  clock: '시각',
  elapsed: '경과분',
  shift: '날짜',
  abs: '절댓값',
  ceil: '올림',
  floor: '몫',
  round: '반올림',
  min: '인정분',
  max: '잔여',
  weekdays: '평일수',
  day: '일자',
  rank: '순위',
  if: '반영값',
  joinSum: '대응합계',
  gCount: '건수',
}

// A row is projected to a value and an optional predicate. Aggregation changes
// the scope of both. Constants are shared, column identity is preserved.
export function render(p, defer = false) {
  const slots = [],
    constants = new Map(),
    stored = [],
    used = new Set(['결과', '삭제', '수정', '저장'])
  const emit = (op, label, ...args) => slots.push([op, label, ...args]) - 1
  const fn = (op, ...args) => emit(op, names[op] ?? '', ...args)
  function number(x) {
    if (!constants.has(x)) constants.set(x, emit('const', '', x))
    return constants.get(x)
  }
  function field(type, name) {
    let base = name || '값',
      label = base,
      i = 2
    while (used.has(label)) label = base + i++
    used.add(label)
    const id = type === 'num' ? emit(type, label, 0) : emit(type, label)
    stored.push(id)
    return id
  }
  const { s, write, n, dates, times, flags, output, rank, reduction } = p
  const key = p.key && field(p.key, p.key === 'date' ? '날짜' : p.named)
  const category =
    p.split || p.twin || p.category
      ? field('text', p.split ? '명단' : p.twin ? '상대' : (p.categoryName ?? '분류'))
      : null
  const days = Array.from({ length: dates }, (_, i) =>
    field('date', i ? '종료일' : dates === 2 ? '시작일' : '기준일')
  )
  const clocks = Array.from({ length: times }, (_, i) => field('time', i ? '종료시각' : '시작시각'))
  const nums = Array.from({ length: n }, (_, i) =>
    field(
      'num',
      i === 0 && times
        ? times === 1
          ? '소요분'
          : /인원/.test(s)
            ? '인원'
            : '휴식분'
        : i === 0 && dates
          ? '일수'
          : p.names[i]
    )
  )
  const bool = Array.from({ length: flags }, (_, i) =>
    field('check', (p.checks[i] || '조건' + (i + 1)).replace(/받$/, '받음') + '여부')
  )
  check(stored.length && stored.length <= 6 && !(write === 'upsert' && key === null))
  check(['append', 'upsert'].includes(write) && ['list', 'table', 'show'].includes(output))
  check(!p.weighted || n >= 2)
  const root = emit(write, '저장', ...stored)
  let r = root,
    k = p.category ? category : key
  const pos = (x) => fn('max', x, number(0))
  const diff = (x, y) => fn('sub', x, y)
  const sum = (x, y) => fn('add', x, y)
  const div = (x, y) => fn('div', x, y)
  const ratio = (x, y) => div(fn('mul', x, number(100)), y)
  const either = p.either ? 'or' : 'and'
  const filter = (test) => {
    r = fn('where', r, test)
  }
  const group = (op, ...vals) => {
    check(k != null)
    r = emit(grouped[op], metrics[op], r, k, ...vals)
    return op === 'count' ? r : vals[0]
  }
  const fold = (op, src, value) =>
    op === 'count' ? emit(op, metrics[op], src) : emit(op, metrics[op], src, value)
  const [x, y, z] = nums
  const [c, c2] = p.values
  let value = x
  let predicate
  if (p.split) {
    r = emit('explode', '항목', r, k, category)
    k = r
    if (n) value = fn('joinSum', r, root, key, x)
  } else if (p.twin) {
    r = fn('mirror', r, k, category, x, y)
    if (/승률|이긴비율/.test(s)) value = fn('if', fn('gt', x, y), number(100), number(0))
    else if (/승점/.test(s)) value = fn('case', x, y, number(c ?? 3), number(c2 ?? 1), number(0))
  } else if (times === 2) {
    value = fn('elapsed', ...clocks)
    if (n) value = /인원/.test(s) ? div(value, x) : pos(diff(value, x))
  } else if (times === 1) {
    const start = fn('minutes', clocks[0])
    let end = sum(start, x)
    if (c) end = /앞|전(?:에|으)|일찍/.test(s) ? diff(end, number(c)) : sum(end, number(c))
    value = rank ? end : fn('clock', end)
  } else if (dates === 2) {
    const [a, b] = days
    const weekend = /주말|토요일|일요일/.test(s)
    if (!weekend && /평일|요일/.test(s)) value = fn('weekdays', a, b)
    else {
      value = diff(fn('day', b), fn('day', a))
      if (weekend || p.inclusive) value = sum(value, number(1))
      if (weekend) {
        // Keep each expanded Flow expression within the VM token budget.
        // A self join preserves each row exactly when the stored key is unique.
        if (write === 'upsert') value = r = fn('joinSum', r, r, key, value)
        value = diff(value, fn('weekdays', a, b))
      }
    }
  } else if (dates === 1) {
    if (n) value = fn('shift', days[0], p.shiftFirst ? diff(x, number(1)) : x)
    else value = rank ? fn('day', days[0]) : days[0]
  } else if (n >= 2 && !p.threshold && !p.weighted) {
    if (p.compared) {
      predicate = fn('gt', x, y)
      value = p.countFailures ? number(1) : diff(x, y)
    } else {
      value =
        p.arithmetic === 'ratio'
          ? ratio(y, x)
          : p.arithmetic === 'reverse'
            ? diff(y, x)
            : fn(p.arithmetic, x, y)
      if (z != null) value = fn(p.arithmetic === 'add' ? 'add' : 'sub', value, z)
    }
    if (p.absolute) value = fn('abs', value)
  }
  if (flags) {
    const bits = bool.map((b, i) =>
      p.invert === 'all' ||
      (p.invert === 'last' && i === flags - 1) ||
      (p.invert === 'first' && i === 0)
        ? fn('not', b)
        : b
    )
    const test = bits.reduce((a, b) => fn(p.logic, a, b))
    if (p.conditional === 'filter' || !n)
      predicate = predicate === undefined ? test : fn(either, predicate, test)
    else {
      const contribution =
        p.conditional === 'half'
          ? div(value, number(2))
          : p.conditional === 'negate'
            ? diff(number(0), value)
            : number(0)
      value = fn('if', test, contribution, value)
    }
  }
  if (predicate !== undefined) {
    if (p.retainZeros) value = fn('if', predicate, value, number(0))
    else filter(predicate)
  }
  function transform(v) {
    switch (p.transform) {
      case 'fee':
        return fn('mul', fn('ceil', div(pos(diff(v, number(c))), number(c2))), number(p.values[2]))
      case 'free':
        return pos(diff(v, number(c)))
      case 'cap':
        return fn('min', v, number(c))
      case 'ceil':
      case 'floor':
        return fn(p.transform, div(v, number(c)))
      case 'mod':
        return diff(v, fn('mul', fn('floor', div(v, number(c))), number(c)))
      default:
        return v
    }
  }
  function restrict(v) {
    if (p.between && c2 != null) {
      const strict = /끝값.*빼|경계.*빼|포함하지/.test(s)
      const explicit = /이상|초과|이하|미만/.test(s)
      filter(
        fn(
          'and',
          fn(strict ? 'gt' : explicit ? p.cmp : 'ge', v, number(c)),
          fn(strict ? 'lt' : explicit ? p.cmp2 : 'le', v, number(c2))
        )
      )
    } else if (n >= 2 && c2 != null)
      filter(fn(either, fn(p.cmp, x, number(c)), fn(p.cmp2 ?? p.cmp, y, number(c2))))
    else filter(fn(p.cmp, n >= 2 ? x : v, number(c)))
  }
  if (!p.after) value = transform(value)
  if (p.threshold && !p.after && !p.postRank) restrict(value)
  if (p.range) {
    const rhs = p.average ? 'mean' : 'low'
    if (p.grouped) {
      const other = fn(grouped[rhs], r, k, value)
      group('high', value)
      r = fn('joinSum', r, other, k, value)
      value = diff(value, r)
    } else value = diff(fold('high', r, value), fold(rhs, r, value))
  } else if (p.weighted) {
    if (p.grouped) {
      group('sum', x, y)
      value = ratio(y, x)
    } else value = ratio(fold('sum', r, y), fold('sum', r, x))
  } else if (p.grouped) {
    const op = p.retainZeros ? 'sum' : reduction
    value = op === 'count' ? group(op) : group(op, value)
    if (p.share) value = diff(value, fold('mean', r, value))
  }
  if (p.after) value = transform(value)
  if (p.clamp && !['free', 'cap'].includes(p.transform)) value = pos(value)
  if (p.threshold && p.after && !p.postRank) restrict(value)
  if (rank) {
    r = fn(rank, r, p.threshold && n >= 2 ? y : value)
    if (p.postRank && p.threshold) restrict(value)
  }
  if (p.order) {
    r = fn('rank', r, value)
  }
  if (p.goal && output !== 'show') value = pos(diff(number(c), value))
  if (output === 'show') {
    if (!(p.weighted || p.range) || p.grouped)
      value = fold(p.grouped ? (p.outer ?? 'count') : reduction, r, value)
    if (p.goal) value = pos(diff(number(c), value))
    emit('show', '결과', value)
  } else if (output === 'list') {
    emit('list', '결과', r, k ?? value)
  } else {
    const cols = [k, value, p.order ? r : null].filter(
      (a, i, cols) => a != null && cols.indexOf(a) === i
    )
    check(cols.length >= 2)
    emit('table', '결과', r, ...cols)
  }
  if (write === 'append' && slots.length < size - 1) emit('edit', '수정', root)
  if (slots.length < size) emit('remove', '삭제', root)
  const title =
    (p.key === 'date' ? '날짜' : p.key ? p.named : '기록') +
    ' ' +
    (rank
      ? rank === 'top'
        ? '최고 항목'
        : '최저 항목'
      : output === 'show'
        ? metrics[reduction]
        : output === 'list'
          ? '목록'
          : '집계표')
  const packet = encode(title, slots)
  if (!defer) lower(packet)
  return { title, slots }
}
