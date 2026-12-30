import { createParallel, accepted } from '../parallel/planner.mjs'
import { interactive } from './interactive.mjs'
import { signals, names, cols } from './signals.mjs'
import { predict } from './predict.mjs'
import { read } from '../parallel/grammar/read.mjs'
import { axes, render } from './compile.mjs'
import { createMachine } from '../../public/program.js'

// Leave temporal, cross-table and other unsupported operators with the
// existing grammar. This branch is identical for the learned systems.
const complex =
  /날짜|시각|몇시|자정|시작일|마감일|종료일|몇월|평일|주말만|달력|요일|경과|점유율|퍼센트|%|백분율|정답률|정확도|순위|상위|하위|등수|동점|동률|일등|꼴찌|순서대로정렬|큰순|높은순|작은순|최고인사람|가장(?!최근).{0,14}(?:사람|항목|이름|곳|누구|팀)(?:만|을|를|이야|인지)|합계가.*(?:이상|넘|초과|미만|이하)|(?:개|명|팀)씩나|나머지|선착순|사이에|중앙값|연속|일주일|마다초기화|지난\d|최근\d|차례|알람|제한시간/
const record =
  /등록|적[어을고는으]|기입|쓸때|마다|최장|총몇|건만|기록|입력|수집|쌓|남[길기겨긴]|올때마다|매번|누적|계속|더해서|합계|총액|집계|통계|평균|횟수|건수|마다|별로|수량|내역|체크|여부|명단|장부|일지|관리|정리|몇건|몇명|몇개|저장/
const physical =
  /알림|문자로|푸시|시세|카메라|사진|이미지|동영상|텍스트인식|녹음|음성으로|메시지전송|메일로|공유링크|실시간으로연동|마이크|위치추적|동기화|gps|자동으로불러/
const valueCue =
  /합계|총[액량합점]|최[고저장단대소]|제일|가장|평균|합산|전부더|모두더|금액|가격|비용|돈|몇분|시간|무게|수량|온도|인원|점수|걸린|수치|최[댓솟]값/
const countCue = /건수|횟수|몇[건명번회곳]|세어|세고|세줘|카운트|인원수|몇개/
const repeat = /여러번|기록할때마다|때마다|중복도|매번|계속추가|올때마다|매일|일자별/
const replace = /최근|마지막|새로입력|최종|바꿔|수정|고쳐|업데이트|하나씩만|최신|갱신|교체|덮어/
const measured =
  /숫자|[가-힣]수치|가격|요금|비용|값을|금액|기록값|온도|습도|[가-힣]량|무게|시간|길이|거리|인원|나이|점수|성적|총점|개수|액수|키를|크기|몇분|분단위|초단위|원씩|[0-9]+원|얼마|[가-힣]액/
const textField =
  /명과|이름|제목|닉네임|명칭|이름표|지점|장소|품목|[가-힣]명(?:이랑|과|을|도)|사람|분류|카테고리|번호|거래처|업체|브랜드|날짜|항목|종류|코드/
const isBoolean =
  /여부|체크|유무|했는지|았는지|었는지|했나|됐는지|(?<!박|명|개|분|몇|액|수|금|도|간)인지(?:적|쓰|남|표|기록)|(?:완료|발송|반납|결제|성공|실패|참석|취소|입금|납부|제출|승인|확인|지급|수령|달성|참여|수강|처리)(?:한(?:건|것|날|경우|사람|항목|기록)|된|했|여부|하지|안|못|이끝|만|표시)/
const compare =
  /\d+(?:\.\d+)?[가-힣a-z]{0,6}(?:이상|이하|초과|미만|보다|넘|부터|같거나|못미|이내|밑|안되|까지만)|(?:최대|최소|적어도|넘는|넘지않는)\d/
const binary =
  /[을를](?:뺀|빼|곱|나눈|나눠|차감|제하)|차액|순이익|순수익|수익금|손익|이익|마진|잔액|재고|적자|모자라|부족|초과분|0으로|곱해서|단가|개당|1인당|인당|한명당|(?:키로|그램|리터|미터|시간|일|박|회|단위)당|나눠|평당|연비|비율|합한값|[가-힣]와[가-힣]{1,5}를더|[가-힣]에[가-힣]{1,5}을더/
