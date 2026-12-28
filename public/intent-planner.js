import { createRecordPlanner } from './notebooks.js'
import { recordProgram } from './field-engine.js'
import { composeGoal } from './semantic.js'
import { inferQuery } from './intent-records.js'
import { missingCapability, mentionsMedication } from './capabilities.js'
import { markProposal, proposalFor, valid } from './schema.js'

const marker = 'learned:spans'
const composition = 'learned:composition'
const protectedRequest =
  /실시간|알림|알려줘야|연동|자동인식|검색해|가져와|전송|보내줘|송금|결제해|버튼|카운터|체크리스트|타이머|계산기|카메라|복용|혈압|인슐린|비밀번호|복약|투약|진단|처방|카드번호|제외|말고|아니라|취소|삭제|바꿔|수정해|빼고|이거나|또는|예측|추천/
function eligible(text) {
  return (
    typeof text === 'string' &&
    text.length <= 256 &&
    /[가-힣]{2}/.test(text) &&
    !/[\p{Cc}\p{Zp}\p{Zl}{}<>@\\;:：\x60]|(?:^|\s)-\s*\d/u.test(text) &&
    !protectedRequest.test(text.replace(/\s/g, '')) &&
    !missingCapability(text) &&
    !mentionsMedication(text)
  )
}
const groupSignal = /[가-힣](?:\s*별(?:로|마다)?|마다|끼리)(?=\s|,|$)|(?:^|\s)각\s/
const tag = (design) => markProposal([{ type: 'program', source: design.source }], design)
const compact = (s) => s?.replace(/[\s_]/g, '')

