import { records, recordProgram } from './field-engine.js'
import { expandRecord, focus } from './phrases.js'
import { missingCapability, mentionsMedication } from './capabilities.js'
import { createQuantityPlanner } from './quantities.js'
import { valid, markProposal, proposalFor } from './schema.js'

const tag = 'learned:records'
const korean = /[가-힣]{2}/
const predicates =
  /(?:인\s|인$|이[던면고]|이야|야[.!]?$|이에요|예요|입니다|이면서|일\s*때|[가-힣]면 |이상|이하|초과|미만|보다|넘는|까지|부터|에[서 ]|의 |[><=])/
const relation =
  /\b(?:where|with|when|if|whose|which|having|given|has|have|had|of|for|on|in|equals?|is|was|are|were|being|under|over|above|below|than)\b|\d|[><=]/i

// This planner can construct a blank editable log. It has no access to
// a pre-existing database, device sensors, files or third-party services.
function candidate(text, implied = false) {
  if (
    typeof text !== 'string' ||
    text.length > 256 ||
    /[\p{Cc}\p{Zp}\p{Zl}{}\\\x60:：]|<\s*\/?[a-z]+\s*>/iu.test(text) ||
    missingCapability(text) ||
    /(?:^|\s)-\d/.test(text)
  )
    return false
  if (!korean.test(text))
    return (
      relation.test(text) &&
      /\b(?:what|who|which|when|where|whose|how (?:many|much)|list|count|name|give|find|show|display|return|average|mean|total|maximum|minimum|most|fewest|least|highest|lowest|sum|number)\b/i.test(
        text
      ) &&
      !/\b(?:or(?! equal to)|each|every|compare|difference|sort|group by|median|percentage of|ratio|we|our|i|my|us|should|will|would|predict|recommend|password|split|calculate|convert|build|button|click|press|toggle|increment|decrement|map|nearest|nearby|weather|today.s|latest|live|remove|delete|send|download|fetch|notify|timer|counter|checklist|medication|prescribe|diagnose|treatment|current (?:price|weather|traffic)|real.time|in real time)\b/i.test(
        text
      )
    )
  const raw = text.replace(/\s/g, '')
  // An introduction can explain why a user is comparing records.
  // A request for a comparison itself requires a different planner.
  if ((implied ? focus(text).replace(/\s/g, '') : raw).includes('비교')) return false
  // An attached noun ending in 약 alone is ambiguous. Keep explicit
  // medication requests with the medical capability check above.
  return (
    (implied || predicates.test(text)) &&
    !text
      .split(/\s+/)
      .some((word) => mentionsMedication(word) && !/[가-힣]약[이가은는]/.test(word)) &&
    !/(?:최대몇|최소몇|어느|나눠|나누|차이|이거나|또는|평균.*(?:제일|가장)|(?:가장|제일).*평균|어디|어떤|누구|선택해|비율|정렬|각각|순위|마다|[가-힣]별로|바꿔|고쳐|추가해|취소|삭제|제거|수정해|대신|알림|타이머|카운터|체크리스트|버튼|계산기|켜줘|자동|카메라|인식해|연동|실시간|가져와|불러와|송금|결제해|전송|보내줘|문자보내|진단|혈압|인슐린|처방|복용|투약|약물|복약|약품|비밀번호)/.test(
      raw
    )
  )
}

