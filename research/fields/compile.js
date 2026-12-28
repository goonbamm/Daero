// The question supplies names and filter literals. All code fragments,
// comparison symbols and event handlers come from this bounded compiler.
import { validQuery } from './parse.js'
import { numeric } from './tokens.js'
import { programLimit } from '../../public/program.js'

const quote = (s) => JSON.stringify(s)
const slug = (s) => s.replace(/[ -]/g, '_')
const koOps = {
  list: '조회',
  count: '건수',
  min: '최솟값',
  max: '최댓값',
  mean: '평균',
  sum: '합계',
}
const enOps = {
  list: 'Lookup',
  count: 'Count',
  min: 'Minimum',
  max: 'Maximum',
  mean: 'Average',
  sum: 'Total',
}
const koTest = { '=': '일치', '>': '초과', '<': '미만', '>=': '이상', '<=': '이하' }
const enTest = { '=': 'Equal', '>': 'Above', '<': 'Below', '>=': 'Min', '<=': 'Max' }

export function layout(query, ko = false) {
  if (!validQuery(query)) return null
  const { target, op, where } = query
  const name = (ko ? koOps : enOps)[op]
  const column = (label, kind, initial) => ({
    label,
    kind,
    initial,
    key: (ko ? '입력_' : 'Row_') + slug(label),
  })
  const targetField = target
    ? column(target, op === 'list' ? 'text' : 'num', op === 'list' ? '' : 0)
    : null
  const filters = where.map(({ column: raw, cmp, value }) => {
    const isNum = numeric(value)
    const kind = isNum ? 'num' : 'text'
    const initial = isNum ? Number(value) : value
    const entry = column(raw, kind, initial)
    return { ...entry, cmp, filter: (ko ? koTest : enTest)[cmp] + '_' + slug(raw) }
  })
  const columns = targetField ? [targetField, ...filters] : filters
  const summary = target ? name + ' · ' + target : name
  return { name, summary, columns, filters }
}

export function compile(query, ko = false) {
  const shape = layout(query, ko)
  if (!shape) return null
  const { summary, columns, filters } = shape
  const { op } = query
  const tr = (a, b) => (ko ? a : b)
  const actionable = columns
    .map((x) =>
      x.kind === 'num'
        ? 'abs(' + x.key + ')<=999999999'
        : 'len(trim(' + x.key + '))>0&&len(trim(' + x.key + '))<=80'
    )
    .join('&&')
  const actual = columns.map((x) => (x.kind === 'num' ? x.key : 'trim(' + x.key + ')'))
  const set = columns.map((x, i) => x.key + '=_rows[i][' + i + ']')
  const offset = columns.length - filters.length
  const prepared = []
  const cond = filters.map((x, i) => {
    const slot = 'it[' + (i + offset) + ']'
    if (x.kind === 'text') {
      // Normalize the filter once. Repeating it for every record can exhaust
      // the work budget with 100 records of long, case-expanding Unicode.
      prepared.push('let _test' + i + ' = lower(trim(' + x.filter + '))')
      return 'lower(' + slot + ')==_test' + i
    }
    return slot + (x.cmp === '=' ? '==' : x.cmp) + x.filter
  })
  const results = []
  if (op === 'list') {
    results.push(
      'table ' +
        tr('조건에 맞는 값', 'Matches') +
        ' = ' +
        quote([query.target]) +
        ', map(_found,[it[0]])'
    )
  } else if (op === 'count') {
    results.push('show ' + summary + ' = len(_found)')
  } else {
    const fn = { min: 'min', max: 'max', mean: 'mean', sum: 'sum' }[op]
    results.push(
      'let _numbers = map(_found,it[0])',
      'show ' + summary + ' = len(_numbers)>0?' + fn + '(_numbers):"—"'
    )
  }
  const valid = 'let _filled = ' + actionable
  const source = [
    'app ' + summary,
    'state _rows = []',
    'state _edit = -1',
    'section ' + tr('기록할 값', 'Enter a record'),
    ...columns.map(({ kind, key, initial }) => kind + ' ' + key + ' = ' + quote(initial)),
    valid,
    'let _new = [' + actual.join(',') + ']',
    'button ' +
      tr('기록', 'Add') +
      ' if _filled&&_edit<0&&len(_rows)<100 => _rows=append(_rows,_new)',
    'button ' +
      tr('수정 저장', 'Save') +
      ' if _filled&&_edit>=0 => _rows=set(_rows,_edit,_new); _edit=-1',
    'button ' + tr('수정 취소', 'Cancel') + ' if _edit>=0 => _edit=-1',
    'button ' +
      tr('선택한 기록 삭제', 'Remove') +
      ' if _edit>=0 => _rows=remove(_rows,_edit); _edit=-1',
    'alert len(_rows)>=100 => ' + quote(tr('최대 100건입니다.', '100 records maximum.')),
    'section ' + tr('검색 조건', 'Filter records'),
    ...filters.map(({ kind, filter, initial }) => kind + ' ' + filter + ' = ' + quote(initial)),
    ...prepared,
    'let _found = filter(_rows,' + cond.join('&&') + ')',
    ...results,
    'section ' + tr('원본을 눌러 수정', 'Select a record to edit'),
    'list ' +
      tr('전체 기록', 'Records') +
      ' = map(_rows,join(it," · ")) => _edit=i; ' +
      set.join('; '),
  ].join('\n')
  return source.length <= programLimit ? source : null
}