const per =
  /별(?:로|합|누적|총|평균|최|건|횟|수|기록|로는|결과|집계|판매|로도)|끼리|각각|각자|마다따로|마다얼마|각[가-힣]{1,8}(?:에대해|마다|의|가)/
function allowed(scores, choices) {
  return choices.toSorted((a, b) => scores[b] - scores[a])[0]
}
function project(features, prediction) {
  const { s, q } = features,
    { scores, best } = prediction
  const isCmp = compare.test(s)
  const bool = isBoolean.test(s)
  const byKey = per.test(s) || features.cues.includes(cols - 1)
  const onlyNames =
    /이름만|제목만|명단|목록|누구|무엇|종류만|이름을|이름들이|항목만보|이름이궁금/.test(s)
  const aggregate = valueCue.test(s) || countCue.test(s)
  // Choose only type-compatible heads. e.g. a decimal query cannot be
  // answered by a string list or a checkbox alone.
  const showNumeric = !onlyNames && aggregate
  const reducers = showNumeric
    ? ['sum', 'mean', 'count', 'high', 'low']
    : ['sum', 'mean', 'count', 'high', 'low', 'raw', 'distinct']
  if (!countCue.test(s) && valueCue.test(s)) reducers.splice(reducers.indexOf('count'), 1)
  if (onlyNames && !/합계|평균|총액|몇|건수/.test(s))
    reducers.splice(0, reducers.length, 'raw', 'distinct')
  if (
    reducers.includes('distinct') &&
    (bool || isCmp) &&
    !/중복없이|한번만|겹치지|한번씩만/.test(s)
  )
    reducers.splice(reducers.indexOf('distinct'), 1)
  const reduce = allowed(scores.reduce, reducers)
  const list = reduce === 'raw' || reduce === 'distinct'
  const filter = isCmp
    ? allowed(scores.filter, ['gt', 'ge', 'lt', 'le'])
    : bool
      ? allowed(scores.filter, ['yes', 'no'])
      : 'none'
  const needsMap =
    (binary.test(s.replace(/\d+(?:\.\d+)?(?:이상|이하|미만|초과)분/g, '')) ||
      /두[가-힣]{0,5}(?:을|를|의)?합|[가-힣]와[가-힣]{1,5}(?:을|를)?합|[가-힣]에서[가-힣]{1,6}(?:을|를)?빼|더한값|와[가-힣]{1,5}(?:을|를)합[한쳐]|남는금액|[가-힣]량과[가-힣]량/.test(
        s
      )) &&
    !/중복|평균을내기|하나씩만/.test(s)
  const mapChoices = ['add', 'sub', 'mul', 'div']
  if (/(?<!\d)0(?:으로|원|개|분)|음수|부족한|초과분|넘은만큼|모자라/.test(s))
    mapChoices.push('positiveDiff')
  const map = needsMap ? allowed(scores.map, mapChoices) : best.map
  const mapped =
    needsMap ||
    (/(?:입고|매출|수입|들어온).*(?:출고|지출|비용|나간|원가|경비)|(?:가로|단가|가격).*(?:세로|수량|개수)|두[가-힣]{1,4}(?:을|를)?(?:합|더)|수치두개|시간당|총가격.*무게|(?:목표|계획).*실제/.test(
      s
    ) &&
      map !== 'x')
  const y = { ...best, filter, reduce, map: mapped ? map : 'x' }
  y.flag = bool && !isCmp ? '1' : '0'
  const keyMention = textField.test(s) || /(?:^|\s)[가-힣]{2,8}(?:랑|과|와|명)\s+[^ ]{1,8}/.test(q)
  const global =
    /통틀|전체|한데모|합쳐서하나|구분없이|상관없이|그중|몇곳|몇명인지|모든|(?:한|한번|한건)에가장/.test(
      s
    ) && !/[가-힣]별/.test(s)
  y.group = !list && !global && byKey ? best.group : '0'
  y.key = list || y.group === '1' || keyMention || replace.test(s) ? '1' : '0'

  y.write = y.key === '0' ? 'append' : !replace.test(s) && repeat.test(s) ? 'append' : best.write
  if (y.map !== 'x') y.numbers = '2'
  else if (isCmp || (!list && reduce !== 'count')) y.numbers = '1'
  else if (!list && measured.test(s) && best.numbers !== '0') y.numbers = '1'
  else y.numbers = '0'
  if (y.key === '0' && y.numbers === '0' && y.flag === '0') y.key = '1'
  return y
}
// Matched control. Keep exactly the same feature extraction, eligibility,
// type constraints, renderer and fallback. Replace learned scores with
// readings from the preceding Korean grammar.
function ruleScores(text, s) {
  const r = read(text, {})
  const bool = r.invert === 'none' ? 'yes' : 'no'
  const reduce =
    r.output === 'list' ? (/한번씩만|중복없이|한번만/.test(s) ? 'distinct' : 'raw') : r.reduction
  const arithmetic =
    r.ratio || r.arithmetic === 'div'
      ? 'div'
      : r.clamp
        ? 'positiveDiff'
        : r.arithmetic === 'reverse'
          ? 'sub'
          : r.arithmetic
  const best = {
    key: r.key ? '1' : '0',
    flag: r.flags ? '1' : '0',
    numbers: String(Math.min(2, r.n)),
    group: r.grouped ? '1' : '0',
    map: r.n >= 2 ? arithmetic : 'x',
    filter: r.threshold ? r.cmp : r.flags ? bool : 'none',
    reduce,
    write: r.write,
  }
  const scores = {}
  for (const [k, vs] of Object.entries(axes)) {
    const preference = [
      best[k],
      ...(k === 'reduce'
        ? [r.reduction, 'sum', 'count', 'raw']
        : k === 'map'
          ? [arithmetic, 'sub']
          : k === 'filter'
            ? [r.cmp, bool]
            : []),
    ]
    scores[k] = Object.fromEntries(
      vs.map((v) => [v, preference.includes(v) ? 10 - preference.indexOf(v) : 0])
    )
  }
  return { scores, best }
}
export function decide(text, model) {
  const normalized = text
    .replace(/(\d+)\s*(만|천|백)\s*원/g, (full, n, unit) =>
      text.includes(unit + ' 원 단위') ? n + '원' : full
    )
    .replace(
      /(^|\s)(만|천|백)\s*원(?=\s*(?:을|이|인|미|초|넘|보다|부터))/g,
      (_, space, unit) => space + { 만: 10000, 천: 1000, 백: 100 }[unit] + '원'
    )
  const f = signals(normalized)
  if (!record.test(f.s) || complex.test(f.s)) return null
  const prediction = model ? predict(model, f) : ruleScores(text, f.s)
  const y = project(f, prediction)
  const plan = render(y, f.limit, names(f, y))
  return { ...plan, y }
}
export function createDesign(model = null) {
  const fallback = createParallel('grammar')
  const run = (text, base = []) => {
    if (!accepted(text)) return { path: 'blocked', specs: null }
    const s = text.toLowerCase().replace(/\s/g, '')
    if (physical.test(s)) return { path: 'external', specs: null }
    const aggregate =
      /(?:기록|적[으어고을]|집계|합산|횟수|평균|합계)/.test(s) &&
      !/(?:버튼|클릭|눌러|누를|타이머|스톱워치|무작위|랜덤|투표|점수판|카운터|체크리스트)/.test(s)
    const direct = aggregate ? null : interactive(text)
    if (direct) return { path: 'interactive', specs: direct }
    if (model !== 'legacy') {
      try {
        const result = decide(text, model)
        if (result) {
          createMachine(result.source)
          return {
            path: model ? 'model' : 'rules',
            specs: [{ type: 'program', source: result.source }],
            packet: result.packet,
            y: result.y,
          }
        }
      } catch (e) {
        if (!(e instanceof SyntaxError || e instanceof RangeError)) throw e
      }
    }
    return { path: 'grammar', specs: fallback(text, base) }
  }
  const plan = (text, base) => run(text, base).specs
  plan.guard = fallback.guard
  plan.inspect = run
  return plan
}
