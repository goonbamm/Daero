// Turn the answer someone wants into the observations needed to get it.
// A linear-chain model selects unknown spans. Operators attach to those
// spans, never to a table or field from a fixed catalog.
import { lex, observations, decode } from './slots.js'
import { vocab, weights } from './slot-weights.js'
import { isName } from './expr.js'

const known = new Set(vocab)
const operations = new Set(['avg', 'sum', 'max', 'min', 'rate', 'count'])
const link =
  /별|마다|어느|어떤|누가|누구의|에 따|각\s|\b(?:by|per|each|every|different|across|among|which|between|who)\b/i
const forbidden =
  /[\d:()[\]{}~$₩/\\]|조건|금리|수익률|증가율|감소율|비중|이자율|성장률|할인율|변화율|세율|이상|미만|이하|초과|제외|예측|검색|환율|날씨|환전|현재|실시간|확률|중앙값|목표|표준편차|줄이고|고 싶지|총 얼마|하루에|나눠|가격이 더|싼지|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|top|web|live|online|interest rate|hourly rate|growth rate|cheapest|health|heart rate|exchange|current|weather|predict|probability|odds|fetch|bank|best (?:price|value|deal)|per (?:person|head|share)|between .+ and |cheaper|budget|under|less than|more than|median|range|variance|deviation|over|today|except|exclude|convert|percentage of|currency|historical|random|save up)\b/i

