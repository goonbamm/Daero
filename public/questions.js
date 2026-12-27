// Turn the answer someone wants into the observations needed to get it.
// A linear-chain model selects unknown spans. Operators attach to those
// spans, never to a table or field from a fixed catalog.
import { lex, observations, decode } from './slots.js'
import { vocab, weights } from './slot-weights.js'
import { isName } from './expr.js'

const known = new Set(vocab)
const operations = new Set(['avg', 'sum', 'max', 'min', 'rate', 'count'])
const link = /별|마다|어느|어떤|에 따|각\s|\b(?:by|per|each|every|across|among|which|between)\b/i
const forbidden =
  /[\d:()[\]{}~$₩/\\]|조건|이상|미만|이하|초과|제외|예측|검색|환율|날씨|환전|현재|실시간|확률|중앙값|목표|표준편차|줄이고|고 싶지|총 얼마|하루에|나눠|가격이 더|싼지|\b(?:health|heart rate|exchange|current|weather|predict|probability|odds|fetch|bank|best price|cheaper|budget|under|less than|more than|median|range|variance|deviation|over|today|except|exclude|convert|percentage of|currency|historical|online|random|save up)\b/i

function fields(text, tokens, path) {
  const slots = []
  for (let i = 0; i < path.length; i++) {
    const role = path[i]
    if (!role) continue
    const start = i
    while (path[i + 1] === role + 1) i++
    const raw = text.slice(tokens[start].start, tokens[i].end).trim().replace(/\s+/g, ' ')
    // A label is copied only as a name. Do not let markup or reserved
    // words cross the code boundary. Reject overlong or uncertain spans.
    if (
      !/^[a-zA-Z가-힣 ]{1,28}$/.test(raw) ||
      /\b(?:the|and|than|of|with|from|for|which|who|we|you|what|when|is|are|how|can|could|my|their|has|have|by|at|in|most|about|please)\b/i.test(
        raw
      ) ||
      /^(?:를|을|의|제일|가장|각|싶어|얼마|중에|중|어느|어떤|알고|있을까|비교|비교해|알려|얼마나)$/.test(
        raw
      )
    )
      return null
    if (tokens.slice(start, i + 1).some((t) => t.cue && t.cue !== 'plus')) return null
    const label = /[a-z]/i.test(raw) ? raw[0].toUpperCase() + raw.slice(1) : raw
    const name = label.replaceAll(' ', '_')
    if (!isName(name)) return null
    slots.push({ key: role === 1, name, label, start, end: i })
  }
  if (!slots.length) return null
  return slots
}

function extract(text) {
  if (!link.test(text) || forbidden.test(text) || text.length > 160) return null
  const ko = /[가-힣]/.test(text)
  const tokens = lex(text)
  if (!tokens.length || tokens.length > 100) return null
  const path = decode(observations(tokens, known), weights)
  const spans = fields(text, tokens, path)
  if (!spans) return null
  const keys = spans.filter((s) => s.key),
    values = spans.filter((s) => !s.key)
  if (!keys.length || !values.length || keys.length > 3 || values.length > 3) return null
  const names = keys.map((k) => k.name)
  if (new Set(names).size !== keys.length || values.some((s) => names.includes(s.name))) return null
  const cues = tokens.filter((t, i) => t.cue && !path[i]).map((t) => t.cue)
  const high = cues.includes('desc') || /(?:제일|가장)\s*(?:많|높|큰|크|긴|길)|\bbest\b/i.test(text)
  const low = cues.includes('asc') || /(?:제일|가장)\s*(?:적|낮|작|짧)|\bworst\b/i.test(text)
  if (high && low) return null
  const rank = high ? 'high' : low ? 'low' : null
  if (rank && values.length > 1) return null
  const group = cues.includes('group') || /에 따|각\s|\beach\b/i.test(text)
  if (!group && !(rank && cues.includes('which'))) return null
  if (cues.includes('which') && !rank) return null
  // A single scalar comparison or a conversion rate often contains "per".
  // Require evidence of a distribution or a comparison across repeated records.
  const explicit = cues.some((t) => operations.has(t))
  if (
    !explicit &&
    !rank &&
    !/비교|다른|다를|차이|달라|얼마나 썼|\b(?:vary|differ|compare)\b/i.test(text)
  )
    return null
  if (!explicit && /\bper\b/i.test(text)) return null
  for (let i = 0; i < tokens.length; i++) {
    const { cue } = tokens[i]
    if (!operations.has(cue)) continue
    // Attach within the same phrase, before or after a noun. A second
    // reduction of the same input can be written by repeating its name.
    const candidates = values.filter((s) => {
      const a = Math.min(i, s.end),
        b = Math.max(i, s.start)
      return (
        b - a <= 5 &&
        !tokens
          .slice(a + 1, b)
          .some(
            (t, j) => path[a + j + 1] || t.word === ',' || t.cue === 'plus' || t.cue === 'group'
          )
      )
    })
    if (candidates.length !== 1 || candidates[0].op) return null
    candidates[0].op = cue === 'avg' ? 'mean' : cue
  }
  const used = new Map()
  for (const v of values) {
    v.op ??= 'sum'
    const prior = used.get(v.name) ?? new Set()
    if (
      prior.has(v.op) ||
      (prior.size && [...prior, v.op].some((x) => x === 'rate' || x === 'count'))
    )
      return null
    prior.add(v.op)
    used.set(v.name, prior)
  }
  return { ko, keys, values, rank }
}

