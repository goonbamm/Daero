import { number, numeral, englishQuantity } from './numbers.js'
import { isProgram } from './program.js'
import { isName } from './expr.js'
import { spatial } from './spatial.js'
import {
  relation,
  relationWords,
  separateInputs,
  requestedNumbers,
  parseMark,
  capturePosition,
} from './relations.js'
import { fromExamples, fromTransitions, fromEvolution } from './induce.js'

// Compile relationships, not application names. Every request gets its own
// symbol table. Unconsumed clauses must never silently succeed on commit.
const koN = new RegExp(
  '(^|\\s)(' +
    numeral.source +
    ')(?:\\s*(개|장|점|번|칸|명|단위|원|씩))?(?=\\s|[,.!?。;]|$|으로|부터|에서|까지|이면|만큼|이하|이상|미만|보다|로|줄|늘|행|열|배)',
  'g'
)
const englishN =
  /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?\b/gi
const ident = '[\\p{L}_][\\p{L}\\p{N}_]{0,31}'
const num = '[-+]?\\d+(?:\\.\\d+)?'
// Patterns are constants from this file, never assembled from user input.
const patterns = new Map()
function match(s, pattern) {
  if (!patterns.has(pattern)) patterns.set(pattern, new RegExp('^' + pattern + '$', 'iu'))
  return s.match(patterns.get(pattern))
}
const unit = '(?:개|장|잔|점|번|칸|명|시간|분|초|도|원|kg|g|ml|%|단위)?'
const sym = /^([가-힣\w]+)\s*(\+=|-=|=|\*=|\/=|\+|-|\*|\/)\s*(.+)$/u
const evidence =
  /버튼|누르|눌러|누를|할\s*때마다|할때|클릭|슬라이더|격자|그리드|칠하|반전|입력란|입력받|추가하면|기록하면|표시해|이하면|이상이면|경고|곡선|좌표|그리기|그래프|곱하기|나누기|빼기|더하기|무작위|숫자 입력|랜덤|\b(?:button|press|click|grid|slider|toggle|warn|whenever)\b|[+\-*/]=/i
