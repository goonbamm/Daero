import { createGraph } from '../graph/planner.mjs'
import { compile } from '../graph/dag.mjs'
import { accepted } from '../parallel/planner.mjs'
import { predict } from './network.mjs'

// Capture mentions, not their attachment. A scope or field can occur before
// or after the reduction and can serve more than one result.
const phrases = [
  ['평균치', /평균치|평균값|평균가/],
  ['평균', /평균/],
  ['보통', /한번에보통|한건당얼마/],
  ['최저', /최저(?:점|치)?|가장낮|제일낮/],
  ['짧은', /(?:가장|제일)(?:짧|빠르|빨|적|작|빠른)/],
  ['최소', /최솟값|최소(?:치|값)?(?!한|몇)/],
  ['최고', /최고(?:점|치)?|가장높|제일높/],
  ['긴', /최장|(?:가장|제일)(?:긴|길|오래|많|큰|느린)/],
  ['최대', /최댓값|최대(?:치|값)?(?!몇)/],
  ['합계', /합계|합산|합한값|합친값|합을|합과|합이랑|합도|합은/],
  ['누계', /누계|누적(?:액|치)?(?!합|해|한|하|시)/],
  ['총', /총(?:합|액|량|점|수익|합계)?(?!몇|건수)/],
  ['더한값', /모두더|다더|더한값|합쳤을때|얼마나썼/],
  ['건수', /건수|개수|기록수|편수|일수/],
  ['몇번', /몇(?:건|회|번|개|일|차례|장|편)/],
  ['횟수', /횟수/],
]
const fields =
  /판매금액|매출액|매출|매입액|입금액|출금액|지출액|지출|수입|비용|경비|원가|단가|수량|가격|요금|금액|점수|평점|별점|성적|속도|시속|온도|기온|수온|습도|몸무게|무게|중량|강수량|풍속|거리|시간|심박수|걸음수|칼로리|열량|고도|높이|길이|수심|두께|사용량|소비량|방문자수|인원|인원수|조회수|좋아요|댓글수|생산량|불량수|판매량|재고|입고량|출고량|수치|혈압|맥박|농도|당도|염도|조도|용량|전력|전압|전류|쪽수|페이지수|문제수|개수/
const scope =
  /전체|전부|전기간|모든(?:날|기록|값|건|회차|데이터)|지금까지|그동안|처음부터|통틀어|누적기록|역대|여태|지금껏|모두포함|조건없이|상관없이|제한없이/
const win =
  /(?:최근|마지막|최신|끝에서|직전|맨끝)(\d+|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)(?:번째|번|개|건|회|일|발|판|줄|회분|차례|점|샷|주|개월|경기|차|구간|장|곡|값|일치|세트)?/
const threshold =
  /(-?\d+(?:\.\d+)?)(만|천|백)?(?:원|점|분|시간|회|도|개|일|초|명|장|대|미터|센티|리터|쪽|권|잔|kg|km|cm|ml|mm|g|m|°c|℃|회분)?(?:을|를|은|는|이|가)?(이상|이하|초과|미만|넘지않|넘[어는으면긴게]|보다(?:더)?(?:적|많|낮|높|작|크)|안되|부터)/
const patterns = [win, threshold, scope, ...phrases.map((p) => p[1]), fields]
const scan = new RegExp(patterns.map((p, i) => '(?<p' + i + '>' + p.source + ')').join('|'), 'g')
const noun = (n) =>
  ({
    매출액: '매출',
    지출액: '지출',
    판매금액: '매출',
    성적: '점수',
    페이지수: '쪽수',
    열량: '칼로리',
  })[n] || n
