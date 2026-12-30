// Bind independent predictions from the same sentence into a typed record plan.
// Free text is never evaluated. Source code is produced by the existing compiler.
import { label } from './tag.mjs'
import { interactive } from './interactive.mjs'
import { evidence } from './evidence.mjs'
import { accepted } from '../parallel/planner.mjs'
import { createGuard, repair } from '../guard/planner.mjs'
import { inspectPacket } from '../guard/verify.mjs'
import { requirements } from '../guard/requirements.mjs'
import { createMachine } from '../../public/program.js'
import { valid } from '../../public/schema.js'

// The legacy compiler supports cost brackets, dates and compound aggregates
// beyond the expressive range of a one-row map and reduction.
const complex =
  /합계에서|차감한|한번도없|표시를둘다|시각|요일|기간|날짜|자정|경과|일정|첫날|같은날|며칠|몇박|선착순|절반|공짜|무료|할인|묶|나머지|반올림|최소몇|최대한|까지만|음수|한도|상한|비율|비중|퍼센트|[가-힣]률|[가-힣]율|0(?:원|점|분)?으로|모자라|동률|순위|등수|[0-9]위|차이가|예상.*실제|예상.*걸린|[0-9]점은포함|나누면|(?:합계|총액|평균)(?:가|이|은|는)\d|있으면0|없으면0|[두세네]단계/
const actions = new Set('PAIR TASK VOTE QUIZ STEP RATIO DRAW LOG TIMER VALUE'.split(' '))
const reductions = new Set('HIGH LOW SUM MEAN COUNT RAW DISTINCT'.split(' '))
const arithmetic = new Set('MUL SUB DIV ADD'.split(' '))
const comparisons = new Set('GE LE LT GT'.split(' '))
function best(tags, match) {
  return tags
    .filter((x) => match(x.tag))
    .sort((a, b) => b.score - a.score || b.text.length - a.text.length)[0]
}
function noun(t) {
  if (!t) return ''
  const word = t.text.replace(/\s+/g, '').replace(/(?:이름|여부)$/, '') || t.text.trim()
  return /^[가-힣]{1,12}$/.test(word) ? word : ''
}
function bounds(text, tags) {
  const result = []
  for (const part of tags.filter((t) => comparisons.has(t.tag))) {
    const left = Array.from(text)
      .slice(Math.max(0, part.start - 18), part.start)
      .join('')
      .replace(/[\s,]/g, '')
    const m = left.match(/(-?\d+(?:\.\d+)?)(만|천|백)?[a-zA-Z°℃가-힣]{0,5}$/)
    if (!m) continue
    const n = Number(m[1]) * ({ 만: 10000, 천: 1000, 백: 100 }[m[2]] || 1)
    if (Number.isFinite(n)) result.push({ op: part.tag.toLowerCase(), n })
  }
  return result
}
export function bind(text, tags, base) {
  const role = (name) => best(tags, (k) => k === name)
  const plain = text.replace(/\s+/g, '')
  const primary = best(tags, (k) => reductions.has(k))
  const map = best(tags, (k) => arithmetic.has(k))
  const g = role('GROUP')
  const groupRoot = Array.from(
    text.matchAll(/(?:^|[\s,])([가-힣]{1,10}?)(?:별로|별\s|마다|\s+단위로)/g),
    (m) => m[1]
  )
    .filter((t) => !/(?:때|할|날|매일|매번|번|회|판|건)$/.test(t))
    .at(-1)
  const named = (g && groupRoot) || noun(role('KEY'))
  const f = role('FLAG')
  const neg = role('NEG')
  const distinct = role('DISTINCT')
  const latest = role('UPSERT')
  const measure = [
    ...new Set(
      tags
        .filter((t) => t.tag === 'NUM')
        .map((t) => {
          const word = noun(t)
          if (!word) return ''
          // Restore a missing beginning in a field name if the tag starts in a word.
          const before =
            Array.from(text)
              .slice(Math.max(0, t.start - 8), t.start)
              .join('')
              .match(/[가-힣]+$/)?.[0] || ''
          return before.length <= 4 && !/(?:이랑|하고|와|과|한|을|를)$/.test(before)
            ? before + word
            : word
        })
        .filter(Boolean)
    ),
  ]
  const isRecord = base.scope === 'record'
  // Keep compound programs and independently grounded conditions when the model
  // supplies no new information. Slot scores do not override an explicit bound.
  if (!primary && !map && !latest) return null
  if (!primary && !isRecord && !/합쳐|얼마|전체|총|합산|누적/.test(plain)) return null
  if (isRecord && !map && !g && !latest && !neg && !distinct) return null
  const bound = isRecord && base.bound.length ? base.bound : bounds(text, tags)
  if (bound.length > 2) return null
  const groupWord =
    !!g &&
    !/전부합쳐|모두합쳐|전체합계|모든기록|상관없이|구분없이|통틀어/.test(plain) &&
    !/때마다|할때마다|매번/.test(g.text.replace(/\s/g, ''))
  const reduce = distinct
    ? 'distinct'
    : primary?.tag.toLowerCase() ||
      (isRecord ? base.reduce : null) ||
      (map || latest ? 'sum' : null)
  if (!reduce) return null
  if (primary?.text.trim() === '제일' && /제일최근/.test(plain)) return null
  const list = reduce === 'raw' || reduce === 'distinct'
  const group = !list && (groupWord || !!base.group || !!(latest && named))
  // A predicate can expose the name of an omitted checkbox: bind the noun
  // immediately before the participle, only with a predicted filter span.
  const inferredFlag =
    (neg || role('POS')) &&
    text.match(
      /(?:^|[\s,])([가-힣]{2,9}?)(?:한|된|인|하지\s*않은)\s*(?:건|것|일|사람|날|경우)\s*(?:만|빼|제외)/
    )?.[1]
  const flag =
    base.flag ||
    inferredFlag ||
    (f && (/여부|체크|했는지|인지|표시/.test(plain) || neg || role('POS')) ? noun(f) : null) ||
    null
  const write =
    (latest && /최근|마지막|덮어|갱신|새로운|최신|최종|교체|업데이트|수정/.test(plain)) ||
    base.write === 'upsert'
      ? 'upsert'
      : 'append'
  const key = !!(base.key || group || list || named || write === 'upsert')
  const op = base.map && base.map !== 'x' ? base.map : map?.tag.toLowerCase() || 'x'
  if (op !== 'x' && (list || reduce === 'count') && !bound.length) return null
  const numbers =
    op !== 'x'
      ? 2
      : Number(
          (!list && reduce !== 'count') ||
            bound.length > 0 ||
            base.numbers > 0 ||
            measure.length > 0
        )
  if (!numbers && !key && !flag) return null
  const operands = base.operands?.length ? base.operands : measure.slice(0, numbers)
  const groupName = key ? base.groupName || named : ''
  if (group && !groupName && !/별로|마다|단위로|끼리/.test(plain)) return null
  const input = {
    scope: 'record',
    key,
    group,
    groupName,
    write,
    numbers,
    flag,
    polarity: flag
      ? neg && (!role('POS') || neg.score > role('POS').score)
        ? 'no'
        : base.polarity || 'yes'
      : null,
    operands,
    map: op,
    reduce,
    bound,
    logic: base.logic || (/거나|또는|혹은/.test(plain) ? 'or' : 'and'),
  }
  return input
}