function fields(text, tokens, path) {
  const slots = []
  for (let i = 0; i < path.length; i++) {
    const role = path[i]
    if (!role) continue
    const start = i
    while (path[i + 1] === role + 1) i++
    // Some English nouns are also verbs. At the end of a measurement
    // phrase, a nominal suffix belongs to that field ("power use").
    let end = tokens[i].end
    if (
      role === 3 &&
      !path[i + 1] &&
      /^(?:use|change|cost|level|amount|time|score)$/.test(tokens[i + 1]?.word) &&
      (!tokens[i + 2] ||
        ['group', 'plus'].includes(tokens[i + 2].cue) ||
        tokens[i + 2].word === ',')
    )
      end = tokens[i + 1].end
    // A final syllable can be either a Korean particle or part of the
    // noun. In front of another particle, or at a bare noun ending, keep
    // ambiguous measurement suffixes with their stem.
    const tail = text.slice(end)
    if (
      role === 3 &&
      /[가-힣]/.test(text[end - 1]) &&
      (/^[량액용치료비점금질값성간](?=[이가은는을를와과의]|[^가-힣]|$)/u.test(tail) ||
        /^[이도](?=[가의는를와](?:[^가-힣]|$))/u.test(tail) ||
        /^도[.,?!]?$/.test(tail) ||
        (/^이[.,?!]?$/.test(tail) && /[길높깊넓차벌굵먹]/.test(text[end - 1])))
    )
      end++
    const raw = text.slice(tokens[start].start, end).trim().replace(/\s+/g, ' ')
    // A label is copied only as a name. Do not let markup or reserved
    // words cross the code boundary. Reject overlong or uncertain spans.
    if (
      !/^[a-zA-Z가-힣 ]{1,28}$/.test(raw) ||
      /\b(?:a|an|the|am|us|comes|often|and|than|of|with|from|for|which|who|we|you|what|when|is|are|how|can|could|my|their|has|have|by|at|in|most|about|please)\b/i.test(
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

function extract(text, interim) {
  if (!link.test(text) || forbidden.test(text) || text.length > 160) return null
  const ko = /[가-힣]/.test(text)
  // Keep the whole utterance for the title and safety checks. Strip
  // conversational framing only before an explicit question word.
  if (ko)
    text = text
      .replace(
        /^.*?(?:할 때|했을 때|할때|라면|할 때마다|에서|다면|으로|는데|하고 나서)[, ]+(?=어느|어떤|누가|누구의)/u,
        ''
      )
      .replace(/([가-힣])\s+별(?:로)?[.]?\s+/g, (_, left) => left + '별 ')
      .replace(/\s*(별로|마다|별)\.\s+/g, '$1 ')
  const person = /^누가\s|^누구의\s|^who\s/i.test(text)
  if (person)
    text = text
      .replace(/^누가\s+/, '어느 이름이 ')
      .replace(/^누구의\s+/, '어느 이름의 ')
      .replace(/^who\s+/i, 'which name ')
  const tokens = lex(text)
  if (!tokens.length || tokens.length > 100) return null
  const path = decode(observations(tokens, known), weights)
  // An inflected superlative after a closed measurement contributes the
  // ordering. Avoid inventing a second measure out of its adjective.
  const suffix =
    ko && /[이가은는]\s*((?:가장|제일)\s*(?:많|높|큰|크|클|긴|길|적|낮|작|짧)[가-힣]*)/.exec(text)
  if (suffix && tokens.some((t) => t.cue === 'which')) {
    const end = suffix.index + suffix[0].length
    const start = end - suffix[1].length
    for (const [i, t] of tokens.entries()) {
      if (t.start >= start && t.start < end) path[i] = 0
    }
  }
  const spans = fields(text, tokens, path)
  if (!spans) return null
  const keys = spans.filter((s) => s.key),
    values = spans.filter((s) => !s.key)
  if (!keys.length || !values.length || keys.length > 3 || values.length > 3) return null
  const names = keys.map((k) => k.name)
  if (new Set(names).size !== keys.length || values.some((s) => names.includes(s.name))) return null
  const cues = tokens.filter((t, i) => t.cue && !path[i]).map((t) => t.cue)
  const high =
    cues.includes('desc') || /(?:제일|가장)\s*(?:많|높|큰|크|클|긴|길)|\bbest\b/i.test(text)
  const low = cues.includes('asc') || /(?:제일|가장)\s*(?:적|낮|작|짧)|\bworst\b/i.test(text)
  if (high && low) return null
  // Korean often names both fields before revealing the sort direction.
  // Only the common part of both answers is known. Require a completed
  // measure and a comparison cue. A clipped final ending in a superlative
  // can still show both extremes, without inventing which one was requested.
  const openOrder = /(?:가장|제일)[.?!]?$/.test(text)
  const completeField =
    interim &&
    /[이가은는]$/.test(text) &&
    (cues.some((c) => operations.has(c)) ||
      /(?:시간|기간|거리|비용|길이|점수|무게|가격)[이가은는]$/.test(text))
  const pending =
    ko && cues.includes('which') && values.length === 1 && (openOrder || completeField)
  const rank = high ? 'high' : low ? 'low' : pending ? 'both' : null
  if (rank && values.length > 1) return null
  if (values.some((v) => /(?:해줘|해져|궁금|싶은|싶어)$/.test(v.label))) return null
  const group =
    cues.includes('group') ||
    /에 따|각\s|\beach\b|\bdifferent [a-z ]{1,38} (?:have|show) different\b/i.test(text)
  if (!group && !(rank && cues.includes('which'))) return null
  if (cues.includes('which') && !rank) return null
  // A single scalar comparison or a conversion rate often contains "per".
  // Require evidence of a distribution or a comparison across repeated records.
  const explicit = cues.some((t) => operations.has(t))
  if (
    !explicit &&
    !rank &&
    !/비교|다른|다를|차이|달라|얼마나 (?:썼|모았|받았|사용|보냈|들었)|\b(?:vary|differ|compare)\b/i.test(
      text
    )
  )
    return null
  if (!explicit && /\b(?:per|between)\b/i.test(text)) return null
  const implicitCount =
    person && !explicit && /(?:을|를)\s*(?:제일|가장)\s*(?:많이|적게)\s*(?:했|한|하)/.test(text)
  for (let i = 0; i < tokens.length; i++) {
    const { cue } = tokens[i]
    if (!operations.has(cue)) continue
    // Attach within the same phrase, before or after a noun. A second
    // reduction of the same input can be written by repeating its name.
    const candidates =
      cue === 'count' && values.length === 1
        ? values
        : values.filter((s) => {
            const a = Math.min(i, s.end),
              b = Math.max(i, s.start)
            return (
              b - a <= 5 &&
              !tokens
                .slice(a + 1, b)
                .some(
                  (t, j) =>
                    path[a + j + 1] || t.word === ',' || t.cue === 'plus' || t.cue === 'group'
                )
            )
          })
    if (candidates.length !== 1 || candidates[0].op) return null
    candidates[0].op = cue === 'avg' ? 'mean' : cue
  }
  const used = new Map()
  for (const v of values) {
    // Unknown measures support an editable calculation. Prefer a mean
    // for an intensive measurement and a sum for accumulated quantities.
    v.op ??= implicitCount
      ? 'count'
      : /시간|기간|온도|점수|무게|거리|길이|크기|가격|연비|품질|달성도|밀도|속도|평점|압력|\b(?:value|score|speed|quality|size|time|length|rating|weight|pressure|rent|height|mileage|duration|temperature|price)\b/i.test(
            v.label
          )
        ? 'mean'
        : 'sum'
    const prior = used.get(v.name) ?? new Set()
    if (
      prior.has(v.op) ||
      (prior.size && [...prior, v.op].some((x) => x === 'rate' || x === 'count'))
    )
      return null
    prior.add(v.op)
    used.set(v.name, prior)
  }
  return { ko, keys, values, rank, optional: !explicit && !implicitCount && values.length === 1 }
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
function compile({ ko, keys, values, rank, optional }) {
  const tr = (a, b) => (ko ? a : b)
  const lines = []
  const line = (s) => lines.push(s)
  const n = keys.length
  const names = keys.map((k) => k.name)
  const fields = new Map()
  const headers = keys.map((k) => k.label)
  const checks = ['len(_records)<100']
  const record = []
  if (values.some((v) => v.op === 'rate'))
    line(
      'section ' +
        tr(
          '한 건씩 기록하세요. 해당하면 체크해 주세요.',
          'One row per attempt. Check if applicable.'
        )
    )
  for (const key of names) {
    line('text ' + key + ' = ""')
    checks.push('len(trim(' + key + '))>0 && len(trim(' + key + '))<=40')
    record.push('trim(' + key + ')')
  }
  const expressions = keys.map((_, i) => 'it[0][' + i + ']')
  const modes = optional ? [...new Set([values[0].op, 'sum', 'mean', 'min', 'max'])] : []
  const choice = tr('집계', 'Calculation')
  const captions = ko ? operationsKo : operationsEn
  const hasCount = values.some((v) => v.op === 'count')
  if (!hasCount) {
    headers.push(tr('기록 수', 'Rows'))
    expressions.push('len(it)')
  }
  const axis = expressions.length
  for (const { op, name, label } of values) {
    headers.push(
      optional ? label : ko ? label + ' ' + operationsKo[op] : operationsEn[op] + ' · ' + label
    )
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
    if (optional) {
      if (name === choice || names.includes(choice)) return null
      line('choice ' + choice + ' = ' + JSON.stringify(modes.map((m) => captions[m])))
      expressions.push(
        modes
          .map(
            (m, i) =>
              (i === modes.length - 1 ? '' : choice + '=="' + captions[m] + '"?') +
              m +
              '(' +
              sample +
              ')'
          )
          .join(':')
      )
    } else expressions.push(aggregate)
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
  if (rank === 'both') {
    // Leave the write schema and action guards unchanged. A later direction
    // is a projection of the same rows and can keep the entire undo history.
    line('let _sorted = orderBy(_stats,' + axis + ',false)')
    for (const [index, label] of [
      ['0', '가장 낮은 그룹'],
      ['-1', '가장 높은 그룹'],
    ]) {
      const match = 'it[' + axis + ']==_sorted[' + index + '][' + axis + ']'
      line(
        'show ' +
          label +
          ' = len(_sorted)>0 ? map(filter(_sorted,' +
          match +
          '),join(slice(it,0,' +
          n +
          ')," / ")) : "—"'
      )
    }
  } else if (rank) {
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

export function question(text, interim = false) {
  const analysis = extract(text, interim)
  if (!analysis) return null
  const { keys, values, rank } = analysis
  const labels = [
    'groupBy',
    ...keys.map((k) => 'key:' + k.name),
    ...values.map((v) => v.op + ':' + v.name),
  ]
  if (rank) labels.push(rank)
  const lines = compile(analysis)
  if (!lines) return null
  return {
    lines,
    // Routing priority for a guarded interim, not a probability.
    confidence: analysis.optional ? 0.78 : 0.9,
    options: { bindings: new Set(), flags: new Set(labels), equations: new Map() },
  }
}

// While speaking, an unclosed noun can still turn into a different
// measurement. This guard never delays a submitted text or final ASR result.
export function questionReady(text, features) {
  if (!features.includes('groupBy')) {
    const grouping =
      /별(?:로)?(?=[ .]|$)|마다.*(?:합계|평균|최고|최저)|(?:누가|어느|어떤).*(?:가장|제일|평균)/.test(
        text
      )
    return !(grouping && features.includes('amount') && !features.includes('target'))
  }
  if (/(?:와|과|이랑|하고|그리고|또는|또|별로|마다|,|\band)$/i.test(text)) return false
  if (/누가.*(?:제일|가장)\s*(?:많이|적게)$/.test(text)) return false
  if (!/[가-힣]/.test(text)) return true
  const words = text.replace(/\s/g, '')
  return !features.some(
    (t) => t.includes(':') && words.endsWith(t.split(':')[1].replaceAll('_', ''))
  )
}