const collapse = (s) => s.replace(/\s/g, '').toLowerCase()
function explicit(app) {
  const { query, question, ko } = app
  if (app.penalty > (ko ? 2.5 : 5)) return false
  if (!ko) {
    // The English model permits both "under 6 hours" and "hours less
    // than 6". A copied pronoun cannot identify a literal or an input.
    const empty =
      /^(?:i|me|my|we|our|you|your|it|this|that|these|those|a|an|the|of|and|from|on|in|as|at|by|for|then|which|what|who|each|every|many|how|is|are|were|was|time to|all)$/i
    return (
      !empty.test(query.target) &&
      query.where.every(
        ({ column, value }) =>
          !empty.test(column) &&
          !empty.test(value) &&
          !/\b(?:you|your|my|our)\b/i.test(column + ' ' + value)
      )
    )
  }
  const text = collapse(question)
  // Field and literal are already restricted to a small alphabet by the
  // decoder. Here require a local grammatical link to a *condition* before
  // displacing another planner's proposal.
  return query.where.every(({ column, value, cmp }) => {
    const name = collapse(column)
    const literal = collapse(value).replaceAll('.', '\\.')
    const pair = name + '[은는이가]?' + literal
    if (cmp !== '=')
      return new RegExp(
        pair + '(?:이상|이하|초과|미만|보다|넘는|안되|부터|까지)|' + name + '[<>]=?' + literal
      ).test(text)
    if (/[을를]$/.test(value) && /\s/.test(column)) return false
    if (/(?:[0-9]|한|두|세|네|다섯|여섯)\s*(?:개|명|대|번|건|장)이?$/.test(value)) return false
    if (/^(?:그|이|그것|나|너|몇|어느|어떤|누구|전부|모두|모든|내|총)$/.test(value)) return false
    return (
      new RegExp(
        pair + '(?:인|일때|이?면|라면|이?고|이면서|였던|이었던)|' + name + '=' + literal
      ).test(text) ||
      (['mean', 'min', 'max', 'sum'].includes(query.op) &&
        new RegExp(literal + name + '[의에]').test(text))
    )
  })
}

function explicitDesign(text) {
  if (!candidate(text)) return null
  const parsed = records(text)
  if (!parsed || !explicit(parsed)) return null
  return asDesign(parsed, Math.exp(-parsed.penalty / 2))
}

function asDesign({ source, query, summary }, score, interpretation) {
  const where = Object.freeze(query.where.map((c) => Object.freeze({ ...c })))
  return Object.freeze({
    source,
    caption: summary,
    query: Object.freeze({ ...query, where }),
    score,
    ...(interpretation ? { interpretation } : {}),
    features: Object.freeze([tag, 'records:' + query.op]),
    examples: Object.freeze([]),
    isolated: true,
  })
}

/** Create a private, bounded record keeper from a question. Metadata
 * describes the generated defaults. User-entered rows stay in the VM. */
export function designRecords(text, { infer = false } = {}) {
  const direct = explicitDesign(text)
  if (!infer || !candidate(text, true) || !korean.test(text)) return direct
  const inferred = expandRecord(text, explicitDesign, direct)
  if (!inferred) return direct
  // The tagger never inserts source. Compile the restored fields from
  // scratch, including the regular field, type and program limits.
  const { query, score, interpretation } = inferred
  const compiled = recordProgram('', query, true)
  return compiled ? asDesign(compiled, score, interpretation) : direct
}

/** Add record questions to a quantity-aware catalog. Explicit tools,
 * authored programs, aliases and ongoing edits have priority. */
export function createRecordPlanner(markdown = '', { infer = false } = {}) {
  const base = createQuantityPlanner(markdown)
  const wrap =
    (planner) =>
    (text, previous = []) => {
      const prior = planner(text, previous)
      if (prior) {
        if (
          prior.length !== 1 ||
          base.aliases.length ||
          (!korean.test(text) &&
            !/\b(?:where|whose|when|having|with|if|equals?|more than|less than|greater than)\b|\d/.test(
              text.toLowerCase()
            )) ||
          (!proposalFor(prior) &&
            (prior[0].type !== 'counter' || previous.some((v) => v.type === 'counter')))
        )
          return prior
      } else if (!valid(previous)) return null
      const goal = designRecords(text, { infer })
      return goal ? markProposal([{ type: 'program', source: goal.source }], goal) : prior
    }
  return Object.freeze({
    aliases: base.aliases,
    planner: wrap(base.planner),
    interimPlanner: wrap(base.interimPlanner),
    guard: (text, next, previous = []) =>
      proposalFor(next)?.features.includes(tag)
        ? candidate(text, infer) && !/[0-9<>=]$/.test(text.trim())
        : base.guard(text, next, previous),
  })
}
