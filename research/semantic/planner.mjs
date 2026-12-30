// Frozen encoder -> task scores. Concrete fields, limits, formula arguments and
// stored state are always bound from the request, never from a retrieved app.
import { classifier } from './intent.mjs'
import { action } from './actions.mjs'
import { createGuard, repair } from '../guard/planner.mjs'
import { inspectPacket } from '../guard/verify.mjs'
import { requirements } from '../guard/requirements.mjs'
import { accepted } from '../parallel/planner.mjs'
import { createMachine } from '../../public/program.js'
import { valid } from '../../public/schema.js'

const complex =
  /한도|상한|최소몇|까지들어|묶어서|최소한몇|(?:예상|예측).{0,19}(?:실제|걸린)|음수|0으로|0원으로|0분으로|모자라|한번만\d+|묶음|씩묶|절[대댓]|오차|참가자.*(?:수|인원).*비율|나머지|올림|반올림|합계[가이]|차이가|같은날|동[점률]|경과|자정|제조일|기간|마감일|무료|처음\d+|절반|하루당|순위|가장.{0,14}(?:누구|어디|어느)|정렬|우승|꼴찌|최근(?:\d|두|세|네|사흘)|선착순|연속|영업일|주말|공휴일|요일|초과분|한번도없|없으면0|없어도0|한명이라도|전액|[가-힣][률율](?!할인)|지난주|지금부터매|채운묶|시작시각|끝시각/
const external =
  /실시간|\.csv|첨부|추적|날씨|자동발송|자동입력|지도|길안내|오늘의뉴스|실제위치|화면인식|파일|이미지|소리내|읽어줘|영상|웹사이트|마이크|음성으로|음악|바코드|사진|카메라|로그인|비밀번호|클라우드|동기화|다른기기|공유|메시지|api연동|블루투스|개인정보/
const groupCue = /별(?:로|합|누|평|최|몇|금|총)|따로따로|끼리|각각|사람마다|각[가-힣]{1,6}의/
const metric = /평균|합계|합산|최[대소고저]|누적|총[량액합점]|집계|최신|[가-힣]별로|전체기록/
const recordCue =
  /입력|적[고으어을는]|기록|저장|매번|등록|관리|쌓|남겨|때마다|누적|수량|금액|수치|점수|건수|평균|최고|합계|횟수|모두몇|제일|개수|이상|이하|목록|비용|가격|장부|명단|개당|몇번|여부|출석|지금까지/
const boolCue = /여부|체크|않은|안한|유무|한것만|한건만|성공한|아직|미완료|완료된/
const role =
  /([가-힣]{1,7})\s*(?:이름|제목|명칭|번호)|(?:^|[\s,])([가-힣]{1,7}?)(?:별로|별\s|마다\s)/