function tokenize(s) {
  const stream = (token, props = {}) => ({ token, kind: 'scope', ...props })
  const tokens = [stream('all'), { token: 'x', kind: 'field' }],
    names = []
  let last = 0,
    post = false
  for (const match of s.matchAll(scan)) {
    const raw = match[0],
      i = Number(
        Object.keys(match.groups)
          .find((k) => match.groups[k] !== undefined)
          .slice(1)
      )
    const gap = s.slice(last, match.index)
    if (/[,.;!?]|그리고|반면|따로|보여|알려|구해|계산해/.test(gap)) {
      tokens.push({ token: 'sep' })
      post = false
    } else if (/(?:이랑|와|과|하고|랑|이지만|이고|고)$/.test(gap)) tokens.push({ token: 'and' })
    let item
    if (i === 0) {
      const n = raw.match(win)[1]
      const size =
        Number(n) ||
        ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'].indexOf(n)
      item = stream('recent', { size })
    } else if (i === 1) {
      const [, v, unit, c] = raw.match(threshold)
      const op = /이상|부터/.test(c)
        ? 'ge'
        : /이하|넘지않/.test(c)
          ? 'le'
          : /미만|안되|적|낮|작/.test(c)
            ? 'lt'
            : 'gt'
      item = stream(op, { value: Number(v) * ({ 만: 10000, 천: 1000, 백: 100 }[unit] || 1) })
    } else if (i === 2) item = stream('all')
    else if (i === patterns.length - 1) {
      const name = noun(raw)
      if (!names.includes(name)) names.push(name)
      item = { token: 'xyz'[names.indexOf(name)], kind: 'field' }
    } else item = { token: phrases[i - 3][0], query: true }
    if (tokens.at(-1).query && /^(?:은|는|만큼은|만|의경우|을|를)/.test(gap) && !item.query) {
      tokens.push({ token: 'topic' })
      post = true
    } else if (post && item.query) {
      tokens.push({ token: 'sep' })
      post = false
    }
    if (!(item.token === 'all' && tokens.at(-1).token === 'all')) tokens.push(item)
    last = match.index + raw.length
  }
  if (post) tokens.push({ token: 'sep' })
  if (!names.length) names.push('값')
  return { tokens, names }
}
const titles = { sum: '합계', mean: '평균', min: '최솟값', max: '최댓값', count: '건수' }
const bounds = { ge: '이상', gt: '초과', le: '이하', lt: '미만' }
export function propose(text, near = false) {
  const s = text
    .toLowerCase()
    .replace(/\s/g, '')
    .replace(/(\d),(?=\d{3})/g, '$1')
  if (
    /별로|별합|별평균|마다따로|체크|목표|예산|달성|차이|가중|고정|순위|정렬|나눠|세금|할인|%|그래프|차트|알림|대기열|덮어|이름|표로|합친뒤|곱하|빼고|빼서|남은|부족|누구|각각의|(?:단가|가격).*수량|수량.*단가/.test(
      s
    ) ||
    /[가-힣]별(?:\s|$)/.test(text)
  )
    return
  const time = /시작/.test(s) && /끝|종료|마친/.test(s)
  const { tokens, names } = tokenize(s)
  const qs = tokens.filter((t) => t.query)
  if (qs.length < 2 || qs.length > 5 || tokens.length > 24 || names.length > 3) return
  const special = tokens.filter((t) => t.kind === 'scope' && t.token !== 'all')
  if (
    !special.length &&
    names.length < 2 &&
    !time &&
    !/기록|적어|적을|쌓|모아|재고|매일|입력|마다|한번씩/.test(s)
  )
    return
  if ((special.length && names.length > 1) || (time && names.length > 1)) return
  if (
    !special.length &&
    !time &&
    names.length === 1 &&
    !qs.some((q) =>
      ['합계', '평균', '최고', '최저', '최대', '최소', '건수', '총'].includes(q.token)
    )
  )
    return
  const links = predict(tokens, near)
  const nodes = [],
    outputs = [],
    cache = new Map()
  const node = (op, args = [], opts = {}) => {
    const key = JSON.stringify([op, args, opts])
    if (!cache.has(key)) {
      const id = 'n' + nodes.length
      nodes.push({ id, op, args, ...opts })
      cache.set(key, id)
    }
    return cache.get(key)
  }
  const field = (name, type = 'num') => node('input', [], { type, name })
  const rows = node('rows')
  const measures = time
    ? [node('minutes', [field('시작', 'time'), field('종료', 'time')])]
    : names.map((x) => field(x))
  const distinct = new Set()
  for (const link of links) {
    const { op } = link,
      source = tokens[link.scope],
      i = 'xyz'.indexOf(tokens[link.field].token)
    const value = measures[i],
      name = time ? '경과 분' : names[i]
    let scope = rows,
      desc = '전체'
    if (source.token === 'recent') {
      scope = node('recent', [rows], { size: source.size })
      desc = '최근 ' + source.size + '건'
    } else if (source.token !== 'all') {
      const limit = node('const', [], { value: source.value })
      scope = node('filter', [rows, node(source.token, [value, limit])])
      desc = source.value + ' ' + bounds[source.token]
    }
    const ref = node(op, op === 'count' ? [scope] : [scope, value])
    if (distinct.has(ref)) continue
    distinct.add(ref)
    outputs.push({
      kind: 'show',
      refs: [ref],
      label: [desc, op === 'count' ? '' : name, titles[op]].filter(Boolean).join(' '),
    })
  }
  if (outputs.length < 2) return
  const used = new Set(links.map((l) => tokens[l.field].token))
  if (used.size < names.length) return
  return { graph: { title: '기록 비교', nodes, outputs }, tokens, names, links }
}
export function createEdges({ near = false } = {}) {
  const old = createGraph()
  function inspect(text, base = []) {
    if (accepted(text) && text.length <= 256) {
      try {
        const result = propose(text, near)
        if (result)
          return { ...result, path: near ? 'near' : 'edges', specs: compile(result.graph) }
      } catch (error) {
        if (!(error instanceof TypeError || error instanceof RangeError)) throw error
        return { path: 'fallback', reason: error.message, specs: old(text, base) }
      }
    }
    return { path: 'fallback', specs: old(text, base) }
  }
  const p = (text, base) => inspect(text, base).specs
  p.guard = old.guard
  p.inspect = inspect
  return p
}
