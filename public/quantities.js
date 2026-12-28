import { propose, reduce, transcript } from './word-engine.js'
import { missingCapability, mentionsMedication } from './capabilities.js'
import { createPlanner } from './plan.js'
import { valid, markProposal, proposalFor } from './schema.js'

const symbols = { '+': '+', '-': '−', '*': '×', '/': '÷' }
const letters = 'ABCDEF'
// Only copy a recognized counting unit. Nouns, personal names, verbs and
// punctuation in the request never enter the generated program.
const unit =
  /^\s*(센티미터|킬로미터|밀리미터|밀리리터|킬로그램|페이지|인분|테이블|정거장|사람|마리|송이|상자|묶음|봉투|그루|자루|벌|박스|봉지|조각|켤레|좌석|인승|리터|미터|세트|자리|개|장|명|병|팩|잔|줄|석|대|권|원|컵|알|배|번|점|층|칸|통|판|쌍|매)(씩)?(?=$|[\s.,?!)]|이|가|에|당|도|은|는|짜리|로|으|와|과|의|을|를|보|중|만|입|남|들|일|인|하|까지|나|라|면|있|마다)/
function fields(segments) {
  return segments.slice(1).map((part, i) => {
    const found = part.match(unit)
    return letters[i] + (found ? '_' + found[1] + (found[2] ?? '') : '_수량')
  })
}
const flag = 'learned:quantities'
const numericFormula = (program, names) => {
  const conditions = []
  const [expr, label] = reduce(
    program,
    (i) => [names[i], letters[i]],
    (op, [x, a], [y, b]) => {
      if (op === '/') conditions.push(y + '!=0')
      return ['(' + x + op + y + ')', '(' + a + ' ' + symbols[op] + ' ' + b + ')']
    }
  )
  return { expr, label: label.slice(1, -1), ok: conditions.join('&&') || 'true' }
}

// The language model controls a bounded tree of input positions. Names,
// string literals, operations and UI statements all come from this module.
function program({ values, options, segments }, rounding) {
  const names = fields(segments)
  const formulas = options.slice(0, 3).map((o) => numericFormula(o.program, names))
  if (rounding) {
    const exact = numericFormula(rounding.quotient, names)
    const rounded = (mode, title) => ({
      ...exact,
      label: title + '(' + exact.label + ')',
      expr: mode + '(' + exact.expr + ')',
    })
    const cover = rounded('ceil', '올림'),
      full = rounded('floor', '버림')
    formulas.splice(
      0,
      formulas.length,
      ...(rounding.whole ? [full, exact, cover] : [cover, exact, full])
    )
  }
  const pick = (key) =>
    formulas
      .slice(0, -1)
      .reduceRight(
        (tail, f) => '계산식==' + JSON.stringify(f.label) + '?(' + f[key] + '):' + tail,
        formulas.at(-1)[key]
      )
  const lines = [
    'app 문장 계산기',
    ...values.map((n, i) => 'num ' + names[i] + ' = ' + n),
    'section ' +
      (rounding
        ? '묶음 수 계산 · 올림과 버림을 확인하세요'
        : 'A부터 문장에 나온 순서입니다. 식을 확인해 주세요.'),
    'choice 계산식 = ' + JSON.stringify(formulas.map((f) => f.label)),
    'let _가능 = ' + pick('ok'),
    'show 결과 = _가능?(' + pick('expr') + '):"—"',
    'alert !_가능 => "0으로 나눌 수 없어요."',
  ]
  return lines.join('\n')
}

// A number in an arbitrary goal does not by itself imply arithmetic.
// Preserve external-capability denials, explicit edits and non-arithmetic
// questions. The learned decoder has no notion of calendars or percentages.
function question(text) {
  if (
    typeof text !== 'string' ||
    text.length > 220 ||
    !/[가-힣]/.test(text) ||
    missingCapability(text)
  )
    return false
  const words = text.normalize().replace(/\s/g, '')
  if (
    mentionsMedication(words) ||
    /[=:：<>%@％~]|타이머|카운터|카운팅|계수기|체크리스트|기록|메모장|버튼|목록|추가해|지워|삭제|수정|변경|알람|알림|카메라|실시간|조회|검색|보내|결제해|송금|연동|진단|처방|복용|혈당|투약|약물|인슐린|주문해|어디|추천|언제|누가|비밀번호|기온|날씨|환율|거리순|소요시간|경과시간|확률|퍼센트|할인율|이자율|공식대로/.test(
      words
    )
  )
    return false
  if (
    /[0-9](?:시(?:간|[0-9])|년|월[0-9]|만(?:원|개|명)|천원|억|퍼센트|프로)|[0-9][-/.][0-9]+[-/.][0-9]/.test(
      words
    )
  )
    return false
  return /몇|며칠|얼마|어떤수|구하(?:시오|세요|여라|라)|구해(?:주|줘)|무엇(?:입|인|일|이)|값은|답은|결과는|개수는|모두합|다합|계산해/.test(
    words
  )
}