const cues = {
  'act.split': /더치|엔빵|n빵|나눠내|나눠낼|나눠야|똑같이부담|한사람당얼마/,
  'act.budget': /예산|생활비|지출한도|용돈/,
  'act.tasks': /체크리스트|할일|할것|준비물|할꺼|장보기|챙겨야|챙길것/,
  'act.score': /점수판|스코어|득점버튼|점수올리/,
  'act.attendance': /출석|출결/,
  'act.queue': /대기열|대기명단|웨이팅|호출/,
  'act.votes': /투표|득표/,
  'act.roster': /참가자명단|참가신청|명부/,
  'act.draw': /랜덤|무작위|뽑|룰렛|제비|추첨|섞어|주사위|돌림판/,
  'act.teams': /팀편성|조편성|팀나누|팀으로|조로나|모둠|편으로/,
  'act.timer': /타이머|시간재|카운트다운|뽀모도로|분만재|초만재|집중.*휴식/,
  'act.dates': /디데이|d-day|날짜차이|며칠남/,
  'act.discount': /할인|세일/,
  'act.unitprice': /단가비교|가성비|어느쪽이더|어떤게더싸/,
  'act.words': /글자수|단어수|문자수|몇글자/,
  'act.progress': /카운터|목표진행|달성률|진척도/,
}
function ranked(pred, s) {
  // Linguistic evidence disambiguates two plausible actions. No cue can
  // introduce a label outside the learned top four.
  return pred.top
    .map(([label, score]) => ({ label, score, weight: score + (cues[label]?.test(s) ? 0.16 : 0) }))
    .sort((a, b) => b.weight - a.weight)
}
function fromIntent(label, text, s, base) {
  const kind = label.slice(4)
  const map = kind === 'mul' || kind === 'sub' ? kind : 'x'
  const named = /이름|명칭|제목|품목|코드|별명|누구|항목명|지점|참가자/.test(s)
  const latest = kind === 'latest'
  const flag = kind === 'check' || kind === 'todo'
  const list = kind === 'todo' || kind === 'distinct'
  const grouped = kind.startsWith('group') || latest
  const reduce =
    kind === 'todo'
      ? 'raw'
      : list
        ? 'distinct'
        : kind === 'threshold' || flag
          ? 'count'
          : grouped && !latest
            ? kind.slice(5).toLowerCase()
            : latest || map !== 'x'
              ? 'sum'
              : kind
  const m = text.match(role)
  const groupName = (text.match(/(?:^|\s)([가-힣]{1,9})\s*단위로/)?.[1] || m?.[1] || m?.[2] || '')
    .replace(/의$/, '')
    .replace(/^(?:때|입력|매번|기록|날|회|한번|번)$|^.*때$/, '')
  if (base.scope === 'record') {
    const c = { ...base }
    if (grouped && groupName && /단위로|나눠서|따로따로/.test(s) && !/전체|통틀|한꺼번에/.test(s))
      Object.assign(c, { group: true, key: true, groupName })
    if (c.flag && !boolCue.test(s) && /한사람|낸사람|몇.{0,9}했는지/.test(s) && !flag) {
      c.flag = null
      c.polarity = null
    }
    // A one-column summary may have dropped an implicit price × units.
    if (
      map !== 'x' &&
      c.map === 'x' &&
      !c.bound.length &&
      c.numbers === 1 &&
      (map === 'mul' ? /가격|단가|개당|수량|개수/.test(s) : /빼|남[은는]|차액|비용/.test(s))
    ) {
      c.numbers = 2
      c.map = map
    }
    if (latest && /마지막|최근|최신|최종/.test(s) && c.key && !list && !c.bound.length) {
      Object.assign(c, { write: 'upsert', numbers: 1, reduce: 'sum', group: true })
    }
    return c
  }
  if (
    kind === 'threshold' ||
    /이상|미만|초과|이하|제외|빼고|보다|\d.*(?:부터|까지|넘)|거나|둘다|또는|반대로/.test(s)
  )
    return null
  if (boolCue.test(s) && !flag) return null
  if (!grouped && !list && groupCue.test(s)) return null
  if (!['sum', 'mean', 'high', 'low', 'raw', 'distinct', 'count'].includes(reduce)) return null
  if (kind === 'count' && !named) return null
  const perName =
    groupName &&
    !/^(?:한번|한건|입력|기록|하루|매일|일|판|건|시간|주문|거래|그때|번|매번)$/.test(groupName) &&
    s.includes(groupName + '마다')
  const perGroup = grouped || !!(perName && !list && !flag && !/전체|전부|통틀|한꺼번에/.test(s))
  const key = perGroup || list || named
  return {
    scope: 'record',
    key,
    group: perGroup,
    groupName: key ? groupName : '',
    write: latest || kind === 'todo' ? 'upsert' : 'append',
    numbers: map !== 'x' ? 2 : list || reduce === 'count' ? 0 : 1,
    flag: flag
      ? /온사람|오지않|안온|참가한|왔는지/.test(s)
        ? '출석'
        : s.match(/참석|출석|제출|반납|입금|납부|성공|완료|수령/)?.[0] || '완료'
      : null,
    polarity: flag ? (kind === 'todo' ? 'no' : 'yes') : null,
    operands: [],
    map,
    reduce,
    bound: [],
    logic: 'and',
  }
}
function checked(specs) {
  if (!specs || !valid(specs)) return false
  for (const app of specs) if (app.type === 'program') createMachine(app.source)
  return true
}
export function createSemantic(kind = 'encoder', { overlap = false } = {}) {
  const guard = createGuard(),
    predict = classifier(kind)
  const inspect = (text, base = []) => {
    let prediction = null
    let speculative
    const answer = (path, specs, extra = {}) => ({ path, specs, prediction, ...extra })
    const fallback = () => {
      const old = speculative ?? guard.inspect(text, base)
      return { ...old, path: 'guard/' + old.path, prediction }
    }
    if (!accepted(text)) return answer('blocked', null)
    const s = text.toLowerCase().replace(/\s/g, '')
    const contract = requirements(text)
    if (contract.scope === 'external' || external.test(s)) return answer('external', null)
    // Avoid replacing a supported chain of calculations with a single
    // operation (e.g. an expense tracker losing the requested mean).
    if (
      (s.match(/여부|했는지|았는지/g) || []).length > 1 ||
      (contract.scope === 'record' &&
        (contract.group || contract.map !== 'x' || contract.bound.length) &&
        !/한사람|낸사람|최신|최근|마지막|개당|곱한|단가|가격.*개수/.test(s))
    )
      return fallback()
    if (complex.test(s) && !/(?:할인|세일|진행률|달성률|카운터|점수판|타이머)/.test(s))
      return fallback()
    // Optional scheduling experiment. The guard is pure. Its proposed specs
    // never enter session state unless the original routing calls fallback().
    prediction = predict(
      text,
      overlap
        ? () => {
            speculative = guard.inspect(text, base)
          }
        : undefined
    )
    if (prediction.truncated) return fallback()
    const [{ label, weight, score }] = ranked(prediction, s)
    if (label === 'other' && score > 0.18 && contract.scope !== 'record' && !recordCue.test(s))
      return answer('abstain', null)
    if (weight < 0.135) return fallback()
    if (
      label.startsWith('act.') &&
      (!metric.test(s) || cues[label]?.test(s)) &&
      (contract.scope !== 'record' ||
        (cues[label]?.test(s) &&
          !contract.group &&
          contract.map === 'x' &&
          !contract.bound.length &&
          !contract.flag &&
          !/이상|이하|평균|가장|최고|최저/.test(s)))
    ) {
      const specs = action(label, text)
      if (checked(specs)) return answer('action', specs, { label })
    }
    if (!label.startsWith('rec.') || score < 0.17) return fallback()
    if (label === 'rec.count' && /누르|누를|카운터|탭해서|하나씩|눌러|눌러서|버튼/.test(s)) {
      const specs = action('act.progress', text)
      if (checked(specs)) return answer('action', specs, { label })
    }
    if (
      contract.scope !== 'record' &&
      /\d+(?:원|시|분|초|개|명|회|번|장|주|년|월|일|kg|킬로)/.test(s)
    )
      return fallback()
    if (!recordCue.test(s) && score < 0.28) return fallback()
    const c = fromIntent(label, text, s, contract)
    // Preserve the existing model when the language model has no change.
    if (!c || JSON.stringify(c) === JSON.stringify(contract)) return fallback()
    try {
      const plan = repair(text, c)
      const issues = inspectPacket(plan.packet, c)
      const specs = [{ type: 'program', source: plan.source }]
      if (!issues.length && checked(specs))
        return answer('record', specs, { contract: c, label, checks: issues })
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof RangeError)) throw error
    }
    return fallback()
  }
  const planner = (text, base) => inspect(text, base).specs
  planner.inspect = inspect
  planner.guard = guard.guard
  planner.close = predict.close
  return planner
}