export function createCompose({ verify = true } = {}) {
  const guard = createGuard()
  function inspect(text, base = []) {
    if (!accepted(text))
      return { path: 'blocked', specs: null, tags: [], checks: [], contract: { scope: 'blocked' } }
    const original = requirements(text)
    const fallback = (tags = [], rejected = []) => {
      const prev = guard.inspect(text, base)
      return { ...prev, path: 'guard/' + prev.path, tags, rejected }
    }
    if (original.scope === 'external' || text.length > 256) return fallback()
    const plain = text.replace(/\s+/g, '')
    if (complex.test(plain) || (plain.match(/여부|했는지|았는지/g) || []).length > 1)
      return fallback()
    // A known compound contract is protected from a cascade of unrelated
    // low-confidence span predictions.
    if (
      original.scope === 'record' &&
      (original.flag || original.group || original.bound.length || original.map !== 'x') &&
      !(/제외|빼고|않은|안한/.test(plain) && !original.flag && !original.bound.length)
    )
      return fallback()
    const tags = label(text).spans.filter(
      (x) =>
        x.score >= 0.61 &&
        (x.text.trim().length >= 2 ||
          ['CONST', 'VALUE'].includes(x.tag) ||
          (x.tag === 'GROUP' && /별|각/.test(x.text)) ||
          (x.tag === 'KEY' && x.score > 0.93) ||
          (x.tag === 'NUM' && x.score > 0.92))
    )
    const strongest = best(tags, (x) => actions.has(x))
    const aggregate = best(tags, (x) => reductions.has(x))
    const actionFirst =
      strongest &&
      strongest.score >= 0.72 &&
      (!aggregate ||
        strongest.score >= aggregate.score ||
        ['VALUE', 'STEP'].includes(strongest.tag))
    if (
      actionFirst &&
      (original.scope !== 'record' ||
        (!original.bound.length && !original.group && !original.flag && original.map === 'x'))
    ) {
      const specs = interactive(text, tags)
      if (specs) {
        for (const app of specs) if (app.type === 'program') createMachine(app.source)
        return { path: 'action', specs, tags, checks: [], contract: { scope: 'action' } }
      }
    }
    if (original.scope === 'record' && original.bound.length > 1) return fallback(tags)
    const c = bind(text, tags, original)
    if (!c) return fallback(tags)
    if (
      original.scope === 'record' &&
      original.group &&
      !c.group &&
      !['distinct', 'raw'].includes(c.reduce)
    )
      return fallback(tags)
    if (
      original.scope === 'record' &&
      !c.flag &&
      !c.group &&
      c.map === 'x' &&
      original.reduce === c.reduce &&
      c.write === original.write
    )
      return fallback(tags)
    const conflicts = verify ? evidence(text, c) : []
    if (conflicts.length) return fallback(tags, conflicts)
    try {
      const plan = repair(text, c)
      const issues = inspectPacket(plan.packet, c)
      if (issues.length)
        return fallback(
          tags,
          issues.map((code) => ({ code }))
        )
      const specs = [{ type: 'program', source: plan.source }]
      if (!valid(specs)) return fallback(tags, [{ code: 'schema' }])
      createMachine(plan.source)
      return {
        path: 'record',
        specs,
        tags,
        checks: [{ candidate: 'program', issues }],
        contract: c,
      }
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof RangeError)) throw error
      return fallback(tags, [{ code: 'compile' }])
    }
  }
  const planner = (text, base) => inspect(text, base).specs
  planner.guard = guard.guard
  planner.inspect = inspect
  return planner
}
