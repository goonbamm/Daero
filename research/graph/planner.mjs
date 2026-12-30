import { createContrast } from '../contrast/planner.mjs'
import { accepted } from '../parallel/planner.mjs'
import { anchors } from '../probe/ground.mjs'
import { compile } from './dag.mjs'

// Intern equivalent expressions across independent requested results.
function builder(title) {
  const graph = { title, nodes: [], outputs: [] },
    cache = new Map()
  function node(op, args = [], props = {}) {
    const key = JSON.stringify([op, args, props])
    if (!cache.has(key)) {
      const id = 'n' + graph.nodes.length
      graph.nodes.push({ id, op, args, ...props })
      cache.set(key, id)
    }
    return cache.get(key)
  }
  const field = (name, type = 'num', live = false) => node('input', [], { name, type, live })
  const k = (value) => node('const', [], { value })
  const calc = (op, ...args) => node(op, args)
  const show = (label, ref) => {
    if (!graph.outputs.some((x) => x.kind === 'show' && x.refs[0] === ref))
      graph.outputs.push({ kind: 'show', label, refs: [ref] })
  }
  return { graph, field, k, node, calc, show }
}
const words = {
  mean: /평균|건당얼마|한번에보통/g,
  min: /최소(?!한)|최솟값|최저|가장(?:낮|적|작|짧)|제일(?:작|적|낮)/g,
  max: /최대|최댓값|최고|가장(?:높|큰|많|긴)|제일(?:큰|많|높)/g,
  count: /건수|개수|횟수|편수|회수|몇(?:번|건|회|편)|기록수|가짓수/g,
  sum: /합계|합산|모두더|다더|누계|누적|총(?:액|합|량|시간|거리|수량|매출|비용|금액|지출|수입|무게|점수|수익)|전체(?:금액|매출|거리|비용|수익|지출)/g,
}
const labels = { min: '최솟값', max: '최댓값', sum: '합계', mean: '평균', count: '건수' }
const amount = (n, u) => Number(n) * ({ 만: 10000, 천: 1000, 백: 100 }[u] || 1)
const money = String.raw`(\d+(?:\.\d+)?)(만|천|백)?(?:원|점|분|km|시간|개|회)?`
function arithmetic(s, g) {
  const { field, k, calc, show, graph } = g
  const split = /인당|한사람|일인당|나눠내|각자얼마|한명당|1명당/.test(s)
  const percent = s.match(/(\d+(?:\.\d+)?)%/)
  const discount = /할인|깎|세일/.test(s)
  const tax = /부가세|세금|봉사료|수수료|팁/.test(s)
  const quantity = /수량|몇개|개수|갯수/.test(s) && /가격|단가|개당/.test(s)
  const area = /가로/.test(s) && /세로/.test(s)
  if (area && /둘레/.test(s) && /면적|넓이/.test(s)) {
    const x = field('가로'),
      y = field('세로')
    show('넓이', calc('mul', x, y))
    show('둘레', calc('mul', k(2), calc('add', x, y)))
    return graph
  }
  if (
    (discount && tax) ||
    !(discount || tax || split) ||
    (!percent && !split && !/율|률|퍼센트/.test(s))
  )
    return
  const base = quantity ? calc('mul', field('단가'), field('수량')) : field('금액')
  if (quantity || split) show('소계', base)
  let result = base
  if (discount || tax) {
    const rate = percent ? k(+percent[1]) : field(discount ? '할인율' : '비율')
    const delta = calc('div', calc('mul', base, rate), k(100))
    show(discount ? '할인액' : s.match(/부가세|세금|봉사료|수수료|팁/)?.[0], delta)
    result = calc(discount || /떼|빼|제외|공제/.test(s) ? 'sub' : 'add', base, delta)
  }
  show('최종 금액', result)
  if (split) {
    const people = s.match(/(\d+)명(?:이|으로|끼리|분|에)/)
    const each = calc('div', result, people ? k(+people[1]) : field('인원'))
    show(
      '한 명당',
      /올림|올려/.test(s) ? calc('ceil', each) : /버림|버려/.test(s) ? calc('floor', each) : each
    )
  }
  return graph.outputs.length >= 2 ? graph : null
}
export function design(text) {
  const a = anchors(text),
    s = a.plain
  if (a.old.scope === 'external' || /알림|자동으로보내|예약해|다음날|로그인/.test(s)) return
  const key =
    text.match(/(?:^|[\s,])([가-힣]{1,10})별(?:로|(?=\s|$|합|평균))/)?.[1] ||
    (/마다|끼리/.test(s) ? a.labels.key : null)
  const save =
    key ||
    /기록|적을|쓸때|쌓|누적|때마다|건수|몇건|매일|추가|이름|적고|내역|장부|한줄|하나씩/.test(s)
  if (!save) {
    const direct = arithmetic(s, builder('바로 계산'))
    if (direct) return direct
  }
  if (/차이|동점|평균적|그중|그값들|남아있는/.test(s)) return
  const goal = /예산|목표|한도/.exec(s)?.[0]
  const progress =
    goal &&
    /잔액|남은(?:돈|금액|예산|양|거리)|얼마남|나머지|초과|달성|비율|퍼센트|얼마나썼|부족|진척/.test(
      s
    )
  const terms = Object.entries(words)
    .flatMap(([op, re]) => [...s.matchAll(re)].map((m) => ({ op, i: m.index })))
    .sort((x, y) => x.i - y.i)
  const global = s.search(/전체|모든기록|다합쳐|통틀어|전부합/)
  if (
    !progress &&
    new Set(terms.map((t) => t.op)).size < 2 &&
    !(key && global >= 0 && terms.length >= 2)
  )
    return
  const { node, field, k, calc, show, graph } = builder(
    key ? key + '별 기록' : goal ? goal + ' 현황' : '기록 요약'
  )
  const rows = calc('rows')
  const id = key ? field(key, 'text') : null
  if (id && /덮어|갱신|교체|마지막것만|최신값|업데이트/.test(s)) graph.upsert = id
  const desc =
    text.match(/(?:^|\s)([가-힣]{1,8})\s*(?:이름|명과|명이랑|제목)/)?.[1] ||
    s.match(/영화|책제목|메뉴명|품목명|상품명|작품명/)?.[0]
  if (desc && desc !== key) field(desc, 'text')
  let value, unit, qty
  if (/단가|개당|한개가격/.test(s) && /수량|개수|몇개|갯수|판매량/.test(s)) {
    unit = '금액'
    const price = field('단가')
    qty = field('수량')
    value = calc('mul', price, qty)
  } else if (/시작/.test(s) && /끝|종료/.test(s)) {
    unit = '소요 시간(분)'
    value = calc('minutes', field('시작', 'time'), field('종료', 'time'))
  } else {
    const pair = [
      ['수입', '지출'],
      ['매출', '비용'],
      ['매출', '경비'],
      ['판매가', '원가'],
      ['입고', '출고'],
      ['받은돈', '쓴돈'],
    ].find((p) => p.every((x) => s.includes(x)))
    if (pair) {
      unit = '차액'
      const [x, y] = pair.map((n) => field(n))
      value = calc('sub', x, y)
      if (/각각|따로|총수입|총매출|총지출/.test(s)) {
        show(pair[0] + ' 합계', calc('sum', rows, x))
        show(pair[1] + ' 합계', calc('sum', rows, y))
      }
    } else {
      unit =
        s.match(
          /별점|평점|점수|소요시간|공부시간|운동시간|거리|금액|지출액|사용량|몸무게|기온|기록값/
        )?.[0] ||
        a.labels.nums.find((n) => n !== key && !/횟수|개수/.test(n)) ||
        '값'
      value = field(unit)
    }
  }
  let scope = rows
  const recent = () => {
    scope = node('recent', [scope], { size: a.n })
  }
  const recentFirst = a.n && s.search(/최근|마지막|최신/) < (a.thresholds[0]?.index ?? Infinity)
  if (recentFirst) recent()
  if (!progress && a.thresholds.length) {
    let cond
    for (const m of a.thresholds) {
      const op = /이상|부터/.test(m[3])
        ? 'ge'
        : /이하|이내|넘지않/.test(m[3])
          ? 'le'
          : /미만|안되|적|낮|작/.test(m[3])
            ? 'lt'
            : 'gt'
      const c = calc(op, value, k(amount(m[1], m[2])))
      cond = cond ? calc(/또는|거나/.test(s) ? 'or' : 'and', cond, c) : c
    }
    scope = calc('filter', scope, cond)
  }
  if (a.n && !recentFirst) recent()
  if (/여부|체크한|완료한|성공한/.test(s)) {
    let flag = field(a.labels.flag || '완료', 'check')
    if (/않은|안한|미완료/.test(s)) flag = calc('not', flag)
    scope = calc('filter', scope, flag)
  }
  const grouped = id ? calc('group', scope, id) : null
  const metrics = new Map()
  function add(op, by, measure = value, label = labels[op]) {
    const src = by ? grouped : scope
    const ref = op === 'count' ? calc(op, src) : calc(op, src, measure)
    if (by) metrics.set(ref, label)
    else show((id ? '전체 ' : '') + label, ref)
    return ref
  }
  for (const t of terms) {
    const by = id && (global < 0 || t.i < global)
    if (t.op === 'mean' && qty && /가중평균|평균단가/.test(s)) {
      const src = by ? grouped : scope
      const weighted = calc('div', calc('sum', src, value), calc('sum', src, qty))
      if (by) metrics.set(weighted, '평균 단가')
      else show('평균 단가', weighted)
    } else if (
      t.op === 'sum' &&
      qty &&
      /총수량|수량합/.test(s.slice(Math.max(0, t.i - 2), t.i + 4))
    )
      add('sum', by, qty, '총수량')
    else add(t.op, by)
  }
  if (grouped && !metrics.size) return
  if (progress) {
    const match =
      s.match(new RegExp(goal + '(?:을|를|은|는|이|가|금액)?' + money)) ||
      s.match(new RegExp(money + '(?:짜리)?' + goal))
    const limit = match ? k(amount(match[1], match[2])) : field(goal, 'num', true)
    const total = add('sum', false)
    const diff = calc('sub', limit, total)
    show('남은 양', /부족|초과/.test(s) ? calc('lower', diff, k(0)) : diff)
    if (/초과/.test(s)) show('초과분', calc('lower', calc('sub', total, limit), k(0)))
    if (/달성|비율|퍼센트|%|진척/.test(s))
      show('비율(%)', calc('mul', calc('div', total, limit), k(100)))
  }
  if (grouped) {
    const table = {
      kind: 'table',
      label: key + '별 요약',
      refs: [grouped, ...metrics.keys()],
      headers: [key, ...metrics.values()],
    }
    const top = s.match(/(?:상위|하위)(\d+)/)
    if (top || /높은순|많은순|큰순|낮은순|작은순|오름차순|내림차순/.test(s)) {
      table.sort = 0
      table.desc = !/낮은순|작은순|오름차순|하위/.test(s)
      if (top) table.top = +top[1]
    }
    graph.outputs.unshift(table)
  }
  if (/추이|그래프|차트/.test(s))
    graph.outputs.push({ kind: 'chart', label: unit + ' 변화', refs: [scope, value] })
  return graph.outputs.length + Math.max(0, metrics.size - 1) >= 2 ? graph : null
}
export function createGraph() {
  const old = createContrast()
  function inspect(text, base = []) {
    if (accepted(text) && text.length <= 256) {
      try {
        const graph = design(text)
        if (graph) return { path: 'graph', graph, specs: compile(graph) }
      } catch (error) {
        if (!(error instanceof TypeError || error instanceof RangeError)) throw error
        return { path: 'contrast', reason: error.message, specs: old(text, base) }
      }
    }
    return { path: 'contrast', specs: old(text, base) }
  }
  const planner = (text, base) => inspect(text, base).specs
  planner.inspect = inspect
  planner.guard = old.guard
  return planner
}
