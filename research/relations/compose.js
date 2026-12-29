import { encode, check, size } from './codec.js'
import { lower } from './lower.js'

// A binding fixes an edge in a small algebra, not the identity of an app.
// E.g. attach can connect a constraint to a row or to a reduced value,
// independent of whether the constraint filters rows or caps an amount.
export const roles = Object.freeze({
  measure: ['gross', 'net'],
  identity: ['event', 'replace'],
  partition: ['global', 'key'],
  comparison: ['strict', 'inclusive'],
  attach: ['row', 'reduced'],
  effect: ['test', 'cap'],
  reducer: ['sum', 'mean', 'high', 'low', 'count'],
  extreme: ['top', 'bottom'],
})
export const metrics = { sum: '합계', mean: '평균', high: '최댓값', low: '최솟값', count: '건수' }
const by = { sum: 'gSum', mean: 'gMean', high: 'gHigh', low: 'gLow', count: 'gCount' }
export const initialBindings = Object.fromEntries(
  Object.entries(roles).map(([name, a]) => [name, a[0]])
)

// This constructor is shared by the training encoder and the browser.
// No prompt, example ID or expected outcome reaches it.
export function compose(facts, bindings = {}) {
  const { kind, unit, threshold, outer, ranking, secondary } = facts
  check(['date', 'duration', 'number', 'tally'].includes(kind), 'unknown input')
  const e = { ...initialBindings, ...bindings }
  for (const [k, v] of Object.entries(e)) check(roles[k]?.includes(v), 'unknown argument')
  const { measure, identity, partition, comparison, attach, effect, reducer, extreme } = e
  const date = kind === 'date',
    duration = kind === 'duration',
    tally = kind === 'tally'
  const net = duration && measure === 'net'
  const keyed = partition === 'key'
  const needKey = facts.named || keyed || identity === 'replace' || date || tally
  const label = facts.keyName || '이름'
  const clipped = !date && threshold != null && effect === 'cap'
  const thresholded = threshold != null || date
  const inclusive = comparison === 'inclusive'
  const test = facts.below ? (inclusive ? 'le' : 'lt') : inclusive ? 'ge' : 'gt'
  const op = tally ? 'count' : reducer
  check(!thresholded || clipped || attach === 'row' || keyed, 'predicate has no row')
  check(!outer || keyed || date, 'outer requires a partition')
  check(!ranking || keyed, 'winner requires a partition')
  check(!date || !keyed, 'date selection')
  check(!secondary || secondary !== op, 'duplicate metric')
  const s = []
  const emit = (...node) => s.push(node) - 1
  const input = (type, name) => (type === 'num' ? emit('num', name, 0) : emit(type, name))
  const key = needKey ? input('text', label) : null
  const columns = needKey ? [key] : []
  let value, valid, thresholdSlot, reference
  if (date) {
    value = input('date', facts.dateName || '날짜')
    columns.push(value)
    reference = input('date', '기준일')
    thresholdSlot = reference
  } else if (duration) {
    const start = input('time', '시작'),
      end = input('time', '종료')
    columns.push(start, end)
    value = emit('elapsed', '경과분', start, end)
    if (net) {
      const rest = input('num', '휴식분')
      columns.push(rest)
      value = emit('sub', '순시간분', value, rest)
      const smaller = emit('min', '', rest, value)
      valid = emit('nonnegative', '', smaller)
    }
  } else if (!tally) {
    value = input('num', unit)
    columns.push(value)
  }
  const write = identity === 'replace' ? 'upsert' : 'append'
  const root = emit(write, write === 'upsert' ? '저장' : '추가', ...columns)
  if (valid != null) emit('guard', '', root, valid)
  let rows = root,
    metric = op
  if (!date && thresholded) thresholdSlot = emit('const', '', threshold)
  function constrain(v) {
    if (clipped) return emit('min', '상한 적용', v, thresholdSlot)
    const matches = emit(test, '', v, thresholdSlot)
    rows = emit('where', '', rows, matches)
    return v
  }
  if (thresholded && (attach === 'row' || date)) value = constrain(value)
  if (date) {
    if (outer === 'count') emit('show', '건수', emit('count', '', rows))
    else emit('list', '해당 목록', rows, key)
  } else if (keyed) {
    const sourceRows = rows
    function group(m) {
      const table =
        m === 'count'
          ? emit('gCount', '건수', sourceRows, key)
          : emit(by[m], '', sourceRows, key, value)
      return [table, m === 'count' ? table : value]
    }
    let [grouped, result] = group(op)
    rows = grouped
    if (thresholded && attach === 'reduced') result = constrain(result)
    if (outer) {
      const scalar = outer === 'count' ? emit('count', '', rows) : emit(outer, '', rows, result)
      emit('show', outer === 'count' ? '대상 수' : '그룹 ' + metrics[outer], scalar)
    } else if (ranking) {
      const winners = emit(extreme, '', rows, result)
      emit('list', extreme === 'top' ? '최고 항목' : '최저 항목', winners, key)
    }
    emit('table', label + '별 ' + metrics[op], rows, key, result)
    if (secondary) {
      const [second, score] = group(secondary)
      emit('table', label + '별 ' + metrics[secondary], second, key, score)
    }
  } else {
    const reduce = (m) => (m === 'count' ? emit('count', '', rows) : emit(m, '', rows, value))
    let scalar = reduce(op)
    if (thresholded && attach === 'reduced') scalar = constrain(scalar)
    emit('show', metrics[op], scalar)
    if (secondary) emit('show', metrics[secondary], reduce(secondary))
  }
  // Leave a visible record of each action. Editing reads a selected entry
  // back into the same controls. Keyed tables update by resubmitting the key.
  if (write === 'append' && s.length < size) emit('edit', '수정', root)
  if (s.length < size) emit('remove', '삭제', root)
  const subject = date ? '날짜' : duration ? '시간' : tally ? label : unit
  const title =
    facts.title ||
    (date ? '기한 확인' : (keyed ? label + '별 ' : '') + subject + ' ' + metrics[metric])
  return encode(title, s)
}

export function realize(facts, bindings) {
  const packet = compose(facts, bindings)
  return { packet, ...lower(packet) }
}
