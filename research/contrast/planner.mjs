import { createProbe } from '../probe/planner.mjs'
import { accepted } from '../parallel/planner.mjs'
import { predictor } from '../probe/network.mjs'
import { anchors, normalizePlan, counter } from '../probe/ground.mjs'
import { constraints } from '../probe/contract.mjs'
import { compile } from '../probe/compile.mjs'
import { probe } from '../probe/verify.mjs'
import { interactive } from '../compose/interactive.mjs'
import { interactive as widgets } from '../execute/interactive.mjs'
import { valid } from '../../public/schema.js'
import { readIntent } from './reader.mjs'
import weights from './paired.json' with { type: 'json' }

// Special-purpose behavior beyond one map/filter/reduce stays on the old route.
const compound =
  /(?:합계|총액|평균)(?:가|이|은|는)\d|같은날|날에간|0(?:원|분|점)으로|원까지만|묶음|예상.*걸린|마이너스|전부합쳐|상한|할인|절반|무료|공짜|구간별|한도|동점|동률|동일한값|선착순|낮은순|높은순|오름차순|내림차순|정렬|순위|제일.*(?:곳|누구|어디)|가장.*(?:곳|누구|어디)|같은곳|등수|[0-9]위|나머지|반올림|이월|양수|음수|[가-힣]률|퍼센트|비율|최대\d+명|요일|기간|시각|자정|일정|주별|월별|일별|날짜|며칠째|얼마나남|남은금액|한번도없|연속|그래프|추이|최소몇|경과|빠르든|합계에서|평균도|합계도|얼마씩내|최고와최저|차이가|예상.*실제|0으로|넘거나|넘고|(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)(?:명|건|개|회|장|번)(?:넘|이상|미만|이하|초과)/
function legacy(a) {
  const { old: o, plain: s } = a
  if (
    compound.test(s) ||
    a.thresholds.length > 1 ||
    (s.match(/여부|했는지|았는지/g) || []).length > 1
  )
    return true
  if (o.scope !== 'record') return false
  return (
    o.bound.length > 1 ||
    o.map === 'positiveDiff' ||
    (!a.n && !!(o.group || o.flag || o.bound.length || o.map !== 'x'))
  )
}

// The second network is deliberately evaluated before the first. Arbitration
// compares them afterwards, with abstention on weak or incompatible readings.
export function arbitrate(proposal, review) {
  const selected = { ...proposal.plan },
    edits = [],
    conflicts = []
  if (review) {
    for (const [role, v] of Object.entries(review.plan)) {
      if (role !== 'mode' && (selected.mode !== 'record' || review.plan.mode !== 'record')) continue
      if (selected[role] === v) continue
      const strong = review.scores[role] > 0.6 && review.margin[role] > 2.4
      if (!strong) continue
      conflicts.push(role)
      if (
        proposal.confidence[role] < (role === 'mode' ? 0.82 : 0.75) ||
        (review.scores[role] > 2.4 && review.margin[role] > 6)
      ) {
        selected[role] = v
        edits.push(role)
      }
    }
  }
  return { selected, edits, conflicts }
}
function bind(selected, a, rule) {
  const p = { ...selected, labels: a.labels, n: a.n, limit: a.limit }
  const s = a.plain
  if (!a.n) p.window = 'all'
  if (a.limit === undefined) p.where = 'any'
  if (!/이름|명단|명칭|제목|닉네임|그룹|별|끼리|같은|각각|중복/.test(s) && !a.labels.key)
    p.key = 'no'
  if (!/끼리|별|나눠서|따로|각각|각자|기준으로/.test(s) && !a.labels.key) p.group = 'no'
  if (!/덮어|갱신|새로|수정|바뀌|교체|최신|다시|대체|마지막|최종/.test(s) || a.n) p.write = 'append'
  if (!/표시|만|아닌|안된|여부|체크|않|빼고|제외|했는지|된것/.test(s)) p.flag = 'no'
  if (!/곱|가격|단가|수량|두값|두수|나눈|합친|차이|뺀|빼서|수익|에서.*빼|더한|나눠/.test(s))
    p.map = 'x'
  if (/총몇|모두몇/.test(s) && !/(건|회|번|명|차례|며칠)/.test(s.slice(s.lastIndexOf('몇'))))
    rule.reduce = 'sum'
  if (a.limit !== undefined && /며칠|몇날|횟수/.test(s)) rule.reduce = 'count'
  if (a.n) rule.write = 'append'
  if (/별로|별합|별평균|각각의|끼리따로/.test(s)) rule.group = 'yes'
  if (!a.labels.flag && !/여부|체크|표시|완료|하지않|안한|된것/.test(s) && a.limit !== undefined)
    rule.flag = 'no'
  return normalizePlan({ ...p, ...rule })
}
function action(mode, text) {
  if (mode === 'score' || mode === 'queue') {
    const title = mode === 'score' ? '점수판' : '대기 순서'
    const specs = widgets((mode === 'score' ? '점수판 ' : '대기열 ') + text)
    return specs?.[0]?.source?.startsWith('app ' + title + '\n') ? specs : null
  }
  return interactive(text, [{ text, tag: mode.toUpperCase(), score: 1 }])
}
export function createContrast({ verify = true, model = weights } = {}) {
  const old = createProbe(),
    predict = predictor(model)
  function inspect(text, base = []) {
    const info = { tests: [] }
    if (!accepted(text)) return { ...info, path: 'blocked', specs: null }
    const fallback = (reason) => {
      const result = old.inspect(text, base)
      return { ...info, path: 'probe/' + result.path, reason, specs: result.specs, legacy: result }
    }
    if (text.length > 256) return fallback('length')
    const a = anchors(text)
    if (a.old.scope === 'external' || legacy(a)) return fallback('compound')
    if (verify) info.review = readIntent(text)
    info.proposal = predict(text)
    Object.assign(info, arbitrate(info.proposal, info.review))
    const { mode } = info.selected
    const adjusted = info.edits.includes('mode')
    const c = adjusted ? 1 : info.proposal.confidence.mode
    if (mode === 'other' || c < 0.4) return fallback('uncertain')
    if (mode === 'step') {
      if (
        a.thresholds.length ||
        a.n ||
        /여부|이름|각각|시간을재|금액을적|직접입력|기록을입력/.test(a.plain)
      )
        return fallback('incompatible')
      info.plan = counter(text)
    } else if (mode === 'record') {
      const rule = constraints(text, a)
      if (
        !rule.reduce &&
        !rule.where &&
        !rule.map &&
        !a.n &&
        !rule.flag &&
        !/기록|입력|더하|누적|총|합쳐|얼마|몇번|몇개|모아|모으|회당|세어|가장|제일/.test(a.plain)
      )
        return fallback('no-evidence')
      info.plan = bind(info.selected, a, rule)
    } else {
      if (c < 0.56) return fallback('weak-action')
      const specs = action(mode, text)
      return specs && valid(specs) ? { ...info, path: 'action', specs } : fallback('widget')
    }
    const specs = compile(info.plan)
    if (!specs || !valid(specs)) return fallback('shape')
    const test = probe(specs, info.plan)
    info.tests.push(test)
    if (!test.ok) return fallback('execution')
    return { ...info, specs, path: mode }
  }
  const planner = (text, base) => inspect(text, base).specs
  planner.inspect = inspect
  planner.guard = old.guard
  return planner
}