// A capacity question can ask for whole groups. Unlike a general
// arithmetic tree, division may need to round even after a field edit.
function allocation({ values, segments }) {
  if (values.length !== 2) return null
  const sentence = segments.join('#').replace(/\s/g, '')
  const group =
    /(?:몇|최소)(묶음|그룹|모둠|상자|봉지|꾸러미|팀|조|줄|대|번|박스|박|방|테이블|봉투|팩|세트|판|통)/
  if (!group.test(sentence) || /남|빼|더하|제외|배수|요금|원씩/.test(sentence)) return null
  const whole =
    /가득|완성|온전|완전|꽉|최대몇|다채운/.test(sentence) && !/필요|최소|적어도/.test(sentence)
  if (
    !whole &&
    !/필요|최소|적어도|되려면|모두담|전부담|(?:(?:몇)(?:팀|조|모둠|그룹))(?:이나|이|을|으로|[?!.]|$)/.test(
      sentence
    )
  )
    return null
  const units = segments
    .slice(1)
    .map(
      (s) =>
        s
          .trim()
          .match(/^(사람|명|인승|좌석|석|자리|개|장|권|마리|알|송이|자루|켤레|병|벌|잔|매)/)?.[1]
    )
  if (!units.every(Boolean)) return null
  const family = (u) => (/^(?:사람|명|인승|좌석|석|자리)$/.test(u) ? '명' : u)
  if (family(units[0]) !== family(units[1])) return null
  const per = units.map(
    (u, k) =>
      /인승|좌석|석|자리/.test(u) ||
      /^\s*씩/.test(segments[k + 1].trim().slice(u.length)) ||
      /(?:정원|당|마다|[한1](?:줄|팀|모둠|그룹|봉지|상자|팩|박스)에)\s*$/.test(segments[k])
  )
  if (per[0] === per[1]) return null
  return { quotient: per[0] ? [1, 0, '/'] : [0, 1, '/'], whole }
}

/** Return an editable Korean word problem when the request fits the
 * learner's scope. The relative rank is for preview selection only. */
export function designQuantities(text) {
  if (!question(text)) return null
  const plain = text.normalize().replace(/(?<=[0-9]),(?=[0-9]{3}(?:\D|$))/g, '')
  const mixed =
    /(?:두|세|네|다섯|여섯|일곱|여덟|아홉|열|스무|스물|서른|마흔|쉰|예순|일흔|여든|아흔)\s*(?:개|장|상자|명|봉지|마리|묶음|대|송이|권|병|자루|줄|곳|팩|잔)/.test(
      plain
    )
  // A phrase such as "두 사람이 가진 물건" can refer back to two
  // already enumerated owners. Prefer explicit literals when there are
  // enough, unless distribution gives a counter another arithmetical role.
  const distribution = mixed && /씩|마다|당|나누|나눠|분배|한데|중에/.test(plain)
  const spoken = !distribution && plain.match(/[0-9]+/g)?.length >= 2 ? plain : transcript(plain)
  const data = propose(spoken)
  if (!data) return null
  const { options } = data
  const rounding = allocation(data)
  const source = program(data, rounding)
  if (!valid([{ type: 'program', source }])) return null
  const score = rounding
    ? 1
    : 1 / options.reduce((s, c) => s + Math.exp(c.score - options[0].score), 0)
  return Object.freeze({
    source,
    score,
    features: Object.freeze(rounding ? [flag, 'quantity:whole'] : [flag]),
    examples: Object.freeze([]),
    caption: '문장 계산기',
    isolated: true,
  })
}

// A comparative term in a word problem can spuriously open a table.
// Only supersede an inferred ranking when the question asks for a single
// unknown number and supplies an arithmetic relation.
function isUnrelatedEstimate(design, text) {
  if (design?.features.some((k) => k.startsWith('containers='))) {
    // Use explicitly spoken total/per-unit roles before a learned guess
    // about which of two values with the same unit is the capacity.
    return designQuantities(text)?.features.includes('quantity:whole') === true
  }
  if (design?.features.includes('role:capacity') || design?.features.includes('role:box')) {
    const s = text.replace(/\s/g, '')
    const target = s.match(/몇(개|권|장|대|세트|마리|잔|컵)/)?.[1]
    return !!target && s.includes(target + '씩') && /상자|팩|봉지|박스|묶음/.test(s)
  }
  if (!design?.features.includes('role:rank')) return false
  const phrase = text.replace(/\s/g, '')
  return (
    /어떤수|미지수/.test(phrase) &&
    /곱|나누|나눠|더하|더한|빼/.test(phrase) &&
    !/최대|최소|평균|정렬|순위|크기순|가장|가격|수익|비교/.test(phrase)
  )
}

function matches(design) {
  return design?.features.includes(flag)
}

/** Add the arithmetic fallback to a normal catalog. Custom aliases always
 * win. The standard plan() and createPlanner() keep their existing behavior. */
export function createQuantityPlanner(markdown = '') {
  const base = createPlanner(markdown)
  const wrap =
    (planner) =>
    (text, previous = []) => {
      const prior = planner(text, previous)
      if (prior) {
        // A goal count such as "12개" can lead to an accidental counter.
        // Preserve explicit tools, custom catalogs and follow-up edits.
        if (
          prior.length !== 1 ||
          (prior[0].type !== 'counter' && !isUnrelatedEstimate(proposalFor(prior), text)) ||
          base.aliases.length ||
          previous.some((v) => v.type === 'counter') ||
          /목표|세어|세줘|더해줘|카운트|횟수/.test(text)
        )
          return prior
      } else if (!valid(previous)) return null
      const design = designQuantities(text)
      return design ? markProposal([{ type: 'program', source: design.source }], design) : prior
    }
  return Object.freeze({
    aliases: base.aliases,
    planner: wrap(base.planner),
    interimPlanner: wrap(base.interimPlanner),
    guard: (text, next, previous = []) =>
      matches(proposalFor(next))
        ? question(text) && !/[0-9]$/.test(text.trim())
        : base.guard(text, next, previous),
  })
}