const operationsKo = {
  mean: '평균',
  sum: '합계',
  min: '최소',
  max: '최대',
  count: '횟수',
  rate: '비율 %',
}
const operationsEn = {
  mean: 'Mean',
  sum: 'Total',
  min: 'Minimum',
  max: 'Maximum',
  count: 'Count',
  rate: 'Rate %',
}
function compile({ ko, keys, values, rank }) {
  const tr = (a, b) => (ko ? a : b)
  const lines = []
  const line = (s) => lines.push(s)
  const n = keys.length
  const names = keys.map((k) => k.name)
  const fields = new Map()
  const headers = keys.map((k) => k.label)
  const checks = ['len(_records)<100']
  const record = []
  for (const key of names) {
    line('text ' + key + ' = ""')
    checks.push('len(trim(' + key + '))>0 && len(trim(' + key + '))<=40')
    record.push('trim(' + key + ')')
  }
  const expressions = keys.map((_, i) => 'it[0][' + i + ']')
  const hasCount = values.some((v) => v.op === 'count')
  if (!hasCount) {
    headers.push(tr('기록 수', 'Rows'))
    expressions.push('len(it)')
  }
  const axis = expressions.length
  for (const { op, name, label } of values) {
    headers.push(ko ? label + ' ' + operationsKo[op] : operationsEn[op] + ' · ' + label)
    if (op === 'count') {
      expressions.push('len(it)')
      continue
    }
    if (!fields.has(name)) {
      fields.set(name, record.length)
      if (op === 'rate') {
        line('check ' + name + ' = false')
        record.push('(' + name + '?1:0)')
      } else {
        line('num ' + name + ' = 1')
        checks.push('abs(' + name + ')<=1000000000')
        record.push(name)
      }
    }
    const sample = 'map(it,it[' + fields.get(name) + '])'
    const aggregate = op === 'rate' ? '100*mean(' + sample + ')' : op + '(' + sample + ')'
    expressions.push(aggregate)
  }
  line('state _records = []')
  const label =
    hasCount && values.length === 1
      ? tr(values[0].label + ' 한 번 기록', 'Log ' + values[0].label)
      : tr('기록', 'Record')
  line(
    'button ' +
      label +
      ' if ' +
      checks.join(' && ') +
      ' => _records = append(_records,[' +
      record.join(',') +
      '])'
  )
  const caption = tr('그룹별 결과', 'Results by group')
  line('let _groups = groupBy(_records,' + n + ')')
  line('let _stats = map(_groups,[' + expressions.join(',') + '])')
  let results = '_stats'
  if (rank) {
    results = '_ranked'
    line('let _ranked = orderBy(_stats,' + axis + ',' + (rank === 'high') + ')')
    const ordered = rank === 'high' ? tr('가장 높은 값', 'Highest') : tr('가장 낮은 값', 'Lowest')
    const top = 'len(_ranked)>0'
    const match = 'it[' + axis + ']==_ranked[0][' + axis + ']'
    line(
      'show ' +
        tr('해당 그룹', 'Leading group') +
        ' = ' +
        top +
        ' ? map(filter(_ranked,' +
        match +
        '),join(slice(it,0,' +
        n +
        ')," / ")) : "—"'
    )
    line('show ' + ordered + ' = ' + top + ' ? _ranked[0][' + axis + '] : "—"')
  }
  line('table ' + caption + ' = ' + JSON.stringify(headers) + ', ' + results)
  line(
    'alert len(_records)>=100 => "' +
      tr(
        '기록이 100개입니다. 하나를 지우고 추가하세요.',
        '100 rows. Remove a record to add another.'
      ) +
      '"'
  )
  line(
    'alert ' +
      names.map((k) => 'len(trim(' + k + '))>40').join(' || ') +
      ' => "' +
      tr('이름은 40자까지 입력하세요.', 'Use up to 40 characters for each name.') +
      '"'
  )
  line(
    'list ' +
      tr('기록 · 누르면 삭제', 'Records · tap to remove') +
      ' = _records => _records = remove(_records,i)'
  )
  return lines
}

export function question(text) {
  const analysis = extract(text)
  if (!analysis) return null
  const { keys, values, rank } = analysis
  const labels = [
    'groupBy',
    ...keys.map((k) => 'key:' + k.name),
    ...values.map((v) => v.op + ':' + v.name),
  ]
  if (rank) labels.push(rank)
  return {
    lines: compile(analysis),
    confidence: 0.9,
    options: { bindings: new Set(), flags: new Set(labels), equations: new Map() },
  }
}
