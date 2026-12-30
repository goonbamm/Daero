import { createCompose } from '../compose/planner.mjs'
import { interactive } from '../compose/interactive.mjs'
import { label } from '../compose/tag.mjs'
import { accepted } from '../parallel/planner.mjs'
import { createMachine } from '../../public/program.js'
import { valid } from '../../public/schema.js'
import { compile } from './compile.mjs'
import { probe } from './verify.mjs'
import { constraints } from './contract.mjs'
import { anchors, counter, normalizePlan } from './ground.mjs'
import { predictor } from './network.mjs'
import weights from './family.json' with { type: 'json' }

// The new compiler handles one collection and one main readout. Preserve
// established compound paths, and don't claim a simulation for them.
const complex =
  /합계에서|차감한|한번도없|표시를둘다|시각|요일|기간|날짜|자정|경과|일정|첫날|같은날|며칠|몇박|선착순|절반|공짜|무료|할인|묶음|나머지|반올림|최소몇|최대한|까지만|음수|한도|상한|비율|비중|퍼센트|[가-힣]률|[가-힣]율|0(?:원|점|분)?으로|모자라|동률|순위|등수|[0-9]위|차이가|예상.*실제|예상.*걸린|[0-9]점은포함|나누면|(?:합계|총액|평균)(?:가|이|은|는)\d|있으면0|없으면0|[두세네]단계|그래프|추이|평균도|합계도|한달|지난주|동안의|주별|월별|일별|간격으로/
function protect(a) {
  const { plain: s, old: o } = a
  if (
    o.scope === 'external' ||
    complex.test(s) ||
    a.thresholds.length > 1 ||
    (s.match(/여부|했는지|았는지/g) || []).length > 1
  )
    return true
  if (
    /(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)(?:명|건|개|회|장|번)(?:넘|이상|미만|이하|초과)|같은(?:곳|값|순위|사람)|무게.*길이|길이.*무게|[0-9].*넘(?:고|거나).*\d/.test(
      s
    )
  )
    return true
  if (o.scope !== 'record') return false
  if (o.bound.length > 1 || !['x', 'mul', 'div', 'sub', 'add'].includes(o.map)) return true
  if (a.n || (/제외|빼고|않은|안한/.test(s) && !o.flag && !o.bound.length)) return false
  return (
    (o.logic === 'or' && o.flag && o.bound.length) ||
    o.numbers >
      Number(!['count', 'raw', 'distinct'].includes(o.reduce) || o.bound.length > 0) +
        Number(o.map !== 'x')
  )
}
function compatible(specs) {
  if (!specs || !valid(specs)) return false
  try {
    for (const app of specs) if (app.type === 'program') createMachine(app.source)
    return true
  } catch (err) {
    if (err instanceof SyntaxError || err instanceof RangeError) return false
    throw err
  }
}
function record(prediction, a) {
  const p = { ...prediction.plan, mode: 'record', labels: a.labels, n: a.n, limit: a.limit }
  const s = a.plain
  // A literal must be grounded even if the learned axis is very confident.
  if (!a.n) p.window = 'all'
  if (a.limit === undefined) p.where = 'any'
  if (p.group === 'yes' && !a.labels.key && !/별|마다|끼리|각각|기준으로|분류|나눠|따로/.test(s))
    p.group = 'no'
  if (
    p.write === 'upsert' &&
    !/다시|새로|갱신|마지막|최근|바뀌|덮|최신|한번만|바꿔|최종|바꾸|수정|대체|교체/.test(s)
  )
    p.write = 'append'
  if (p.flag !== 'no' && !a.labels.flag && !/체크|여부|표시|했|만|빼|제외|아닌|안된|않/.test(s))
    p.flag = 'no'
  if (
    p.key === 'yes' &&
    p.group === 'no' &&
    !a.labels.key &&
    !/이름|명단|제목|누구|항목|하고|이랑|함께|같이|별로|마다|,|과|와/.test(s)
  )
    p.key = 'no'
  return normalizePlan(p)
}
export function createProbe({ verify = true, model = weights } = {}) {
  const predict = predictor(model),
    prev = createCompose()
  function inspect(text, base = []) {
    const tests = []
    if (!accepted(text)) return { path: 'blocked', specs: null, tests }
    let prediction, plan, reference
    function fallback() {
      const old = prev.inspect(text, base)
      return { path: 'compose/' + old.path, specs: old.specs, tests, prediction, plan, reference }
    }
    if (text.length > 256) return fallback()
    const a = anchors(text)
    if (protect(a)) return fallback()
    prediction = predict(text)
    const { mode } = prediction.plan,
      conf = prediction.confidence
    const rule = constraints(text, a)
    const old = a.old
    const trusted =
      old.scope === 'record' &&
      !a.n &&
      (old.map !== 'x' || old.bound.length || old.group || old.flag) &&
      !(/제외|빼고|않은|안한/.test(a.plain) && !old.flag && !old.bound.length)
    if (trusted) {
      a.limit = old.bound[0]?.n ?? a.limit
      Object.assign(rule, {
        key: old.key ? 'yes' : 'no',
        flag: old.flag ? (old.polarity === 'no' ? 'negative' : 'yes') : 'no',
        write: old.write,
        map: old.map,
        where: old.bound[0]?.op || 'any',
        reduce: old.reduce,
        group: old.group ? 'yes' : 'no',
        window: 'all',
      })
    }
    const click =
      /누르|누를|누른|클릭|탭할|한번에|한번당|마다.*씩|씩.*(?:목표|추가|세어|더해|쌓)/.test(a.plain)
    if (
      ((mode === 'step' && conf.mode >= 0.5) || click) &&
      !rule.group &&
      !rule.flag &&
      !rule.where &&
      !rule.map &&
      !a.n
    ) {
      plan = counter(text)
      if (plan) reference = { ...plan }
    } else if (
      trusted ||
      (((mode === 'record' && conf.mode >= 0.42) || (rule.reduce && conf.mode < 0.7)) &&
        (rule.reduce ||
          rule.map ||
          rule.group ||
          a.n ||
          a.thresholds.length ||
          (conf.mode > 0.76 && conf.reduce > 0.6)))
    ) {
      plan = record(prediction, a)
      reference = normalizePlan({ ...plan, ...rule })
      if (trusted) plan = reference
    } else if (
      !['record', 'step', 'other'].includes(mode) &&
      conf.mode >= 0.58 &&
      a.old.scope !== 'record'
    ) {
      const tags = [{ tag: mode.toUpperCase(), text, score: conf.mode }]
      if (mode === 'log') tags.push(...label(text).spans.filter((x) => x.tag === 'TEXT'))
      const specs = interactive(text, tags)
      if (compatible(specs)) return { path: 'action', specs, tests, prediction }
    }
    if (!plan) return fallback()
    const specs = compile(plan)
    if (!compatible(specs)) return fallback()
    if (!verify) return { path: 'direct', specs, tests, prediction, plan, reference }
    const first = probe(specs, reference)
    tests.push(first)
    if (first.ok) return { path: plan.mode, specs, tests, prediction, plan, reference }
    if (JSON.stringify(plan) !== JSON.stringify(reference)) {
      const replacement = compile(reference)
      if (compatible(replacement)) {
        const next = probe(replacement, reference)
        tests.push(next)
        if (next.ok)
          return { path: 'corrected', specs: replacement, tests, prediction, plan, reference }
      }
    }
    return fallback()
  }
  const planner = (text, base) => inspect(text, base).specs
  planner.inspect = inspect
  planner.guard = prev.guard
  return planner
}