function preferGroup(text, proposed, current) {
  if (!current) return true
  if (!groupSignal.test(text)) return false
  const filtered = proposed.features.includes('op:where')
  const existing = current.outline?.split(' | ').slice(1) ?? []
  if (existing.some((s) => s.startsWith('during ') && !proposed.outline.split(' | ').includes(s)))
    return false
  // Preserve the richer goal planner's constraints, formulas, filters,
  // time handling and rankings. Do not drop a clause from a request.
  const simpleCount =
    proposed.outline.endsWith(' | count') &&
    /횟수|건수|개수|몇\s*(?:건|번|개)/.test(text) &&
    !current.outline?.includes(' | by ') &&
    !/당|비율|나눠서 계산|글자 수|단어 수/.test(text)
  if (
    (!simpleCount || filtered) &&
    existing.some((s) =>
      /^(?:let|only|unique|combine|meanRatio|require|remain|roster|signed|cover|done|delta|[lg][te])\b/.test(
        s
      )
    )
  )
    return false
  if (filtered) return true
  if (current.features.includes('groupBy') || current.outline?.includes(' | by ')) {
    const keys = proposed.outline
      .split(' | ')[0]
      .split(' ')
      .map((s) => s.replace(/#.*$/, ''))
    const source = compact(current.source)
    const moreKeys = keys.some((k) => !source.includes(compact(k)))
    const functions = proposed.features.filter((f) => /^op:(sum|mean|min|max|count)$/.test(f))
    const currentMeasures = current.source.match(/\b(?:sum|mean|min|max|len)\(map\(/g)?.length ?? 0
    return (
      moreKeys ||
      (functions.length > 1 && functions.length > currentMeasures) ||
      (/\| (asc|desc) /.test(proposed.outline) && !current.source.includes('orderBy('))
    )
  }
  return !current.query || current.query.where.every((f) => f.cmp === '=')
}

function recover(text, current) {
  const old = current?.query
  const filler = /^(?:그 중|이 중|그중|전체|근데|저기|단|거기|그거) /
  const day = text.match(/[월화수목금토일]요일/)?.[0]
  if (
    old &&
    !day &&
    !filler.test(old.target ?? '') &&
    old.target !== '수' &&
    !/[을를이가은는]$/.test(old.target ?? '') &&
    !/(?:이고|이면서|인데|이고요|이고서|또한|동시에|면서|넘는|미만|초과|이상|이하)/.test(text)
  )
    return null
  if (
    /별로|(?<!주말|주중|평일|요일|아침|저녁|때)마다|정렬|순위|나눠|비율|합친비용|나누|차이|평균.*(?:가장|제일)|(?:가장|제일).*평균|최대몇|최소몇/.test(
      text.replace(/\s/g, '')
    )
  )
    return null
  const inference = inferQuery(text)
  if (!inference) return null
  const { query, score, interpretation } = inference
  if (old) {
    // Keep an existing interpretation unless the model recovered a
    // missing condition or a more complete noun with the same meaning.
    const anchoredDay =
      day &&
      !old.where.some((x) => x.value === day) &&
      query.where.some((x) => x.value === day) &&
      old.where.length === 1 &&
      query.target === old.target &&
      old.op === query.op
    if (
      !anchoredDay &&
      !old.where.every((x) =>
        query.where.some(
          (y) => x.cmp === y.cmp && x.value === y.value && compact(x.column) === compact(y.column)
        )
      )
    )
      return null
    const cleanTarget =
      query.target &&
      old.target &&
      old.target !== query.target &&
      ((old.target === '수' && query.target.endsWith(' 수')) ||
        (/[을를이가은는]$/.test(old.target) &&
          compact(old.target).slice(0, -1) === compact(query.target)) ||
        old.target.replace(filler, '') === query.target)
    if (query.where.length === old.where.length && !anchoredDay && !cleanTarget) return null
  }
  if (query.where.some(({ column, value }) => !column || !value)) return null
  const app = recordProgram('', query, true)
  if (!app) return null
  return Object.freeze({
    source: app.source,
    caption: app.summary,
    isolated: true,
    score,
    interpretation,
    query: Object.freeze({
      ...query,
      where: Object.freeze(query.where.map((x) => Object.freeze({ ...x }))),
    }),
    features: Object.freeze(['learned:records', marker, 'records:' + query.op]),
    examples: Object.freeze([]),
  })
}

/** Ordinary catalog + two local learned decoders. No suggestions or
 * user-entered rows are shared across calls or installations. */
export function createIntentPlanner(markdown = '') {
  const base = createRecordPlanner(markdown, { infer: true })
  const route = (plan, text, previous) => {
    const prior = plan(text, previous)
    if (!eligible(text) || !valid(previous)) return prior
    const current = proposalFor(prior)
    if (
      prior &&
      (base.aliases.length ||
        prior.length !== 1 ||
        (!current && (prior[0].type !== 'counter' || previous.some((v) => v.type === 'counter'))))
    )
      return prior
    if (previous.length && /추가해|바꿔|지워|변경해|대신/.test(text)) return prior
    // A direct calculation or predicate already has an input and an
    // immediate result. Its comparison is not a filter on stored rows.
    if (current?.features.includes('op:show')) return prior
    const composed = composeGoal(text, current?.outline)
    if (composed && preferGroup(text, composed, current)) return tag(composed)
    if (current?.outline?.includes(' | during ')) return prior
    if (
      current &&
      !current.query &&
      (current.features.includes('learned:quantities') ||
        current.outline ||
        current.features.includes('groupBy')) &&
      !/인 |이면서|미만|이상|초과|이하|넘는/.test(text)
    )
      return prior
    const recovered = recover(text, current)
    return recovered ? tag(recovered) : prior
  }
  // The session passes the same immutable base during a turn. Consume
  // a complete learned prediction at most once when the transcript did
  // not change. Never cache the VM, values, mutable inputs or failures.
  const drafts = new WeakMap()
  function interimPlanner(text, previous = []) {
    const specs = route(base.interimPlanner, text, previous)
    const goal = proposalFor(specs)
    if (Object.isFrozen(previous) && goal?.features.some((f) => f === marker || f === composition))
      drafts.set(previous, { text, goal })
    else drafts.delete(previous)
    return specs
  }
  function planner(text, previous = []) {
    const draft = drafts.get(previous)
    drafts.delete(previous)
    return draft && draft.text === text ? tag(draft.goal) : route(base.planner, text, previous)
  }
  return Object.freeze({
    aliases: base.aliases,
    planner,
    interimPlanner,
    guard: (text, next, previous = []) => {
      const d = proposalFor(next)
      if (!d?.features.some((f) => f === marker || f === composition))
        return base.guard(text, next, previous)
      return eligible(text) && !/[0-9<>=]$/.test(text.trim())
    },
  })
}
