import { predict, stems } from './intent.js'
import { quantities, titleOf } from './ground.js'
import { capacities, equationsFor, connect } from './equations.js'
import { series, collection, cells, binaryLog, weighted } from './records.js'
import { effects } from './effects.js'
import { measure } from './measures.js'
import { unitFacts } from './units.js'
import { question } from './questions.js'
import { isProgram } from './program.js'
import { inferBatches } from './batches.js'
import { inferDurations } from './durations.js'
import { inferMoney } from './money.js'
import { inferGeometry } from './geometry.js'
import { inferActivity } from './activity.js'
import { inferMotion } from './motion.js'
import { inferIntensity } from './intensity.js'
import { inferArithmetic } from './arithmetic.js'

// Leave code, explicit unsupported instructions and effects out of the
// statistical path. The VM itself never has device or network capabilities.
const exclude =
  /[=<>{}\x00-\x1f]|https?:|(?:앱|버튼|메뉴|기록|항목)을?\s*(?:지워|삭제)|슬라이더|필요\s*없|하지\s*마|알림|알람|메시지|문자\s*보내|전송|전화|송금|계좌|연동|날씨|실시간|자동으로\s*(?:가져|찾아|받아|보내)|\b(?:gps|alarm|remind|notify|send (?:a |an )?(?:text|message|email|payment|money)|transfer (?:money|cash)|checking account|savings account|credit score|weather|email|online|fetch|connect|live data|integrate|upload|download|text me|do not create|don't make|javascript|html|slider)\b/i

// Keep confident local features from different clauses. Scores are margins,
// never presented as calibrated probabilities.
function infer(text, evidence = text, interim = false) {
  if (text === evidence) {
    // Direct measurements are independent of the nouns in the request.
    // Prefer a complete, unit-bearing path to a generic intent such as log.
    if (
      /[가-힣]/.test(text) &&
      !/입력|곱하기|나누기|더하기|빼기|각각\s*보여|별로|어느|정렬|순위|삭제|지워|취소|하지마/.test(
        text
      )
    ) {
      const activity = inferActivity(text)
      if (activity) return activity
      const solution =
        inferGeometry(text) ??
        inferMotion(text) ??
        inferIntensity(text) ??
        inferMoney(text) ??
        inferDurations(text) ??
        inferArithmetic(text) ??
        inferBatches(text)
      if (solution)
        return {
          ...solution,
          options: {
            text,
            ko: true,
            numbers: [],
            bindings: new Set(),
            flags: new Set(solution.cues),
            equations: new Map(),
          },
        }
    }
    const analysis = question(text, interim)
    if (analysis) return analysis
  }
  if (weighted(text)) {
    const flags = new Set(['write', 'name', 'weighted'])
    if (/시간|일한|근무|\b(?:time|hours?|how long)\b/i.test(text)) flags.add('duration')
    const options = {
      text,
      ko: /[가-힣]/.test(text),
      numbers: quantities(text),
      flags,
      bindings: new Set(),
      equations: new Map(),
    }
    return { options, confidence: 1, lines: collection(options) }
  }
  if (/당\s*|\b(?:per|for each|to the)\b/i.test(text)) {
    const ko = /[가-힣]/.test(text)
    const bindings = new Set()
    const facts = unitFacts(text, ko, bindings)
    if (facts)
      return {
        lines: facts.lines,
        confidence: 1,
        options: { bindings, flags: new Set(facts.cues), equations: new Map() },
      }
  }
  const { ranking, measures } = predict(evidence)
  const scores = new Map(ranking)
  const weight = (k) => scores.get(k) ?? 0
  const expressions = ranking.filter(([s]) => s.includes('='))
  const strongest = expressions[0]?.[1] ?? 0
  const equations = new Map()
  const flags = new Set()
  for (const [k, v] of ranking) {
    if (k.includes('=')) {
      if (v < Math.max(0.67, strongest * 0.94)) continue
      const [name, expr] = k.split('=')
      if (equations.has(name)) return null
      equations.set(name, expr)
    } else if (v >= 0.645) flags.add(k)
  }
  const numbers = quantities(text)
  const ko = /[가-힣]/.test(text)
  const options = { text, ko, numbers, flags, equations, bindings: new Set() }
  // A specific target with physical evidence outranks generic "area" or
  // "record the time". Strong named equations (e.g. break-even) keep priority.
  if (
    !equations.size ||
    equations.has('area') ||
    equations.has('litres') ||
    (equations.has('unitPrice') && !flags.has('compare'))
  ) {
    const solution = measure(options, measures)
    if (solution && solution.confidence >= 0.675) {
      return {
        ...solution,
        options: { ...options, flags: new Set(solution.cues), equations: new Map() },
      }
    }
    if (
      equations.has('area') &&
      [...measures].some(([k, v]) => v > 0.65 && k.startsWith('shape:') && k !== 'shape:rect')
    )
      return null
  }
  if (
    measures.get('stock') >= 0.76 &&
    !flags.has('balance') &&
    !flags.has('debt') &&
    !flags.has('open') &&
    !flags.has('money')
  ) {
    const stock = {
      ...options,
      flags: new Set(['write', 'amount', 'balance', 'debit', 'floor']),
      equations: new Map(),
    }
    return { options: stock, confidence: measures.get('stock'), lines: series(stock) }
  }
  if (measures.get('pair') >= 0.75 && !flags.has('pair')) {
    const pairs = { ...options, flags: new Set(['write', 'name', 'pair']), equations: new Map() }
    return { options: pairs, confidence: measures.get('pair'), lines: collection(pairs) }
  }
  // A time budget by itself is not a goal. Require a separate amount,
  // a deadline and independent evidence of intent to complete something.
  const pace = measures.get('complete')
  const cap = measures.get('cap')
  if (
    !flags.has('target') &&
    pace >= 0.75 &&
    numbers.some((n) => n.kind === 'period') &&
    numbers.some((n) => n.kind === 'quantity')
  ) {
    const deadline = {
      ...options,
      flags: new Set(['write', 'amount', 'target', 'timeBound']),
      equations: new Map(),
    }
    return { options: deadline, confidence: pace, lines: series(deadline) }
  }
  if (
    !flags.has('upper') &&
    cap >= 0.75 &&
    numbers.some((n) => /^(?:잔|회|컵|개|번)$/.test(n.unit))
  ) {
    const limit = { ...options, flags: new Set(['write', 'amount', 'upper']), equations: new Map() }
    return { options: limit, confidence: cap, lines: series(limit) }
  }
  if (!flags.has('upper') && cap >= 0.75 && numbers.some((n) => n.kind === 'money')) {
    const budget = {
      ...options,
      flags: new Set(['write', 'amount', 'money', 'upper', 'note']),
      equations: new Map(),
    }
    return { options: budget, confidence: cap, lines: series(budget) }
  }
  if (flags.has('capacity')) {
    const lines = capacities(options)
    if (lines) return { options, confidence: weight('capacity'), lines }
    if (/\b(?:how many|limited by)\b|얼마나 만들|몇 개/i.test(text)) return null
  }
  if (equations.size && strongest >= Math.max(weight('name'), weight('amount')) * 0.88) {
    connect(equations, expressions)
    // A comparison belongs to its operand, not to a nearby unrelated word.
    if (weight('compare') < strongest * 0.9) flags.delete('compare')
    const lines = equationsFor(options)
    if (ko && lines && equations.has('tip') && /달러|유로|엔화/.test(text)) {
      const currency = text.match(/달러|유로|엔화/)[0]
      lines.unshift('section 금액 단위는 ' + currency + ' · 비율은 %')
    }
    return { options, confidence: strongest, lines }
  }
  if (!flags.has('write')) return null
  if (flags.has('duration')) {
    flags.delete('money')
    if (!numbers.length) flags.delete('upper')
  }
  if (flags.has('binary'))
    return { options, confidence: weight('binary'), lines: binaryLog(options) }
  if (flags.has('debt')) return { options, confidence: weight('debt'), lines: series(options) }
  if (flags.has('cells') && weight('cells') >= weight('balance'))
    return { options, confidence: weight('cells'), lines: cells(options) }
  if (/눌러|클릭|좌석표|격자/.test(text)) return null
  const named = Math.max(
    ...['open', 'detail', 'draw', 'front', 'votes', 'rotate', 'shuffle', 'share', 'pair'].map(
      weight
    )
  )
  const shared = flags.has('name') && flags.has('detail') && flags.has('open')
  if (flags.has('name') && (named >= 0.675 || shared)) {
    if (flags.has('front') || flags.has('rotate')) flags.delete('shuffle')
    if (flags.has('rotate')) flags.delete('front')
    if (flags.has('votes')) {
      flags.delete('share')
      flags.delete('draw')
    }
    if (flags.has('pair'))
      for (const k of ['rotate', 'shuffle', 'front', 'draw', 'groups']) flags.delete(k)
    return {
      options,
      confidence: shared
        ? (named + weight('name') + weight('write')) / 3
        : Math.min(named, weight('name')),
      lines: collection(options),
    }
  }
  const numeric = Math.max(weight('amount'), weight('unit'))
  const explicitBound =
    (flags.has('target') || flags.has('upper')) &&
    numbers.some((n) => n.kind !== 'period' && n.value > 0)
  if (numeric < (explicitBound ? 0.65 : 0.71)) return null
  if (flags.has('target') && flags.has('upper'))
    flags.delete(weight('upper') > weight('target') ? 'target' : 'upper')
  if (flags.has('trend') && weight('target') < weight('trend') * 0.8) flags.delete('target')
  if (flags.has('trend') && weight('money') < weight('trend') * 0.8) flags.delete('money')
  return { options, confidence: Math.min(numeric, weight('write')), lines: series(options) }
}

export function designGoal(request) {
  return proposeGoal(request, false)
}

// When the object and unit are already known, evaluate likely continuations
// alongside the literal prefix. Only show a reversible partial proposal.
// A final transcript is always planned on its own, including corrections.
function anticipate(text) {
  if (!/[가-힣]/.test(text) || /아니|말고|취소|비교|모두|삭제|바꿔/.test(text)) return null
  const s = text.replace(/[\s,.!?。]/g, '')
  const candidates = []
  // A pair of measurements is available before the predicate. Propose
  // the simplest editable quantity until there is evidence of a rate.
  if (
    /직사각|정사각|삼각형|원형|원기둥|직육면체|사다리꼴|원통|원뿔/.test(s) &&
    /가로|높이|세로|지름|직경|한변|밑변|센티|미터|밀리/.test(s) &&
    !/면적|넓이|[제재]곱|비용|가격|단가|요금|시간|당|몇|부피|리터|겉|대각|둘레|길이차|비교|제외|빼|넓혀|개수|공사|울타리|테두|채우|채울|펌프|유량|기록|도배|칠|원주|남아|얼마|필요|어떤/.test(
      s
    )
  ) {
    const solid = /기둥|육면체|원통|원뿔/.test(s)
    candidates.push([
      text + (solid ? ' 부피' : ' 면적'),
      solid ? 'geometry:volume' : 'geometry:area',
    ])
  }
  // Two observations of a quantity in successive periods provide the
  // same input pair for an increase or decrease. Use signed change until
  // the last verb determines the sign convention.
  if (
    /(?:작년|지난해|지난달|지난주).*(?:올해|이번달|이번주)/.test(s) &&
    /가격|월세|임대료|매출|수량|재고|인구|회원수/.test(s) &&
    !/\d|합계|평균|차액/.test(s)
  )
    candidates.push([text.replace(/%/g, '') + ' 증감률', 'arithmetic:ratio'])
  const purchase = /(?:사|살|구입하|구매하)려고.+원[을이은]?(?:모|저|저축|마련)?$/.test(s)
  if (purchase && quantities(text).length === 1)
    candidates.push([text.replace(/(?:모|저축?|마련)\s*$/, '') + ' 모으다', 'target'])
  // The recognizer can split a necessary quantity ("팔아야") into a
  // question ending ("팔아요."). Keep a candidate up to the next clause.
  if (
    /(?:몇(?:개|잔|장|대|권|벌)|얼마나)(?:를|이나)?팔아/.test(s) &&
    !/이익|수익|매출|순익|팔아서|팔았|팔아도|팔아볼|판매량|기록|\d/.test(s)
  )
    candidates.push([text.replace(/팔아[\s\S]*$/, '팔아야'), 'breakEven'])
  if (
    /왕복|같은거리|같은길|동일한거리/.test(s) &&
    /속도|속력|시속/.test(s) &&
    !/거리차|몇시간|걸리|걸릴|소요/.test(s)
  )
    candidates.push([text + ' 평균 속도', 'motion:legs'])
  if (/마주|서로를?향|양끝에서/.test(s) && /걸어|달려|출발|걷|이동/.test(s) && !/어디|지점/.test(s))
    candidates.push([text + ' 언제 만날까', 'motion:'])
  if (/할인[율률]/.test(s) && /세일가|할인가|할인후가격/.test(s) && !/정가|원래/.test(s))
    candidates.push([text + ' 원래 가격', 'arithmetic:percent'])
  // Stop before any number in an unfinished second clause. Never use this
  // as evidence to drop actual measurements, e.g. an additional dimension.
  const head = text.match(/^(.*(?:빼면|뺀뒤|제외하면))\s*\d+월(?:\s|$)/)
  if (head) candidates.push([head[1], 'geometry:difference'])
  const viable = []
  for (const [draft, key] of candidates.slice(0, 3)) {
    const trial = infer(draft, draft, true)
    if (
      trial?.lines &&
      ([...trial.options.flags].some((f) => f.startsWith(key)) || trial.options.equations.has(key))
    )
      viable.push(trial)
  }
  // Conflicting intents are unsafe to preview unless they converge on
  // the same executable app. Stop speculating on the first conflict.
  if (viable.length > 1 && new Set(viable.map((x) => x.lines.join('\n'))).size > 1) return null
  return viable[0] ?? null
}

export function proposeGoal(request, interim) {
  if (typeof request !== 'string' || request.length > 320) return null
  const text = request.normalize().trim()
  if (
    text.length < 2 ||
    exclude.test(text) ||
    /[\d영일이삼사오육칠팔구십백천만]{20}|(?:^|\s)-\s*[\d₩$]|반전|\b(?:minus|negative)\b/i.test(
      text
    )
  )
    return null
  try {
    // A device name can also denote an object being lent or counted.
    const camera = /카메라|\bcameras?\b/i.test(text)
    if (
      camera &&
      /사진|촬영|켜|찍어|찍고|접근|인식|\b(?:access|capture|record|photograph|start|turn on|open|using|use)\b/i.test(
        text
      )
    )
      return null
    const literal = /버튼을?\s*누|누를 때|누르면|\b(?:press|toggle|push|click|pushing)\b/i.test(
      text
    )
    let result = literal ? null : infer(text, text, interim)
    if (interim && !literal && (!result?.lines?.length || result.options.flags.size <= 2))
      result = anticipate(text) ?? result
    if (!literal && !result?.lines?.length && /[가-힣]/.test(text)) {
      const normalized = stems(text)
      if (normalized !== text) result = infer(text, normalized)
    }
    if (camera && !result?.options.flags.has('open') && !result?.options.flags.has('balance'))
      return null
    // Generic "save" and "collect" evidence also appears in rewards.
    // Specific point or redemption semantics take priority over money.
    if (
      !result?.lines?.length ||
      (result.options.flags.has('target') &&
        /마일리지|적립|포인트|도장|\b(?:stamps?|loyalty|points?|redeem)\b/i.test(text))
    ) {
      const options = {
        text,
        ko: /[가-힣]/.test(text),
        numbers: quantities(text),
        bindings: new Set(),
        flags: new Set(),
        equations: new Map(),
      }
      const candidate = effects(options)
      if (candidate) result = { ...candidate, options }
    }
    if (!result?.lines?.length || result.confidence < 0.675) return null
    const { flags, equations, bindings } = result.options
    const source = ['app ' + titleOf(text), ...result.lines].join('\n')
    if (!isProgram(source)) return null
    const examples = [...source.matchAll(/^num (\S+) = /gm)]
      .map((m) => m[1])
      .filter((k) => !bindings.has(k))
    const features = [...flags, ...[...equations].map(([k, v]) => k + '=' + v)]
    return Object.freeze({
      source,
      score: Math.round(result.confidence * 1000) / 1000,
      features: Object.freeze(features),
      examples: Object.freeze(examples),
    })
  } catch {
    return null
  }
}
