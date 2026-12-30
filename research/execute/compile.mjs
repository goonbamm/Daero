// A small typed IR for local record applications. No text is treated as code.
import { encode, check } from '../relations/codec.js'
import { lower } from '../relations/lower.js'
export const axes = {
  key: ['0', '1'],
  numbers: ['0', '1', '2'],
  flag: ['0', '1'],
  write: ['append', 'upsert'],
  group: ['0', '1'],
  map: ['x', 'sub', 'mul', 'add', 'div', 'positiveDiff'],
  filter: ['none', 'yes', 'no', 'gt', 'ge', 'lt', 'le'],
  reduce: ['sum', 'mean', 'count', 'high', 'low', 'raw', 'distinct'],
}
export function labels(row) {
  const n = (k) => row.fields.filter((x) => x[0] === k).length
  const { write, group, map, filter, reduce } = row.plan
  return {
    key: String(n('text')),
    numbers: String(n('num')),
    flag: String(n('check')),
    write,
    group: String(+group),
    map,
    filter,
    reduce,
  }
}
export const formula = {
  x: '수치',
  sub: '차이',
  add: '합산',
  mul: '곱',
  div: '비율',
  positiveDiff: '초과분',
}
const measures = {
  sum: '합계',
  mean: '평균',
  count: '건수',
  high: '최댓값',
  low: '최솟값',
  raw: '목록',
  distinct: '목록',
}
export function render(y, limit = 0, names = {}) {
  const { write, map, filter, reduce } = y
  const slots = [],
    used = new Set(['저장', '목록', '수정', '삭제', '결과', '추가'])
  const put = (...s) => slots.push(s) - 1
  function field(kind, label) {
    let name = label,
      i = 2
    while (used.has(name)) name = label + i++
    used.add(name)
    return kind === 'num' ? put(kind, name, 0) : put(kind, name)
  }
  const key = y.key === '1' ? field('text', names.key || '이름') : null
  const nums = Array.from({ length: Number(y.numbers) }, (_, i) =>
    field('num', names.nums?.[i] || (i ? '비교값' : '수치'))
  )
  const flag = y.flag === '1' ? field('check', names.flag || '해당여부') : null
  check(slots.length && (write === 'append' || key !== null))
  const root = put(write, write === 'append' ? '추가' : '저장', ...slots.map((_, i) => i))
  let table = root,
    value = nums[0]
  if (map !== 'x') {
    check(nums.length === 2)
    value =
      map === 'positiveDiff'
        ? put('max', formula[map], put('sub', '차이', ...nums), put('const', '', 0))
        : put(map, formula[map], ...nums)
  }
  if (filter !== 'none') {
    let test
    if (['yes', 'no'].includes(filter)) {
      check(flag !== null)
      test = filter === 'no' ? put('not', '', flag) : flag
    } else {
      check(value !== undefined && Number.isFinite(limit))
      test = put(filter, '', value, put('const', '', limit))
    }
    table = put('where', '', table, test)
  }
  const metric = measures[reduce]
  if (reduce === 'distinct' || reduce === 'raw') {
    check(key !== null)
    if (reduce === 'distinct') table = put('gCount', '건수', table, key)
    put('list', '결과', table, key)
  } else if (y.group === '1') {
    check(key !== null)
    const group = 'g' + reduce[0].toUpperCase() + reduce.slice(1)
    const groupID = put(group, metric, table, key, ...(reduce === 'count' ? [] : [value]))
    put('table', '결과', groupID, key, reduce === 'count' ? groupID : value)
  } else {
    const result = put(reduce, metric, table, ...(reduce === 'count' ? [] : [value]))
    put('show', '결과', result)
  }
  if (write === 'append') put('edit', '수정', root)
  put('remove', '삭제', root)
  const title = (key !== null ? names.key || '항목' : '기록') + ' ' + metric
  const packet = encode(title, slots)
  return { slots, packet, source: lower(packet).source }
}