const rejected = /지\s*마(?:세요|라|요)?(?:\s|$)|필요\s*없|\b(?:do not|don't|never)\b/i
const opMap = new Map([
  [
    '+=',
    /^(?:더|올|늘|증가|추가|얻|모으|모아|받|적립|충전|높|생기|벌|플러스|add|gain|increase|raise)/i,
  ],
  [
    '-=',
    /^(?:빼|뺀|낮|줄|깎|빠|차감|감소|쓰|써|사용|소모|소비|내리|내려|떨어|잃|마이너스|subtract|spend|use|lose|decrease|lower|deduct)/i,
  ],
  ['*=', /^(?:곱|배로|multiply)/i],
  ['/=', /^(?:나눠|나누|divide)/i],
  ['=', /^(?:으로|로|바꾸|변경|설정|만들|초기화|set)/i],
])
function opFor(action) {
  return [...opMap].find(([, p]) => p.test(action))?.[0]
}

function normalized(raw) {
  return (
    raw
      .trim()
      .normalize()
      .replace(
        /(^|\s)(하나|둘|셋|넷)(?=\s|씩|$|을|를)/g,
        (_, pre, n) => pre + { 하나: '1', 둘: '2', 셋: '3', 넷: '4' }[n]
      )
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '')
      .replace(/\[(\d{1,8})\]/g, '$1')
      .replace(/\((십|백|천|만)\)/g, '$1')
      // Recover word boundaries often inserted by Korean recognizers. A
      // different noun, verb or missing quantity must not be guessed here.
      .replace(/([가-힣])\s+(이|가|을|를|은|는)\s+(?=[\d영일이삼사오육칠팔구십백천만])/g, '$1$2 ')
      .replace(/(시작|추가|기록|증가|감소)\s+하(?=고|면|기)/g, '$1하')
      .replace(/(줄|늘|쓰|빼|더하)\s+고\s+/g, '$1고 ')
      .replace(/(\d)\s+(개|칸|원|점|장|명|잔)(?=\s|로|씩)/g, '$1$2')
      .replace(/(\d(?:개|칸|원|점|장|명|잔)?)\s+(으로|로)(?=\s|시작)/g, '$1$2')
      .replace(koN, (word, pre, n, suffix, at, all) => {
        if (n === '세' && all[at + word.length] === '로') return word
        if (
          n === '열' &&
          (/(?:동일한|같은|해당|모든|행과|행 및|행하고)\s*$/.test(all.slice(0, at)) ||
            /^\s*전체/.test(all.slice(at + word.length)))
        )
          return word
        return pre + number(n) + (suffix ?? '')
      })
      .replace(englishN, (w) => String(englishQuantity(w) ?? w))
      .replace(/[\s\u3000]+/gu, ' ')
      .replace(/\s*(?:부탁해요?|해\s*주(?:세요|면\s*돼)|해\s*줘요?|주세요|줘요?)[.!?。]*$/, '')
      .trim()
  )
}
function segments(source) {
  return source
    .replace(
      /([a-z])(?<!\band)\s+(?=(?:press|click) (?:the )?[a-z][\w-]* (?:to |button|add|use|subtract|spend))/gi,
      '$1;'
    )
    .replace(
      /(줄어들어|줄어|줄여|늘어|늘려|더해|증가해|시작해|감소해|꺼져|해줘|빼줘|올려|내려|입력받아|추가해|지워|비워|표시해|올라|해\s*줘|해\s*주세요)\s+(?=[\p{L}_]{1,18}(?:\s*버튼|\s+\d|\s*누르면|\s*할\s*때))/gu,
      '$1;'
    )
    .replace(/([0-9])\s+(?=[가-힣]{1,12}\s*버튼(?:을)?\s*누르)/g, '$1;')
    .replace(
      /[.!?。](?!\d)|[，;,\n]|\s+그리고(?=\s|$)|\s+그다음\s+|\s+(?:and then|then also)\s+/gi,
      ';'
    )
    .replace(
      /(시작|시작할게|만들|늘어나|늘리|늘|줄어들|줄이|줄|더하|빼|쓰|깎|올리|내리|주|받|놓|두|하|곱하|나누|되|하고싶|잡|넣|빼주|추가하|보여주|표시하|설정하|기록하|등록하|입력받|비우|초기화하|사용하|소모하|증가하|감소하|차감하|지우|그리|찍)고\s+/g,
      '$1;'
    )
    .replace(/(?<![\p{L}\p{N}_])(\d+(?:개|점|장|원|명)?)(?:이고|이고요|이?랑|과|와)\s+/gu, '$1;')
    .replace(
      /(\d(?:개|점|장|원|명)?)(?:으로|로)?\s*(?:시작해요?|시작하자|시작하는데|시작)(?:서)?\s+/g,
      '$1;'
    )
    .replace(
      /\s+and\s+(?=(?:\d+ [a-z]|on |when |press |add |increase |decrease |subtract |give |use |gain |show |set |[a-z_]\w* (?:at |starts? (?:at |with )?)?[-+]?\d))/gi,
      ';'
    )
    .replace(
      /(?<=\s|^)([가-힣\w]{1,15})\s*버튼(?:을|를)?\s*(누르면|누를 때마다|클릭하면|누를때마다)\s*/g,
      '$1 버튼 $2 '
    )
    .split(';')
    .map((s) =>
      s.trim().replace(/^(?:그리고|또는|이제|추가로|또|이어서|또한|and|then|also)\s+/i, '')
    )
    .filter(Boolean)
}
function nameOf(word, known) {
  const s = word.trim().replace(/^["']|["']$/g, '')
  if (known.has(s)) return s
  const base = s.replace(/(?:에는|에서|은|는|이|가|을|를|에|도|로)$/, '')
  if (known.has(base)) return base
  if (/[을를은는가]$/.test(s) && s.length > 1) return base
  if (s.endsWith('이') && s.length > 1 && (s.charCodeAt(s.length - 2) - 44032) % 28 > 0) return base
  return s
}
function calc(raw, known) {
  let str = relation(raw)
    .replace(/곱하기|×|\btimes\b/gi, '*')
    .replace(/나누기|÷|\bdivided by\b/gi, '/')
    .replace(/더하기|플러스|\bplus\b/gi, '+')
    .replace(/빼기|마이너스|\bminus\b/gi, '-')
  str = str.replace(/[\p{L}_][\p{L}\p{N}_]*/gu, (w) => nameOf(w, known))
  return str
}

function comparison(raw, known) {
  const ko = match(raw, '(' + ident + ')\\s*(이상|이하|초과|미만|<=|>=|==|<|>)\\s*(' + num + ')')
  if (ko)
    return [
      nameOf(ko[1], known),
      { 이상: '>=', 이하: '<=', 초과: '>', 미만: '<' }[ko[2]] ?? ko[2],
      ko[3],
    ]
  const m = match(
    raw,
    '(' +
      ident +
      ')\\s*(' +
      num +
      ')\\s*' +
      unit +
      '\\s*(이상|이하|초과|미만|넘|넘으|보다 크|보다 작|보다 많으|보다 적으|아래|이|가 되|이 되|되|같으|일 때|일 때만|보다 높으|보다 낮으|)'
  )
  if (m) {
    const op =
      { 이상: '>=', 이하: '<=', 초과: '>', 미만: '<', 아래: '<' }[m[3]] ??
      (/넘|크|많|높/.test(m[3]) ? '>' : /작|적|낮/.test(m[3]) ? '<' : '==')
    return [nameOf(m[1], known), op, m[2]]
  }
  const en = match(
    raw,
    '(?:when |if )?(' +
      ident +
      ') (?:is |goes )?(below|under|over|above|at least|at most|less than|more than|equals|reaches|>=|<=|>|<|==) (' +
      num +
      ')'
  )
  if (en)
    return [
      en[1],
      {
        'at least': '>=',
        'at most': '<=',
        below: '<',
        under: '<',
        'less than': '<',
        above: '>',
        over: '>',
        'more than': '>',
        equals: '==',
        reaches: '>=',
      }[en[2].toLowerCase()] ?? en[2],
      en[3],
    ]
}
function conditional(clause, known) {
  const ko = clause.match(
    /^(.+?)(?:이면|면|일\s*때만|일\s*때|인\s*경우|이라면|가\s*되면|이\s*되면)\s*(.*)$/
  )
  const en = clause.match(/^(?:when|if)\s+(.+?\s[-+]?\d+(?:\.\d+)?)\s*(.*)$/i)
  const parts = ko || en
  if (!parts) return null
  const c = comparison(parts[1], known)
  return c ? { test: c.join(' '), name: c[0], rest: parts[2] } : null
}
function notification(raw) {
  const text = raw
    .trim()
    .replace(
      /^(?:(?:show|display|warn|say|alert)(?: me)?\s+|화면에\s*|알림\s*|경고\s*[:：]\s*)/i,
      ''
    )
    .replace(
      /(?:이?라고|라는|이라고|라는\s*문구를|을|를|로|으로)?\s*(?:표시|보여|띄워|경고|알려|알림|출력)(?:해|줘|주|하|를?\s*띄워)?(?:\s*줘)?$/,
      ''
    )
    .trim()
    .replace(/^["']|["']$/g, '')
  return JSON.stringify(text || (/경고|알림/.test(raw) ? '확인하세요' : 'Check the value'))
}
function trigger(raw) {
  const ko = raw.match(
    /^(?:["']?)([\p{L}_\d][\p{L}_\d ]{0,22}?)(?:["']?)(?:\s*버튼)?(?:을|를|을\s*한번|를\s*한번)?\s*(?:누르면|눌러서|누를\s*때마다|누를\s*때|눌렀을\s*때|클릭하면|클릭할\s*때마다|할\s*때마다|했을\s*때|버튼은|버튼으로|버튼을\s*추가해서|버튼을\s*만들어)\s*[:：]?\s*(.*)$/u
  )
  if (ko) return [ko[1].trim(), ko[2]]
  const short = raw.match(/^(?:버튼\s+)?([\p{L}_\d ]{1,24}?)\s*버튼\s*[:：]\s*(.+)$/u)
  if (short) return [short[1].trim(), short[2]]
  const named = raw.match(
    /^(?:a |the )?([a-z][\w-]*) button (adds?|removes?|raises?|lowers?|increases?|decreases?) (.+)$/i
  )
  if (named)
    return [named[1], named[2].replace(/s$/i, '').replace(/^remove$/i, 'subtract') + ' ' + named[3]]
  const en = raw.match(
    /^(?:(?:when (?:I |you )?)?(?:press(?:ing)?|click(?:ing)?) (?:the )?|(?:on|button) )["']?([a-z][\w-]*)["']?(?: button)?(?:\s*(?::|=>|->)|\s+|$)\s*(.*)$/i
  )
  return en ? [en[1], en[2].replace(/^to /i, '')] : null
}
function mutation(raw, known) {
  const x = raw.replace(/(?:해\s*줘요?|해\s*주세요|주세요|줘요?|줘|해요|하세요|하기)$/, '').trim()
  const literal = x.match(sym)
  if (literal && literal[2] !== '=')
    return [nameOf(literal[1], known), literal[2].charAt(0) + '=', calc(literal[3], known)]
  const n = match(
    x,
    '(' + ident + ')\\s*(' + num + ')\\s*' + unit + '(?:를|을|이|가|씩|만큼|을씩|씩만)?\\s*(.+)'
  )
  if (n) {
    const op = opFor(n[3])
    if (
      op &&
      !/\d|\s{1,}(?!해$|줘$|주|올려$|내려$|돼$|해줘$|되게$|만들어$|설정$|변경$|하도록$|줄여$|시작$|고정$|바꿔$|바꾸$|바꿔줘$)/.test(
        n[3].trim()
      )
    )
      return [nameOf(n[1], known), op, n[2]]
  }
  const en = match(
    x,
    '(add|increase|decrease|subtract|spend|use|raise|lower|gain|lose|set|multiply|divide|deduct) (?:the )?(' +
      ident +
      ') (?:by |to )?(' +
      num +
      ')'
  )
  if (en) return [en[2], opFor(en[1]), en[3]]
  const inv = match(
    x,
    '(add|subtract|give|use|spend|lose|gain|deduct) (' + num + ') (?:to |from )?(' + ident + ')'
  )
  if (inv) return [inv[3], opFor(inv[1]) ?? '+=', inv[2]]
  const varOp = match(
    x,
    '(' +
      ident +
      ')\\s+(' +
      ident +
      ')\\s*(?:만큼|씩)?\\s*(더|올|늘|빼|줄|곱|나눠)(?:려|어|해|이|하기)?'
  )
  if (!/\d/.test(x) && varOp && known.has(nameOf(varOp[2], known)))
    return [nameOf(varOp[1], known), opFor(varOp[3]), nameOf(varOp[2], known)]
  if (literal && literal[2] === '=')
    return [nameOf(literal[1], known), '=', calc(literal[3], known)]
}

function initial(raw, known, context = '') {
  const s = raw.replace(
    /^(?:초기(?:값|에)?|처음에|처음|시작은|기본값은|start with|start|initially|set)\s+/i,
    ''
  )
  const ko = match(
    s,
    '(' +
      ident +
      ')\\s*(?:(?:초기값|초깃값)(?:은|을)?\\s*)?[:=]?\\s*(' +
      num +
      ')\\s*' +
      unit +
      '\\s*(?:으로|로|에서|이야|야|이고|이고요|야|입니다)?\\s*(?:시작(?:하|해|할게|이야)?|설정(?:해|하)?|놓|두|있어|준비|입력|만들)?'
  )
  if (ko) {
    const word = ko[1]
    const explicit =
      word.endsWith('이') && ['가', '의', '는', '를'].some((p) => context.includes(word + p))
    return [
      explicit || /(?:높|깊|넓|길|굵|크|비용|차|종|오|많|나|고양)이$/.test(word)
        ? word
        : nameOf(word, known),
      ko[2],
    ]
  }
  const en = match(
    s,
    '(?:with )?(' + ident + ') (?:starts? (?:at |with )?|is |to |at )?(' + num + ')'
  )
  if (en) return [en[1], en[2]]
  const reversed = match(s, '(' + num + ')\\s+(' + ident + ')')
  if (reversed) return [reversed[2], reversed[1]]
}
function rangeField(raw, known) {
  const ko = match(
    raw,
    '(' +
      ident +
      ')\\s*(?:슬라이더(?:를|는)?\\s*)?(' +
      num +
      ')\\s*(?:부터|에서|~|-)\\s*(' +
      num +
      ')\\s*(?:까지(?:의|로)?\\s*)?(?:슬라이더|조절|입력)(?:로)?\\s*(?:만들어|만들|추가|하|설정|움직여)?'
  )
  const en = match(
    raw,
    '(?:a )?slider (?:for )?(' + ident + ') (?:from )?(' + num + ') (?:to|-) (' + num + ')'
  )
  const m = ko || en
  if (m) return [nameOf(m[1], known), m[2], m[3]]
}
// Null means this language has no evidence for a program. A non-null result
// without a complete source is a request for clarification or a model. A
// preview may display a valid prefix while the next clause is being spoken.
export function synthesize(input, previous = '') {
  return compileRequest(input, previous, true)
}
function compileRequest(input, previous, allowSpatial) {
  if (typeof input !== 'string' || input.length > 2000 || !input.trim() || rejected.test(input))
    return null
  const opening = /^(?:start with|initially)\s+|(?:으로|로)\s*시작/i.test(input)
  const examples =
    (input.match(/(?:->|=>|→|이면|일\s*때|에서|(?<=\d)면|\b(?:maps to|to)\b)/gi) ?? []).length >= 2
  if (
    !opening &&
    !examples &&
    !evidence.test(input) &&
    !relationWords.test(input) &&
    !previous &&
    !/^\s*app [^\r\n]+[\r\n]/.test(input)
  )
    return null
  if (/^\s*app [^\r\n]+[\r\n]/.test(input)) {
    const source = input.trim()
    return isProgram(source)
      ? { source, complete: true, unparsed: [] }
      : { source: null, complete: false, unparsed: [source] }
  }
  let text = normalized(input)
  const heading = text.match(/^([^:：;,.]{1,40}?)(?:\s*앱)?\s*[:：]\s*(.+)$/)
  let title = ''
  if (heading && !/버튼|누르|button/i.test(heading[1])) {
    title = heading[1].trim()
    text = heading[2]
  } else {
    const intro = text.match(
      /^([^,.;]{1,22}?)\s*앱(?:을|이)?\s*(?:만들어\s*줘|만들자|만들고|만들어|에서|인데|이야|으로)?\s*[.,;]\s*(.+)$/
    )
    if (intro) {
      title = intro[1].trim()
      text = intro[2]
    }
  }
  const evolution = fromEvolution(text, title)
  if (examples || evolution) {
    const result = evolution ?? fromTransitions(text, title, previous) ?? fromExamples(text, title)
    if (result) {
      if (result.source && !isProgram(result.source))
        return { source: null, complete: false, unparsed: [text] }
      return result
    }
  }
  if (
    allowSpatial &&
    /\d+\s*(?:행|곱하기|줄|by|[x×*])\s*\d+/i.test(text) &&
    /격자|그리드|칸|좌석|픽셀|grid|tile|cell/i.test(text)
  ) {
    const { source, rest } = spatial(text, title) ?? {}
    if (rest && source && isProgram(source)) {
      const more = compileRequest(rest, source, false)
      return more ?? { source, complete: false, unparsed: [rest] }
    }
    return source && isProgram(source)
      ? { source, complete: true, unparsed: [] }
      : { source: null, complete: false, unparsed: [text] }
  }
  const trailing = opening && text.match(/(?:\s+(?:and|그리고)(?:\s+\d+)?|(?<=시작)하고)$/i)?.[0]
  const parts = segments(separateInputs(trailing ? text.slice(0, -trailing.length) : text))
  if (parts.length > 64) return { source: null, complete: false, unparsed: [text] }
  const reuse =
    !title &&
    previous &&
    isProgram(previous) &&
    !initial(parts[0] ?? '', new Set()) &&
    !requestedNumbers(parts[0] ?? '')
  const base = reuse ? previous.trim().split('\n') : []
  if (reuse) title = base.shift().slice(4).trim()
  const known = new Set()
  for (const line of base) {
    const m = line.match(/^(?:num|text|state|slider|choice|check|let)\s+(\S+)\s*=/)
    if (m) known.add(m[1])
  }
  const declarations = []
  const changes = []
  const unparsed = []
  const marks = []
  let pointer = null
  let current = null,
    condition = null
  let processed = 0
  function declare(name, value = '0', kind = 'num') {
    if (!isName(name)) return false
    if (!known.has(name)) {
      declarations.push(kind + ' ' + name + ' = ' + value)
      known.add(name)
    }
    return true
  }
  function add(statement) {
    current = null
    changes.push(statement)
    processed++
  }
  function update(line) {
    if (!current) return false
    current.writes.push(line)
    processed++
    return true
  }
  function consume(input, depth = 0) {
    if (depth > 4) return false
    const raw = input
      .replace(/\s*(?:해\s*줘|해주세요|줘요?|주세요)$/, '')
      .replace(/^(?:그리고 |또한 |and |then )/i, '')
      .trim()
    const test = conditional(raw, known)
    if (test && known.has(test.name)) {
      if (current && !current.writes.length && test.rest) {
        current.when = test.test
        return consume(test.rest, depth + 1)
      }
      if (test.rest && !trigger(test.rest) && !/^(when|if|버튼)/i.test(test.rest)) {
        if (/\d+\s*(?:추가|더|줄|빼|증가|감소|차감)/.test(test.rest)) return false
        add('alert ' + test.test + ' => ' + notification(test.rest))
        return true
      }
      condition = test.test
      return !test.rest || consume(test.rest, depth + 1)
    }
    const inputNames = requestedNumbers(raw)
    if (inputNames) {
      if (inputNames.some((name) => known.has(name))) return false
      for (const name of inputNames) declare(name, '1')
      current = null
      return true
    }
    const position = capturePosition(raw)
    if (position) {
      if (pointer || condition) return false
      pointer = position
      for (const name of position) declare(name, '50')
      current = null
      return true
    }
    const mark = parseMark(raw, (s) => calc(s, known))
    if (mark) {
      marks.push(mark)
      current = null
      return true
    }
    const press = trigger(raw)
    if (press) {
      const name = press[0]
        .replace(/^(?:추가로|그리고|이제)\s+/, '')
        .replace(/(?:이라는|라는)\s*$/, '')
      if (!name || /^(?:칸|각|선택한 칸)$/.test(name)) return false
      current = { name, when: condition, writes: [] }
      condition = null
      changes.push(current)
      return !press[1] || consume(press[1], depth + 1)
    }
    if (condition) {
      if (!/표시|보여|알려|띄워|경고|메시지|show|alert|warn/i.test(raw)) return false
      add('alert ' + condition + ' => ' + notification(raw))
      condition = null
      return true
    }
    const slider = rangeField(raw, known)
    if (slider) {
      if (known.has(slider[0])) return false
      const [, lo, hi] = slider
      const result = declare(slider[0], lo + ', ' + lo + ', ' + hi, 'slider')
      if (result) processed++
      return result
    }
    const field =
      raw.match(
        /^([\p{L}_][\p{L}\d_]*)\s*(?:텍스트\s*)?(?:입력란|입력창|입력받|글자\s*입력|문자\s*입력)(?:을|를|고|이|도)?\s*(?:추가|만들어|넣어|만들|아|어|하)?$/u
      ) ?? raw.match(/^(?:text field|enter text|text input)(?: for)? (\w+)$/i)
    if (field) {
      const result = declare(nameOf(field[1], known), '""', 'text')
      if (result) processed++
      return result
    }
    if (current) {
      const drawOne =
        raw.match(
          /^(?:(\S+?)(?:에서|중에서|중)\s*)?(?:하나|1|한\s*개|1개)?(?:를|을)?\s*(?:무작위|랜덤)(?:로|으로)?\s*(?:한\s*개|1개|하나|1)?\s*(?:골라|뽑아|선택|선정)(?:서|줘|해)?$/
        ) ?? raw.match(/^(?:choose|pick|select) (?:a )?(?:random )?(?:item |one )?from (\w+)$/i)
      if (drawOne) {
        const collections = [...base, ...declarations]
          .map((s) => s.match(/^state (\S+) = \[\]$/)?.[1])
          .filter(Boolean)
        const list = drawOne[1] ?? (collections.length === 1 ? collections[0] : null)
        if (!list || !known.has(list)) return false
        const name = /[가-힣]/.test(raw) ? '선택결과' : 'selected'
        if (!declare(name, '""', 'state')) return false
        current.when = [current.when, 'len(' + list + ') > 0'].filter(Boolean).join(' && ')
        update(name + ' = str(pick(' + list + '))')
        changes.push('show ' + name + ' = ' + name)
        return true
      }
      const listEdit = raw.match(
        /^(\S+?)(?:을|를)?\s*(섞어|뒤집어|정렬|섞|역순으로|무작위로 섞어)(?:해|하|줘)?$/
      )
      if (listEdit && known.has(listEdit[1])) {
        const fn = /섞/.test(listEdit[2]) ? 'shuffle' : listEdit[2] === '정렬' ? 'sort' : 'reverse'
        return update(listEdit[1] + ' = ' + fn + '(' + listEdit[1] + ')')
      }
      const store =
        raw.match(
          /^(\S+?)(?:을|를)?\s+(\S+?)(?:에|으로)\s*(?:추가|기록|넣|저장|등록)(?:해|하|어)?$/u
        ) ?? raw.match(/^(?:append|save|add)\s+(\w+)\s+(?:to|into)\s+(\w+)$/i)
      if (store && known.has(nameOf(store[1], known))) {
        const value = nameOf(store[1], known),
          collection = store[2]
        const exists = known.has(collection)
        if (!declare(collection, '[]', 'state')) return false
        if (
          !current.when &&
          [...base, ...declarations].some((s) => s.startsWith('text ' + value + ' ='))
        )
          current.when = value + ' != ""'
        const ok = update(collection + ' = append(' + collection + ', ' + value + ')')
        if (!exists)
          changes.push(
            'list ' +
              collection +
              ' = ' +
              collection +
              ' => ' +
              collection +
              ' = remove(' +
              collection +
              ', i)'
          )
        return ok
      }
      const clear =
        raw.match(/^(\S+?)(?:을|를)?\s*(?:비워|비우|초기화|지워|리셋)(?:해|하)?$/) ??
        raw.match(/^clear (\w+)$/i)
      if (clear) {
        const key = nameOf(clear[1], known)
        const def = [...base, ...declarations].find(
          (s) => s.match(/^\w+\s+(\S+?)\s*=/)?.[1] === key
        )
        if (!def) return false
        return update(key + ' = ' + def.split('=').slice(1).join('=').split(',')[0].trim())
      }
      const relative = raw.match(
        /^(\S+?)\s+(.+?)만큼\s*(늘|늘려|늘어|줄어|줄여|줄|더해|더하|차감|빼|증가|감소)(?:해|하)?$/
      )
      if (relative) {
        const name = nameOf(relative[1], known)
        return (
          declare(name) && update(name + ' ' + opFor(relative[3]) + ' ' + calc(relative[2], known))
        )
      }
      const change = mutation(raw, known)
      if (change) {
        const [name, op, value] = change
        return declare(name) && update(name + ' ' + op + ' ' + value)
      }
    }
    const start = initial(raw, known, text)
    if (start) {
      if (known.has(start[0])) return false
      return declare(...start)
    }
    const plot =
      raw.match(
        /^(\S+?)(?:을|를|의)?\s*(?:막대\s*)?(?:차트|그래프)(?:로|를)?\s*(?:표시|추가|보여|그려|만들어)?(?:줘|하)?$/
      ) ?? raw.match(/^(?:plot|chart) (\w+)$/i)
    if (plot) {
      const name = nameOf(plot[1], known)
      if (!known.has(name)) return false
      add('chart ' + name + ' = ' + name)
      return true
    }
    const out =
      raw.match(/^(?:show|display)\s+(.+?)\s*(?:=| is | as )\s*(.+)$/i) ??
      raw.match(/^(\S+?)\s+(?:is|equals)\s+(.+)$/i) ??
      raw.match(/^(.+?)(?:은|는|을|를|=)\s*(.+)$/)
    if (out) {
      const name = out[1].trim()
      const expr = calc(out[2], known)
      if (isName(name) && !known.has(name) && /[+\-*/%(<>=]/.test(expr)) {
        add('let ' + name + ' = ' + expr)
        add('show ' + name + ' = ' + name)
        known.add(name)
        return true
      }
    }
    if (reuse) {
      const del =
        raw.match(/^(.{1,28}?)\s*버튼(?:을|은)?\s*(?:지워|삭제|제거|빼|없애)(?:줘|해)?$/) ??
        raw.match(/^remove (?:the )?(\w+) button$/i)
      if (del) {
        const i = base.findIndex(
          (line) =>
            line.startsWith('button ' + del[1] + ' if ') ||
            line.startsWith('button ' + del[1] + ' =>')
        )
        if (i < 0) return false
        base.splice(i, 1)
        processed++
        return true
      }
    }
    return false
  }
  // Stop at the first missing clause. Skipping over a misunderstood debit
  // and publishing the later credit would preview an impossible action.
  for (const raw of parts) {
    if (!consume(raw)) {
      unparsed.push(raw)
      break
    }
  }
  if (condition) unparsed.push(condition)
  if (trailing) unparsed.push(trailing.trim())
  if (marks.length || pointer) {
    const ko = /[가-힣]/.test(input)
    const prefix = 'draw ' + (ko ? '그림' : 'Canvas') + ' = '
    // Only extend a drawing of literal shapes emitted by this compiler.
    const pos = base.findIndex((line) => line.startsWith(prefix + '[['))
    let existing = '',
      click = ''
    if (pos >= 0) {
      const body = base[pos]
        .slice(prefix.length)
        .match(/^\[(\["(?:box|line|dot)", [^\n]+?\])\]( => .*?)?$/)
      if (body && !body[1].includes('=>')) {
        existing = body[1]
        click = body[2] ?? ''
        base.splice(pos, 1)
      }
    }
    if (pointer) click = ' => ' + pointer[0] + ' = px; ' + pointer[1] + ' = py'
    if (existing || marks.length)
      add(prefix + '[' + [existing, ...marks].filter(Boolean).join(', ') + ']' + click)
    else unparsed.push(ko ? '그릴 도형을 알려 주세요' : 'Provide a shape')
  }
  const lines = [...base, ...declarations]
  for (const item of changes) {
    if (typeof item === 'string') {
      if (!lines.includes(item)) lines.push(item)
      continue
    }
    if (!item.writes.length) {
      unparsed.push(item.name)
      continue
    }
    const prefix = 'button ' + item.name
    const before = lines.findIndex(
      (s) => s.startsWith(prefix + ' if ') || s.startsWith(prefix + ' =>')
    )
    const row = prefix + (item.when ? ' if ' + item.when : '') + ' => ' + item.writes.join('; ')
    if (before < 0) lines.push(row)
    else {
      lines.splice(before, 1)
      lines.push(row)
    }
  }
  const isIntent = evidence.test(input) || processed > 0 || (opening && declarations.length > 0)
  if (!isIntent || (!processed && reuse && !evidence.test(input))) return null
  const headingText = title || [...known][0] || (/[가-힣]/.test(input) ? '새 앱' : 'New app')
  const source = ['app ' + headingText, ...lines].join('\n')
  const good = !!lines.length && (!reuse || processed > 0) && isProgram(source)
  const complete = good && processed > 0 && !unparsed.length
  return { source: good ? source : null, complete, unparsed }
}
