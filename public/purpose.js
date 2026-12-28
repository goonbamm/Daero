import { mentionsMedication } from './capabilities.js'
import model from './signal-weights.js'
import { spans, compact } from './spans.js'
import { compileOutline } from './outline.js'
import { collection } from './records.js'
import { quantities } from './ground.js'
import { isName } from './expr.js'
import { pooled, projection } from './columns.js'
import { readObjectives, objectiveProgram } from './objectives.js'
import { attributes, summaries } from './attributes.js'
import { bindAmounts } from './amounts.js'
import { observedRate } from './observed-rates.js'
import { activity, calendarWindow, ungroundedTarget } from './activities.js'

// A relation is a proposed data model, not a chosen application. Every axis
// can supply a column, a constraint, a projection, or a reduction. Lowering,
// including all handlers, is left to the same compiler that a host can use.
class Relation {
  fields = new Map()
  steps = []
  given = new Set()
  constructor(title) {
    this.title = title
  }
  field(name, type = '') {
    if (!this.fields.has(name)) this.fields.set(name, type)
    else if (this.fields.get(name) !== type) throw new Error('Incompatible roles')
    return name
  }
  step(...args) {
    this.steps.push(args.join(' '))
    return this
  }
  source() {
    const fields = [...this.fields].map(([name, type]) => name + type)
    return [fields.join(' '), ...this.steps].join(' | ')
  }
}

// A complaint can identify the unwanted outcome without naming an
// operation. Require evidence for both its subject and its consequence.
// A shared bill needs a split or an imbalance. A waste report that asks
// for quantities or frequency is a journal, not a request for deadlines.
function consequences(raw, tags) {
  const group =
    tags.has('peer') ||
    /각자|각각|서로|우리가|우리끼리|다같이|함께|여럿이|친구|동료|사람끼리/.test(raw)
  if (
    group &&
    /지출|결제|경비|비용|회식비|식비|돈(?:을|이|계산|분|정산)|쓴돈|낸돈|낸금액|계산한값/.test(
      raw
    ) &&
    (/정산|[더덜](?:많이)?(?:냈|낸|부담)|끼리돈계산/.test(raw) ||
      (/쓴돈|지출한|낸돈|낸금액|결제한|대신낸|각자낸|각자쓴/.test(raw) &&
        /분담|나누|나눠|나눌|나뉘|공평|균등|똑같이|[더덜]내야/.test(raw))) &&
    !/수익|수입|번돈|모은돈|모아야|월급|저축|적금|용돈|비중|비율|차등|회비|개인별로따로|따로결제|송금|매출|세금|며칠|박수|참여일/.test(
      raw
    )
  ) {
    tags.add('cost')
    tags.add('shared')
    tags.add('peer')
  }
  if (
    tags.has('food') &&
    /상해|상하|상할|상한|썩|시들|못먹|버리|버릴|버렸|버려|폐기/.test(raw) &&
    /제때|미리|아깝|아까|낭비|없[도록었]|자꾸|그만|방지|막고|줄이|않으|안생기|피하고/.test(raw) &&
    !/먹어도|안전|왜|이유|원인|얼마|몇번|횟수|가장|통계|기록|비용|무게|쓰레기|분리수거|버리는법|방법/.test(
      raw
    )
  )
    tags.add('expiry')

  const medicine = mentionsMedication(raw)
  const care = /먹[이였일여었은나]|드[시셨신]|줬|줄까|준건|주었|복용|복약|투약/.test(raw)
  const risk =
    /중복|두번|2번|이중|실수|깜빡|거르|빠뜨|빼먹|또줄|또먹|또드|잊[어지]|헷갈|기억이안|기억나지/.test(
      raw
    )
  if (
    medicine &&
    care &&
    (risk || tags.has('memory') || tags.has('log')) &&
    !/처방해|진단|치료|부작용|위험|용량|안전|괜찮/.test(raw)
  ) {
    tags.add('medicine')
    tags.add('care')
    tags.add('once')
  }
}

function analyze(text, interim, prior) {
  const values = spans(model, text)
  const signal = (key) => values.get(key)?.value ?? 0
  const keys = [...values.keys()].filter((k) => signal(k) >= 0.675)
  const tags = new Set(keys)
  const confidence = keys.length ? keys.reduce((sum, k) => sum + signal(k), 0) / keys.length : 0
  // Korean compounds may have the same syllable sequence across a word boundary.
  // Discount stems with a more specific reading in the same span.
  const uninterrupted = compact(text)
  // A time that has become shorter needs a baseline even if a recognizer
  // drops the word for "previous". Avoid inferring change from a ranking.
  if (
    tags.has('duration') &&
    /얼마(?:나|만큼)(?:더)?(?:빨라|느려|짧아|길어|줄어|늘어)(?:졌|든|났)/.test(uninterrupted) &&
    !/평균|가장|제일|총합|합계|첫기록|시작했을때|최초|백분율|퍼센트|대비|예상|비교대상/.test(
      uninterrupted
    ) &&
    /기록|남[겨긴기]|적어|직전|지난번/.test(uninterrupted)
  )
    tags.add('delta')
  // In a "which one is fastest?" question the interrogative can sound
  // like a word for distance. A real distance or speed remains explicit.
  if (
    tags.has('low') &&
    tags.has('length') &&
    /빠른|빨리|빠르|짧게/.test(uninterrupted) &&
    /(?:거|것|게)(?:는|가|이|은)?먼지/.test(uninterrupted) &&
    !/거리|멀리|더멀|제일먼|가장먼|킬로|키로|미터|시속|속도|먼지량|미세먼지/.test(uninterrupted)
  ) {
    tags.delete('length')
    tags.delete('high')
    tags.add('duration')
  }
  // Pooled substrings lose word boundaries. Disambiguate common collisions
  // with the surrounding words before selecting data roles. A participant,
  // an assignee and someone who paid are independent relations.
  if (
    /(?:얼마나|얼만큼)/.test(uninterrupted) &&
    !/원씩|원에|원짜리|가격|비용|금액|금전|돈|단가|매출|수익|지출|소득|결제|얼마[를가]|얼마쯤/.test(
      uninterrupted
    )
  )
    tags.delete('cost')
  if (/예약/.test(uninterrupted) && !/약품|투약|복약|복용|돌보|먹[여었이]/.test(uninterrupted)) {
    tags.delete('care')
    tags.delete('medicine')
  }
  if (
    /회비|납부여부|미납|안낸사람|낸회원/.test(uninterrupted) &&
    !/분담|나누|나눠|나눌|몫|정산|각자얼마/.test(uninterrupted)
  )
    tags.delete('shared')
  if (
    /각사람|사람들|한명씩|개개인|사람(?:이|을|마다|의)?(?:제일|누|궁금|어|알고|찾|보여)/.test(
      uninterrupted
    )
  )
    tags.add('person')
  const assigned = /담당|주최|진행자|인솔|주관|맡[아을기았]|배정/.test(uninterrupted)
  if (
    (tags.has('person') || tags.has('owner') || /누구|누가/.test(uninterrupted)) &&
    (tags.has('event') || tags.has('date')) &&
    /올지|올건|올까|참가|참석|오는지|오는사람|올사람|오기로|함께할|에(?:가[는나]|갈[지까사]|갔[는나])|다녀왔/.test(
      uninterrupted
    ) &&
    !assigned
  ) {
    tags.add('guest')
    tags.add('event')
  }
  if (assigned && tags.has('date') && /누가|누구|담당자|맡은사람/.test(uninterrupted)) {
    tags.add('owner')
    tags.add('work')
    tags.delete('guest')
  }
  // Words in the object can suggest a different operation. Buying a book
  // does not imply a reading plan, and stocking items is not assigning work.
  if (
    tags.has('cost') &&
    tags.has('rank') &&
    /가격|값이|값을|가장싸|제일싸|최저가|비싼/.test(uninterrupted) &&
    !/쪽당|장당|페이지|읽|완독|한장에|몇장/.test(uninterrupted)
  )
    tags.delete('page')
  if (
    tags.has('stock') &&
    tags.has('gap') &&
    /각각|품목|종류|물품|별로|각자/.test(uninterrupted) &&
    /남은(?:양|수량|개수)|남았|잔량|재고/.test(uninterrupted) &&
    !/할일|업무|과제|작업|완료|끝[내낸]|시간|맡[기은아]/.test(uninterrupted)
  )
    tags.delete('work')
  if (
    tags.has('rotation') &&
    /당번|맡[아은기을는]|담당|교대|번갈/.test(uninterrupted) &&
    !/운행|왕복|자동차|주행|여행|도착|거리|타고|타는|탑승|몇분/.test(uninterrupted)
  )
    tags.delete('journey')
  if (
    tags.has('income') &&
    /(?:매|저|여러|한|두|[0-9])번돈|돈이나[가갔]|돈을쓰|돈을썼|얼마를썼/.test(uninterrupted) &&
    !/벌|소득|매출|수입|입금|받은돈|받는돈/.test(uninterrupted)
  ) {
    tags.delete('income')
    tags.add('cost')
  }
  // An extreme across named activities measures accumulated time, even
  // when one of the activities is itself an unrelated task like reading.
  if (
    tags.has('duration') &&
    (tags.has('rank') || /어떤활동|어느활동|무슨일|어느일/.test(uninterrupted)) &&
    /시간(?:을|이)?(?:가장|제일|총|많이|오래)|시간을.*(?:쓴|썼|투자|보낸|보냈|들인|쓰는)/.test(
      uninterrupted
    ) &&
    !tags.has('mean') &&
    !/한번에|개별|한번당/.test(uninterrupted)
  ) {
    tags.add('sum')
    tags.add('rank')
    tags.delete('page')
  }
  if (/인분/.test(uninterrupted) && !/시간|분당|소요/.test(uninterrupted)) tags.delete('duration')
  if (
    /끝냈|해냈|보냈|꺼냈|마쳤/.test(uninterrupted) &&
    !/비용|결제|돈|회비|금액/.test(uninterrupted)
  ) {
    tags.delete('shared')
    tags.delete('dues')
  }
  if (
    /하루에/.test(uninterrupted) &&
    !/일자|날짜|매일|매주|당일|같은날|하루에(?:한|1)번/.test(uninterrupted)
  )
    tags.delete('date')
  if (/얼마나(?:오래|걸|기다)|걸린분|몇분씩/.test(uninterrupted)) tags.add('duration')
  if (/총\s*(?!무|기|회|리|명|소리|합리|점검)(?=[가-힣])/.test(text)) tags.add('sum')
  if (/산책/.test(uninterrupted) && !/쪽|페이지|독서|읽/.test(uninterrupted)) tags.delete('page')
  if (
    /(?:후보|선택지|항목).*(?:많이|최다)(?:뽑힌|받|선택)/.test(uninterrupted) &&
    !tags.has('score')
  )
    tags.add('votes')
  // Distinguish a clock point from a duration. Also, 먼저 asks for
  // precedence and does not itself say which end of a scale to prefer.
  if (
    tags.has('clock') &&
    /몇시간/.test(uninterrupted) &&
    !/시각|시작|몇시(?!간)|몇분에|시간순|오전|오후/.test(uninterrupted)
  )
    tags.delete('clock')
  if (values.get('low')?.phrase === '먼저' && (tags.has('high') || tags.has('priority')))
    tags.delete('low')
  if (
    tags.has('cost') &&
    tags.has('rotation') &&
    (tags.has('equal') || tags.has('peer')) &&
    /돌아가|차례|교대|번갈|교대로/.test(uninterrupted)
  )
    tags.add('shared')
  if (
    tags.has('owner') &&
    tags.has('memory') &&
    (tags.has('person') || tags.has('peer') || tags.has('complete')) &&
    /맡|담당|분담|분배|할당/.test(uninterrupted)
  )
    tags.add('work')
  if (
    tags.has('event') &&
    tags.has('when') &&
    tags.has('date') &&
    !tags.has('order') &&
    !tags.has('book')
  )
    tags.add('memo')
  if (
    tags.has('item') &&
    tags.has('gap') &&
    (tags.has('site') || tags.has('group')) &&
    !/예산|기한|며칠|얼마동안/.test(uninterrupted)
  )
    tags.add('stock')
  if (tags.has('back') && (tags.has('date') || tags.has('order'))) tags.add('deadline')
  // An observed visit and a proposed meeting can mention the same people.
  // Enforce once per person and day only on explicit attendance evidence.
  if (
    tags.has('date') &&
    tags.has('once') &&
    /참석|참여|방문|출석|입실|입장/.test(uninterrupted) &&
    !/시간대|예약|인원수|횟수제한|몇명|장소별|공간별/.test(uninterrupted) &&
    /사람|누구|누가|개인|이름|본인|회원|한명|인당/.test(uninterrupted)
  )
    tags.add('attendance')
  if (
    (tags.has('deadline') || (tags.has('order') && tags.has('date'))) &&
    /납부|납입|지불|내야|내려고|내고싶|결제예정/.test(uninterrupted) &&
    /비[를와랑]|요금|월세|관리비|청구|대금|세금|이용료/.test(uninterrupted) &&
    !/영수증|돌려|분담|인상|할인|미납한사람|자동/.test(uninterrupted)
  ) {
    tags.add('due')
    tags.add('cost')
  }
  if (
    /식비|교통비|주유비|생활비|재료비|회식비|관리비|숙박비|의료비|고정비|여비|통신비|간식비|광고비|공과금/.test(
      uninterrupted
    ) &&
    /썼|쓴돈|쓰는|사용했|지출|지불|나간|결제/.test(uninterrupted)
  )
    tags.add('cost')
  // A question about past spending by category implies repeated entries.
  // A word like 생활비 can also denote a future budget.
  if (
    tags.has('cost') &&
    /(?:어느|어떤|무슨)(?:항목|종류|분류|부분|부문|카테고리)/.test(uninterrupted) &&
    /썼|쓴돈|나갔|지출했|사용했|결제했/.test(uninterrupted) &&
    !/예산|한도|이하|미만|가장비싼|한번에/.test(uninterrupted)
  ) {
    tags.add('group')
    if (!tags.has('mean')) tags.add('sum')
  }
  if (
    values.get('low')?.phrase === '적어' &&
    /적어(?:두|둘|놓|볼|봐|줘|야|왔|뒀)/.test(uninterrupted)
  )
    tags.delete('low')
  if (
    tags.has('date') &&
    /(?:어느|어떤)날(?:에|은|이|마다|부터|[가-힣]{1,8}를)/.test(uninterrupted)
  ) {
    for (const key of ['place', 'rank'])
      if (/^(어느|어떤)$/.test(values.get(key)?.phrase)) tags.delete(key)
  }
  // A stem inside a longer noun does not imply that action. Likewise a
  // question about a measurement need not introduce a grouping key.
  if (
    values.get('votes')?.phrase === '지지' &&
    !/(?:^|[^가-힣])지지|투표|지지자|지지율|후보|득표|개표/.test(text)
  )
    tags.delete('votes')
  if (
    tags.has('movement') &&
    /(?:채워두|채워놓|보충해두|쟁여두|쟁여놓)/.test(uninterrupted) &&
    /종류|여러|각각|하나씩|한개씩|다양한/.test(uninterrupted) &&
    !/저축|적립|목표|포인트|도장|점수|금액|일정|식단/.test(uninterrupted)
  )
    tags.add('stock')
  if (
    tags.has('date') &&
    tags.has('mean') &&
    tags.has('log') &&
    /어느(?:점수|금액|무게|수치|거리)(?:를|을)/.test(uninterrupted)
  ) {
    if (values.get('place')?.phrase === '어느') tags.delete('place')
    if (values.get('rank')?.phrase === '어느') tags.delete('rank')
  }
  // A habitual event can provide context for a retrospective date question.
  const past = uninterrupted.match(/언제[가-힣]{0,12}([가-힣])는지/)?.[1]
  if (
    tags.has('when') &&
    tags.has('freq') &&
    tags.has('repeat') &&
    past &&
    (past.charCodeAt(0) - 0xac00) % 28 === 20 && // past-tense ㅆ
    !/몇번|횟수|어디|제일|가장|순위|비율|걸리|얼마/.test(uninterrupted)
  )
    tags.add('memo')
  // Disambiguate an object's state from a request for its description.
  if (
    (tags.has('item') || /가방|준비물|용품|소지품|짐[이가을들]|짐싸/.test(uninterrupted)) &&
    !/약품|복용|투약|처방|먹을약|아침약|챙겨먹/.test(uninterrupted) &&
    (/안챙|못챙|챙기지|챙겼|챙긴|빠뜨|빠트|빼먹/.test(uninterrupted) ||
      (tags.has('pack') && /아직|빠진|빼놓/.test(uninterrupted)))
  ) {
    tags.add('pack')
    tags.add('item')
    tags.add('complete')
    tags.delete('distinguish')
  }
  if (
    /(?:에게|한테|담당|분담|사람|누구|누가)/.test(uninterrupted) &&
    /맡[긴겨겼기]|할당|배정|떠넘[긴겨겼기]|분담/.test(uninterrupted) &&
    /끝[난냈내]|마[쳤치친]|완료|처리|해냈|진행|할일/.test(uninterrupted) &&
    !/대출|반납|빌[린려]|돌려|물건|보관|금액|비용|돈/.test(uninterrupted)
  ) {
    tags.add('work')
    tags.add('owner')
    tags.add('complete')
    tags.delete('loan')
  }
  if (
    tags.has('date') &&
    tags.has('when') &&
    tags.has('memory') &&
    !/몇번|몇회|얼마나자주|제일|가장|횟수|순위/.test(uninterrupted)
  ) {
    tags.add('memo')
    tags.delete('freq')
  }
  if (tags.has('rotation') && tags.has('clock') && tags.has('order')) tags.delete('rotation')
  consequences(uninterrupted, tags)
  const has = (...labels) => labels.some((k) => tags.has(k))
  const raw = compact(text)
  const facts = quantities(text)
  const legacy = [...(prior?.options.flags ?? [])]
  function param(r, name, amount, kind = 'money') {
    const match = facts.filter((n) => n.kind === kind)
    if (match.length === 1 && match[0].value > 0) {
      if (kind === 'money' && /(?:^|\s)(?:한|약|대략)\s*$/.test(match[0].before)) {
        r.step('note', '대략적인 금액으로 이해했어요. 금액을 확인하고 조정해 주세요.')
      } else r.given.add(name)
      amount = match[0].value
    }
    return name + '=' + amount
  }
  const paired = has('person', 'peer', 'owner', 'guest')
  const ranked =
    has('rank', 'extreme', 'order') ||
    (has('high', 'low') && has('place', 'person', 'owner', 'label', 'group'))
  const unique = has('once') || (has('care') && has('memory', 'peer', 'dependent', 'owner'))
  const dated = has('date', 'deadline', 'expiry', 'due', 'when')
  const logged = has('log', 'repeat', 'memo')
  const lower = has('low') && (!has('high') || values.get('low').end > values.get('high').end)
  return {
    text,
    raw,
    interim,
    prior,
    values,
    has,
    confidence,
    keys: [...tags],
    facts,
    trip:
      has('duration') &&
      /에서.+까지/.test(raw) &&
      /가는데|오는데|이동|걸어가|달려|걸릴|도착/.test(raw) &&
      !has('date', 'clock', 'mean', 'sum', 'score', 'cost', 'order') &&
      !/근무|출근부터|영업|인원|마감일|기차표|실제/.test(raw),
    legacy,
    param,
    paired,
    ranked,
    unique,
    dated,
    logged,
    lower,
  }
}

function keyLabel(c) {
  // Ground an arbitrary category in the user's words. The suffix makes its
  // role clear even for an unknown noun or a recognition spelling variant.
  const matches = [
    ...c.text.matchAll(/([가-힣a-zA-Z]{2,14})\s*별(?:로|마다|은|을|의|[이가]|(?=\s|$))/g),
  ]
  for (const [, label] of matches.reverse()) {
    if (!/날짜|일자|시간|요일|기록|매일|분류/.test(label) && isName(label)) return label + '_이름'
  }
  if (/(?:어떤|어느|무슨)활동|활동(?:마다|중에)/.test(c.raw)) return '활동_항목'
  if (/(?:어떤|어느|무슨)(?:항목|종류|분류|부분|부문|카테고리)/.test(c.raw)) return '항목'
  if (c.has('person', 'owner')) return '사람'
  if (c.has('place')) return '장소'
  return '항목'
}

// Candidates in common are a division of one relation by its distinct
// participants. Dates and arbitrary categories use the same operation.
function intersection(c) {
  const { has, raw, text } = c
  if (
    !has('align') ||
    (has('days') && has('gap') && /까지|남[았은나]|며칠뒤/.test(raw)) ||
    has('speed', 'length', 'mean', 'cut', 'charge', 'score', 'expiry', 'back', 'due') ||
    /피하|없도록|빼고|제외|중복|충돌|서로다른|겹치지|미포함|없는항목/.test(raw)
  )
    return null
  const calendar =
    has('calendar', 'event', 'date', 'clock', 'book') || /일정|요일|가능한날|되는날|모임/.test(raw)
  const atTime = /시간대|시각|몇시|가능한시간/.test(raw)
  const dims = calendar
    ? null
    : text.match(
        /(?:모든|각|여러)\s+([가-힣a-zA-Z0-9]{1,14}?)(?:에서|에|마다|의|들에|들이|이|가)?\s+(?:모두\s+|전부\s+|공통(?:으로|인)?\s+|가지고\s+|있는\s+|하는\s+|담긴\s+|보유한\s+|갖춘\s+)*([가-힣a-zA-Z0-9]{2,14}?)(?:을|를|이|가|은|는|들)?(?:\s|[.?]|$)/
      )
  if (!calendar && (!dims || !/공통|교집합|모두|전부/.test(raw))) return null
  const r = new Relation(calendar ? '함께 가능한 일정' : '공통 항목')
  const who = r.field(calendar ? '참여자' : dims[1])
  const keys = calendar
    ? [r.field('가능한_날짜', '@'), ...(atTime ? [r.field('가능한_시각', '~')] : [])]
    : [r.field(dims[2])]
  r.step('unique', who, ...keys)
    .step('by', ...keys)
    .step('cover', who)
    .step('desc', who)
  return r.step(
    'note',
    calendar
      ? '가능한 일정을 하나씩 기록하세요. 기록이 없는 사람은 비교에 포함되지 않아요.'
      : '입력한 값만 비교해요. 적지 않은 대상은 결과에 포함되지 않아요.'
  )
}
function clockShift(c) {
  const { has, raw, facts } = c
  if (
    has('beginPoint') === has('endPoint') ||
    (has('priority', 'once', 'mean', 'rank', 'log', 'expiry', 'order') &&
      !/끝나|출발|도착/.test(raw))
  )
    return null
  if (
    has('deadline', 'moneyUnit', 'score', 'speed', 'length', 'days', 'date') ||
    /몇시간동안|지각|막차|교통상황|노선|운행정보|첫차|도착정보/.test(raw)
  )
    return null
  if (
    facts.length > 1 ||
    facts.some((n) => n.kind !== 'duration' || n.unit === '초') ||
    /[0-9한두세네다섯여섯일]{1,2}시(?!간)/.test(raw)
  )
    return null
  const backward = has('beginPoint')
  const r = new Relation(backward ? '시작 시각 계산' : '종료 시각 계산')
  const clock = r.field(backward ? '종료_시각' : '시작_시각', '~')
  const duration = facts[0]
  const mins = duration ? duration.value * (duration.unit === '시간' ? 60 : 1) : 45
  if (!Number.isInteger(mins) || mins <= 0) return null
  const value = r.field('소요_분', '#' + mins)
  if (duration) r.given.add(value)
  const result = 'minuteNumber(' + clock + ')' + (backward ? '-' : '+') + value
  return r
    .step('require', value + '>=0&&floor(' + value + ')==' + value)
    .step('show', (backward ? '시작_시각' : '종료_시각') + '=clockText(' + result + ')')
    .step('show', '날짜_차이_일=floor((' + result + ')/1440)')
    .step('note', '자정을 넘기면 날짜 차이가 바뀝니다. 입력한 시간만으로 계산합니다.')
}

// Asking how often something already happened is different from asking
// to prevent a second entry. Keep the evidence for a retrospective count.
function history(c) {
  const { raw, has } = c
  if (has('medicine', 'care', 'stock', 'cost', 'duration', 'mean', 'sum', 'score', 'clock'))
    return null
  // A return date is a deadline, whereas a borrowing date records a
  // past event. Ask for the name only if a separate person is involved.
  if (
    has('loan') &&
    /(?:빌려|빌리|빌린|대여|반납)/.test(raw) &&
    /(?:반납|돌아와|돌려[주받]|갚[아을])/.test(raw) &&
    /기한|언제|돌아와야|날짜|일까지|반납일/.test(raw) &&
    !/반납한|빌린날|빌려준날|언제빌|언제돌려줬|돌려받은|송금|금액|돈|대출|이자|나눠|몇일|며칠|기한지난|연체/.test(
      raw
    ) &&
    !c.facts.length
  ) {
    const r = new Relation('반납 기한')
    r.field('물건')
    if (c.paired || /빌려[줬준주]|대여해준/.test(raw)) r.field('상대방')
    const day = r.field('반납일', '@')
    return r.step('asc', day).step('done', '반납')
  }
  if (
    has('date') &&
    /[가-힣]할(?:날짜|일자|날)|날짜를놓[쳐칠치]/.test(raw) &&
    /놓[쳐칠치]|잊[어지을]|까먹|기억이안/.test(raw) &&
    !/몇|언제부터|반복|매일|일마다|시각|예약|마지막|몇시|알림|자동|기한이|누구|담당|금액|가격|정산/.test(
      raw
    ) &&
    !c.facts.length &&
    !has('care', 'medicine', 'loan', 'expiry', 'guest', 'owner')
  ) {
    const r = new Relation('할 일과 날짜')
    r.field('할_일')
    const day = r.field('날짜', '@')
    return r.step('asc', day).step('done')
  }
  const actor = keyLabel(c)
  if (
    (has('owner', 'person', 'peer') ||
      (actor.endsWith('_이름') && !/일_|작업|업무|과제/.test(actor))) &&
    /몇번|몇회|횟수/.test(raw) &&
    /같은|동일한|중복|반복/.test(raw) &&
    /일을|일[이은도]|같은일|업무|작업|과제|청소|일거리/.test(raw) &&
    !/막아|방지|안되|않게|금지|하지않|못하게|한번만|차단|제한|마감|기한|(?:번|회)(?:이상|이하|넘[게은]|까지만|미만|만)/.test(
      raw
    ) &&
    c.facts.every((n) => /^(번|회)$/.test(n.unit) && n.value === 2)
  ) {
    const r = new Relation('반복한 작업 확인')
    const keys = [
      r.field(actor.endsWith('_이름') && !has('owner', 'person', 'peer') ? actor : '담당자'),
      r.field('작업'),
    ]
    if (/매일|날짜별|하루|같은날/.test(raw)) keys.push(r.field('날짜', '@'))
    return r
      .step('by', ...keys)
      .step('count')
      .step('repeats')
      .step('desc', 'repeats')
      .step('note', '작업 한 번마다 기록하세요. 같은 조합의 첫 기록은 반복에서 제외합니다.')
  }
  if (
    has('loan') &&
    has('date') &&
    has('order') &&
    /빌린|빌려온|대여한|대출한/.test(raw) &&
    /먼저|오래|빠른|순서|날짜순/.test(raw) &&
    !/반납|마감|돌려|기한|기일|언제까지|갚|연체|최신|나중|최근|늦/.test(raw) &&
    !c.facts.length
  ) {
    const r = new Relation('대여 기록')
    r.field('물건')
    const date = r.field('빌린_날짜', '@')
    return r
      .step('asc', date)
      .step('done')
      .step('note', '빌린 날이 이른 순서예요. 실제 반납 기한은 따로 확인하세요.')
  }
  return null
}

function schedule(c) {
  const { raw, has, paired, dated, logged, unique } = c
  const expiry =
    has('expiry') ||
    (has('gap') &&
      /사용|쓰기|쓰고|먹을|먹기/.test(raw) &&
      /쿠폰|상품권|이용권|카드|교환권|티켓/.test(raw))
  const booking = has('book') && (has('once', 'duration', 'clock', 'date') || /받|잡/.test(raw))
  const owner = has('owner', 'guest') || (has('person') && has('event', 'work', 'loan'))
  const timetable = has('clock') || (has('event', 'work') && has('duration') && has('order'))
  const dues =
    has('dues') &&
    (has('person', 'peer', 'complete') || (has('owner') && /누구|누가/.test(raw))) &&
    !has('shared', 'equal', 'budget', 'goal', 'sum', 'mean', 'rank')
  function payments() {
    const r = new Relation('회비 납부')
    r.field('회원')
    return r.step('done').step('note', '아직 내지 않은 회원을 넣고, 납부하면 완료하세요.')
  }
  // A club or team name can contain calendar words. A membership
  // question does not require a date unless timing is also requested.
  if (
    dues &&
    /누(?:가|구)|어느회원|어떤회원/.test(raw) &&
    !has('due', 'clock', 'deadline', 'when', 'order', 'once', 'attendance') &&
    !/언제|납부일|날짜|일자|[요매]일|주마다|매주|매월|매달|기한|마감/.test(raw)
  )
    return payments()
  if (
    has('days') &&
    has('gap', 'anchor', 'deadline', 'event', 'expiry') &&
    !has('page', 'perDay', 'perMonth', 'goal', 'speed')
  ) {
    const r = new Relation('남은 날짜')
    const a = r.field('기준일', '@')
    const b = r.field('목표일', '@')
    return r
      .step('show', '남은_일수=dayNumber(' + b + ')-dayNumber(' + a + ')')
      .step('note', '기준일을 빼고 계산해요. 지나간 날은 음수로 표시합니다.')
  }
  if (
    has('attendance') &&
    !has('freq', 'mean', 'sum') &&
    (has('log', 'date', 'once', 'event', 'memory', 'person') || /출석부|출결/.test(raw))
  ) {
    const r = new Relation('날짜별 출석')
    const person = r.field('참여자')
    const day = r.field('날짜', '@')
    return r.step('unique', person, day).step('by', person).step('count').step('desc', 'count')
  }
  if (
    has('care') &&
    !has('loan', 'back') &&
    (has('medicine', 'dependent', 'peer') || /돌봄|돌보|먹이|사료|물주|밥|먹었/.test(raw)) &&
    (unique || (has('medicine', 'dependent') && has('log', 'memory', 'peer', 'owner'))) &&
    !expiry
  ) {
    const med = has('medicine')
    if (med && /처방해|권장|얼마나먹|먹여도|먹어도|몇알|몇정|진단|치료/.test(raw)) return null
    const r = new Relation(med ? '투약 기록' : '돌봄 기록')
    const subject = r.field('대상')
    const medicine = med ? r.field('약품명') : null
    const day = r.field('날짜', '@')
    r.field('담당자')
    const slot = r.field('회차', '?')
    r.step('unique', ...[subject, medicine, day, slot].filter(Boolean)).step(
      'note',
      '현재 탭에서만 확인해요. 같은 날 여러 번이면 회차를 적으세요.'
    )
    if (med) r.step('note', '처방을 확인하세요. 기록만으로 투약 여부를 결정하지 마세요.')
    return r
  }
  if (
    unique &&
    !booking &&
    !has('mean', 'sum', 'duration', 'threshold', 'rank', 'extreme') &&
    !has('medicine', 'loan', 'fee', 'cost', 'stock', 'score', 'length', 'clock') &&
    (has('memory', 'repeat', 'complete') || /중복|실수|확인|점검/.test(raw)) &&
    (has('person', 'peer', 'owner') || /하루|매일|매번|매주/.test(raw)) &&
    !/출석|번갈|번씩돌|회전|추첨|분담|교대|각자/.test(raw)
  ) {
    const r = new Relation('중복 확인')
    const item = r.field('대상')
    const day = r.field('날짜', '@')
    if (paired) r.field('담당자')
    const detail = r.field('회차', '?')
    return r
      .step('unique', item, day, detail)
      .step('note', '같은 대상과 날짜, 회차를 한 번만 기록합니다. 이 탭에서만 확인해요.')
  }
  if (
    has('owner') &&
    has('work') &&
    has('complete') &&
    !has('deadline', 'order', 'clock', 'event') &&
    !(dated && !/끝[내냈난]|마[친쳤치]|완료|해냈/.test(raw)) &&
    /맡|담당|분담|할당|떠넘|배정/.test(raw)
  ) {
    const r = new Relation('업무 분담')
    r.field('할_일')
    r.field('담당자')
    if (dated) r.field('완료일', '@?')
    return r
      .step('done')
      .step('note', '끝난 일을 눌러 표시하세요. 완료한 일을 다시 누르면 진행 중으로 돌아옵니다.')
  }
  if (
    (has('forward') &&
      !has('fee', 'wage', 'goal', 'stock', 'purchase', 'speed', 'page', 'score', 'cost') &&
      !/공부량|하루에몇|저축|갚|지출액|용돈|비율/.test(raw)) ||
    booking ||
    (timetable && !has('mean', 'sum', 'delta', 'score', 'freq')) ||
    (expiry && !has('cutLow')) ||
    has('deadline', 'due') ||
    (has('back') && !paired && /기[안한]|뭐부터|먼저/.test(raw)) ||
    (has('event') &&
      dated &&
      !has('pack', 'memo', 'sum', 'mean', 'cost', 'score') &&
      (has('order', 'memory', 'log') || owner || /행사|일정|약속/.test(raw))) ||
    (owner &&
      dated &&
      has('complete', 'work', 'guest') &&
      !has('score', 'sum', 'mean') &&
      (has('guest') || !has('pack')))
  ) {
    const r = new Relation(
      expiry ? '기한 관리' : booking ? '예약 일정' : timetable ? '시간표' : '일정 관리'
    )
    r.field(
      expiry && has('food')
        ? '식재료'
        : has('loan', 'back')
          ? '물건'
          : has('work')
            ? '할_일'
            : expiry || has('due')
              ? '항목'
              : '일정'
    )
    const day =
      !timetable || booking || (dated && !/오늘|하루에/.test(raw))
        ? r.field(
            expiry
              ? has('food')
                ? '소비기한'
                : '유효기한'
              : has('back')
                ? '반납일'
                : has('deadline')
                  ? '마감일'
                  : '날짜',
            '@'
          )
        : null
    const time = timetable || booking ? r.field('시작_시각', '~') : null
    if (owner && !booking) r.field(has('guest') ? '참여자' : '담당자')
    if (has('due')) r.field('금액_원', '#')
    if (booking || (unique && time)) r.step('unique', ...[day, time].filter(Boolean))
    r.step('asc', ...[day, time].filter(Boolean))
    r.step('done')
    if (booking) r.step('note', '같은 시각의 중복 예약을 막아요. 진행 시간은 계산하지 않아요.')
    return r
  }
  if (dues) return payments()
  if (has('loan', 'back') && paired && !has('rank', 'mean', 'freq', 'cost', 'perMonth', 'income')) {
    // A previous lending program has the same semantics and two stable labels.
    if (c.legacy.includes('detail') && c.legacy.includes('open')) return null
    const r = new Relation('대여 관리')
    r.field('물건')
    r.field('빌린_사람')
    return r.step('done').step('note', '반납한 항목을 눌러 완료하세요.')
  }
  if (
    has('site') &&
    has('item', 'memory') &&
    !has(
      'extreme',
      'freq',
      'mean',
      'sum',
      'duration',
      'movement',
      'loan',
      'cost',
      'score',
      'quantity'
    )
  ) {
    const r = new Relation('물건 위치')
    r.field('물건')
    r.field('보관_장소')
    return r
  }
  if (
    ((has('work') && owner && has('complete', 'log', 'memory', 'person')) ||
      (has('pack') && has('item', 'work', 'memory', 'complete'))) &&
    !has(
      'priority',
      'score',
      'mean',
      'rotation',
      'freq',
      'sum',
      'pair',
      'draw',
      'votes',
      'cost',
      'length',
      'duration',
      'journey',
      'capacity'
    )
  ) {
    const r = new Relation(owner ? '업무 분담' : '준비 목록')
    r.field(owner ? '할_일' : '준비물')
    if (owner) r.field('담당자')
    return r.step('done')
  }
  if (
    has('memo') &&
    !has('income', 'duration', 'cost', 'score', 'mean', 'sum', 'length') &&
    (!has('quantity') || /문제|언제/.test(raw)) &&
    (dated || (logged && has('memory', 'repeat')))
  ) {
    const r = new Relation('날짜별 기록')
    r.field('기록일', '@')
    r.field('내용')
    return r.step('asc', '기록일')
  }
  return null
}

// An explicit amount can be the extent of a goal or a payment towards
// it. Keep the two independently editable. Recording is always an action,
// even when the payment has a suggested value.
function savings(c) {
  const { has, raw, facts } = c
  const monthly = has('perMonth') || /(?:월|달마다)\d+원/.test(raw)
  const ledger =
    /저축|적립|모은|모으|모았|쌓인/.test(raw) &&
    /누계|누적|현재까지|지금까지|얼마모|합계|기록|모은금액/.test(raw)
  if (
    !has('goal') ||
    !(ledger || monthly || has('gap', 'months')) ||
    has('score', 'loan', 'wage', 'page', 'income', 'budget') ||
    /이자|금리|상환|대출|복리|수익|기간당|투자|세금|비율|달러|유로|이미모|현재잔/.test(raw)
  )
    return null
  const duration = has('months') && monthly && /몇달|몇개월|기간|얼마나걸/.test(raw)
  if (!duration && !ledger && (!has('gap') || !has('log', 'perMonth', 'repeat'))) return null
  const amounts = facts.filter(
    (n) => !(n.kind === 'period' && n.value === 1 && /^(?:달|개월)$/.test(n.unit))
  )
  const values = bindAmounts(amounts, [
    ['capital', 'money'],
    ['recurring', 'money'],
  ])
  if (!values || (duration && values.get('recurring') === 0)) return null
  const r = new Relation(duration ? '목표까지의 기간' : '저축 기록')
  const cap = '목표_금액'
  const amount = duration ? '매달_저축액' : '저축액_원'
  if (values.has('capital')) r.given.add(cap)
  if (values.has('recurring')) r.given.add(amount)
  if (duration) r.field(cap, '#' + (values.get('capital') ?? 1000000))
  r.field(amount, '#' + (values.get('recurring') ?? (duration ? 80000 : 0)))
  if (duration)
    return r
      .step('require', cap + '>=0&&' + amount + '>0')
      .step('show', '필요한_개월=ceil(' + cap + '/' + amount + ')')
      .step('note', '이자 없이 매달 같은 금액을 모은다고 가정해요.')
  r.field('내용', '?')
  r.step('require', amount + '>0')
    .step('sum', amount)
    .step('remain', cap + '=' + (values.get('capital') ?? 100000))
  if (values.has('recurring'))
    r.step('note', '이미 모은 돈은 직접 기록하세요. 입금액을 추가할 때마다 합계를 계산합니다.')
  return r
}

function balances(c) {
  const { has, raw, paired, param, logged } = c
  if (
    has('shared') &&
    (has('peer', 'person', 'owner', 'equal', 'rotation') || /정산|분담|각자/.test(raw)) &&
    !/이자|대출|가중|비례|비율|시간당|송금/.test(raw) &&
    !has('loan', 'cut', 'wage')
  ) {
    if (c.facts.some((n) => n.kind === 'money' || (n.kind === 'people' && n.value > 1))) return null
    const r = new Relation('함께 쓴 비용')
    const who = r.field('참여자')
    r.field('내역', '?')
    const money = r.field('결제_원', '#')
    return r.step('roster', who).step('by', who).step('sum', money).step('center')
  }
  const items =
    (has('threshold') &&
      has('cutLow') &&
      has('movement', 'stock', 'purchase') &&
      !has('cost', 'score', 'duration')) ||
    has('stock') ||
    (has('item', 'category') && has('movement', 'cutLow', 'threshold')) ||
    (has('quantity') && has('cutLow', 'threshold'))
  if (
    items &&
    !has('loan', 'back', 'pack', 'work', 'memo') &&
    !has('mean', 'speed', 'produce') &&
    (!has('purchase') || has('threshold')) &&
    !/이자|재고자산|이익|계산식/.test(raw)
  ) {
    const below = has('cutLow', 'threshold')
    const signed =
      has('movement') || (!below && has('stock') && has('gap', 'category', 'item', 'log', 'group'))
    const r = new Relation(below ? '보충할 품목' : '품목별 수량')
    const key = r.field('품목')
    const qty = r.field('수량', '#')
    if (signed && (!below || /입고|출고/.test(raw)))
      r.step('signed', qty).step('by', key).step('sum', qty)
    else if (!below) return null
    if (below) {
      r.step(/이하/.test(raw) ? 'le' : 'lt', qty, param(r, '최소_기준', 5, 'quantity')).step(
        'asc',
        qty
      )
    } else if (has('order', 'extreme')) r.step(c.lower ? 'asc' : 'desc', qty)
    return r
  }
  if (
    has('budget', 'goal') &&
    (has('gap') || (has('goal') && logged && !has('income', 'sum'))) &&
    !has('months', 'page', 'purchase', 'produce', 'perDay', 'cut') &&
    (has('log', 'repeat') || /적립|할때|쓸때|쓸수있는|입금/.test(raw)) &&
    !has('score', 'loan') &&
    !c.facts.some((n) => n.kind === 'period' || n.kind === 'duration')
  ) {
    const savings = has('goal') && !has('budget')
    const r = new Relation(savings ? '저축 기록' : '남은 예산')
    const amount = r.field(savings ? '저축액_원' : '지출액_원', '#')
    r.field('내용', '?')
    return r
      .step('require', amount + '>0')
      .step('sum', amount)
      .step('remain', param(r, savings ? '목표_금액' : '예산_원', 100000))
  }
  return null
}

function metric(c) {
  const { has, raw } = c
  if (has('priority')) return '중요도_점수'
  if (has('speed') && has('delta', 'relative') && !has('duration')) return '속도'
  if (has('score')) return '점수'
  if (has('length') && !has('duration')) return '거리_km'
  if (has('duration') || (has('low') && /빨리|빠르|빠른|빠를|걸리|짧/.test(raw)))
    return has('seconds')
      ? '시간_초'
      : /몇시간|시간단위|시간으로/.test(raw)
        ? '소요_시간'
        : '시간_분'
  if (has('income')) return '수입_원'
  if (has('cost') && /지출|지불|돈이나가|쓴돈|썼|쓸때|소비한/.test(raw)) return '지출액_원'
  if (has('cost', 'moneyUnit')) return has('log', 'repeat', 'sum') ? '금액_원' : '가격_원'
  if (has('length')) return '거리_km'
  if (has('quantity') || (has('mean') && has('high', 'low'))) return '수량'
  return null
}
function dailyUnranked(c) {
  return (
    c.dated &&
    !c.has('extreme', 'order', 'mean', 'sum', 'high', 'low', 'group', 'freq', 'priority') &&
    !/순서|비교|순위|추천/.test(c.raw)
  )
}
function observations(c) {
  const { has, raw, ranked, unique, logged, lower, dated, param } = c
  const key = keyLabel(c)
  const duration = has('duration') || /빨리|빠른|빠르|짧은|걸리/.test(raw)
  const priceLimit =
    /원(?:은|을|이|인)?(?:이하|미만|까지|이내|아래|안쪽)/.test(raw) && has('score', 'duration')
  const limit = (has('budget', 'cutHigh') || priceLimit) && (!has('goal') || has('extreme', 'rank'))
  // A constraint on a different measure is independent of the objective.
  const target = metric(c)
  const constrained =
    target &&
    !/원$/.test(target) &&
    limit &&
    (ranked || (priceLimit && has('high', 'low') && /가장|제일|최고|최저/.test(raw)))
  const unit =
    has('moneyUnit') || (has('cost') && has('weight', 'quantity') && has('low') && ranked)
  const priority = has('priority') && has('work', 'complete', 'order', 'item', 'score')
  const frequency =
    has('freq') ||
    (has('person', 'place', 'label') &&
      ranked &&
      !target &&
      /참여|참석|찾은|방문|다녀|출석|이용한|먹은/.test(raw))
  const traffic = frequency && !has('duration', 'cost', 'length', 'score', 'mean', 'sum')
  const self =
    (((has('delta', 'relative') && !has('mean', 'sum')) ||
      (has('best') && /내기록|내최고|개인기록/.test(raw))) &&
      !has('person', 'owner', 'place', 'group')) ||
    (has('log') &&
      !has('group', 'person', 'owner', 'place', 'category') &&
      /매번|때마다|내기록|지금까지|여러번/.test(raw))
  const compare =
    ranked &&
    !self &&
    !dailyUnranked(c) &&
    (has('person', 'owner', 'place', 'rank', 'label', 'group', 'category') ||
      (has('extreme') && !logged && /뭐|어딘|무슨|무엇|어떤|골라/.test(raw)) ||
      /어느|어디|누가|중에|중가장|중제일|여러|한곳|는곳|은곳|을곳|은데가|나열|후보|것부터|곳을|곳이|[가-힣]별/.test(
        raw
      ))
  const global = has('delta', 'mean', 'sum', 'best') || (has('extreme') && (logged || has('score')))
  const group =
    (has('group') || /[가-힣]{2,}별(?:로|합|평균)/.test(raw)) &&
    !/(?:날짜|날자|월|일자|시간)별/.test(raw)
  const daily = has('date') && !/오늘만|하루에얼마|하루에몇|하루당/.test(raw)
  const conflict = unique && daily
  if (!target && !traffic) return null

  const ratio = unit && (compare || has('low') || (has('label') && has('rank')))
  if (!priority && !constrained && !traffic && !ratio && !conflict) {
    if (
      !compare &&
      !(
        (dated && has('cost', 'income', 'quantity', 'length', 'score', 'duration')) ||
        (logged && (global || dated || has('length', 'cost', 'duration', 'score', 'quantity'))) ||
        (global && has('memory', 'gap', 'rank', 'best', 'score')) ||
        has('relative', 'best') ||
        (has('delta') && has('duration', 'score', 'length', 'speed'))
      )
    )
      return null
    if (
      has(
        'speed',
        'box',
        'wage',
        'cut',
        'increase',
        'loan',
        'perMonth',
        'page',
        'budget',
        'produce',
        'goal',
        'purchase'
      ) &&
      !has('log', 'mean', 'delta', 'best') &&
      !group
    )
      return null
    if (
      target !== '속도' &&
      /속력|속도|이자|복리|확률|거리당|시간당|비율|운임|원금|왕복|도형|단면|테두리|가로|직사각|삼각|환율|세금|할부|손익|절약|원래|총무게/.test(
        raw
      )
    )
      return null
  }
  if (ratio) {
    const r = new Relation('단위 가격 비교')
    r.field('제품')
    const cost = r.field('가격_원', '#')
    const count = r.field(has('weight') ? '무게_g' : '수량', '#')
    const unitName = has('weight') ? '그램당_가격' : '개당_가격'
    return r
      .step('require', cost + '>=0&&' + count + '>0')
      .step('let', unitName + '=' + cost + '/' + count)
      .step(has('high') && !lower ? 'desc' : 'asc', unitName)
  }
  const grouped =
    traffic ||
    (!priority &&
      !constrained &&
      (compare || group || conflict) &&
      (has('mean', 'sum', 'freq') || conflict))
  const multi = priority || constrained || traffic || compare || grouped
  const r = new Relation(
    priority
      ? '일의 우선순위'
      : constrained
        ? '예산 안의 후보'
        : multi
          ? traffic
            ? '빈도 순위'
            : target.replaceAll('_', ' ') + ' 비교'
          : '누적 기록'
  )
  const label = multi ? r.field(priority ? '할_일' : constrained ? '후보_항목' : key) : null
  // A journal is still useful without a timestamp. Offer one for a
  // series even when the speaker doesn't explicitly specify a day.
  // A real daily constraint still requires a date, with no inferred clock.
  if (!multi && !daily && (logged || has('delta', 'best', 'mean'))) r.field('날짜', '@?')
  if (grouped) calendarWindow(c, r)
  if (conflict || (!multi && daily)) {
    const date = r.field('날짜', '@')
    if (conflict) r.step('unique', ...[label, date].filter(Boolean))
  }
  if (constrained) {
    const cost = r.field('비용_원', '#')
    r.step('require', cost + '>=0')
    r.step(
      /원(?:은|을|이|인)?(?:미만|보다(?:싸|저렴|낮|적))/.test(raw) ? 'lt' : 'le',
      cost,
      param(r, '예산_원', 50000)
    )
  }
  if (!traffic) r.field(target, '#')
  if (!multi) r.field('내용', '?')
  if (target === '소요_시간')
    r.step('note', '시간 단위로 적으세요. 예를 들어 1시간 30분은 1.5입니다.')
  let result = traffic ? 'count' : target
  if (grouped) r.step('by', label)
  // A result can require more than one statistic from the same rows.
  // Count each observation once without making the count a new input or
  // changing the requested sorting key.
  if (
    grouped &&
    !traffic &&
    has('mean', 'sum') &&
    /(?:참여|참가|참석|기록|측정|관측|방문|실험|이용|출전)횟수|몇(?:번|회|건)(?:씩|이나|을|인지|[가-힣]{0,12}했)/.test(
      raw
    )
  )
    r.step('count')
  if (traffic) r.step('count')
  else if (!multi || grouped) {
    let n = 0
    if (has('delta', 'relative') && !multi && !has('mean', 'sum')) {
      r.step('delta', target)
      n++
    }
    if (has('mean')) {
      r.step('mean', target)
      n++
    }
    if (has('sum') && !has('mean')) {
      r.step('sum', target)
      n++
    }
    if (!multi && has('best', 'extreme')) {
      r.step(lower || (duration && !has('high')) ? 'min' : 'max', target)
      n++
    }
    if (!n && (grouped || has('cost', 'duration', 'quantity', 'length'))) r.step('sum', target)
    else if (!n && !multi) r.step('mean', target)
  }
  if (multi) {
    const ascending =
      lower || (!has('high') && !traffic && (duration || (has('cost') && !constrained)))
    r.step(ascending ? 'asc' : 'desc', result)
  }
  if (priority) r.step('done')
  return r
}

// Separate the extent of a job from the amount completed in each
// interval. A spoken one is evidence too. Never swap two unlabeled numbers
// based on which is larger. The unit and a neighboring cue must agree.
// Solve the inverse of a capacity question. With indivisible work, the
// quotient alone does not describe a feasible schedule. Show a base load
// and the count of intervals that take one additional unit.
function distribute(c) {
  const { raw, facts } = c
  if (
    !/몇|얼마나/.test(raw) ||
    /금액|만원|비용|매출|이자|월급|예산|복용|투약|먹여|영양제|제외|빼고|주말|평일|휴일|격일|이미|남은분량|읽은|지금까지|확률|평균|몇시간|몇분|몇번|몇회|퍼센트|속도|차이|비율|주일마다|매주|매월|다음달|한달|[0-9]월|[0-9]달|며칠|몇일|언제까지|얼마나걸|일에몇|일당|몇명까지모|일째|일뒤에/.test(
      raw
    ) ||
    c.has('medicine', 'income', 'fee', 'wage', 'stock', 'cut', 'increase') ||
    facts.some((n) => !Number.isInteger(n.value) || n.value <= 0 || n.value > 1e9)
  )
    return null
  const days = /하루|매일/.test(raw)
  const carriers =
    /한대에|대당|차마다|차량마다/.test(raw) &&
    /태우|태워|타야|타려|타면|탄다|탈수|탑승|승차/.test(raw)
  if (days === carriers) return null
  const by = carriers ? '대' : '일'
  let units, intervals
  const given = raw.match(/몇([가-힣]{1,6}?)씩/)?.[1]
  const countUnit =
    /^(개|장|쪽|페이지|권|건|명|마리|줄|곡|잔|컷|칸|봉지|상자|세트|자루|문제|단어|편)$/
  const question =
    carriers && /몇(?:자리|석|인승)/.test(raw)
      ? '명'
      : given || raw.match(/몇(페이지|마리|문제|단어|개|장|쪽|권|건|명|줄|곡|컷|편)/)?.[1]
  if (question && !countUnit.test(question)) return null
  if (carriers && question !== '명') return null
  if (
    days &&
    !/하루.{0,10}(?:몇|얼마나)|매일.{0,10}(?:몇|얼마나)|몇[가-힣]{1,6}씩.{0,14}(?:하루|매일)/.test(
      raw
    )
  )
    return null
  for (const n of facts) {
    if (n.unit === by) {
      if (
        n.value === 1 &&
        by === '대' &&
        /^(?:대에|대당)/.test(compact(n.after)) &&
        /한대/.test(raw)
      )
        continue
      if (intervals !== undefined) return null
      intervals = n.value
    } else if (n.kind === 'quantity' || n.kind === 'people') {
      const name = n.unit || (question && compact(n.after).startsWith(question) ? question : null)
      if (units || !countUnit.test(name) || (question && question !== name)) return null
      units = { name, value: n.value }
    } else return null
  }
  if (days) {
    const pairs = [
      ['이틀', 2],
      ['사흘', 3],
      ['나흘', 4],
      ['닷새', 5],
      ['엿새', 6],
      ['일주일', 7],
      ['열흘', 10],
      ['보름', 15],
    ].filter(([word]) => raw.includes(word))
    if (pairs.length > 1 || (pairs.length && intervals !== undefined)) return null
    if (pairs.length) intervals = pairs[0][1]
  }
  if (
    (!units && !question) ||
    (!intervals && !/목표|총|전체|마감|다읽|다풀|완독|정해진|기한|대당|한대에/.test(raw))
  )
    return null
  const suffix = units?.name ?? question
  const r = new Relation('고르게 나누기')
  const extent = r.field(carriers ? '전체_인원' : '전체_' + suffix, '#' + (units?.value ?? 28))
  const size = r.field(days ? '사용할_일수' : '차량_대수', '#' + (intervals ?? (days ? 7 : 3)))
  if (units) r.given.add(extent)
  if (intervals !== undefined) r.given.add(size)
  return r
    .step(
      'require',
      extent +
        '>=0&&' +
        size +
        '>0&&floor(' +
        extent +
        ')==' +
        extent +
        '&&floor(' +
        size +
        ')==' +
        size +
        '&&' +
        extent +
        '<=1000000000&&' +
        size +
        '<=1000000000'
    )
    .step('let', '기본=floor(' + extent + '/max(1,' + size + '))')
    .step(
      'show',
      (days ? '하루에_최대_' + suffix : '차량당_최대_인원') + '=ceil(' + extent + '/' + size + ')'
    )
    .step('show', '기본_배정량=기본')
    .step('show', (days ? '하나_더할_일수' : '한_명_더_탈_차량') + '=' + extent + '-기본*' + size)
    .step(
      'note',
      days
        ? '매일 기본량만큼 하고, 표시된 일수만큼 하루에 하나씩 더하세요.'
        : '표시된 대수만큼 한 명씩 더 타요. 실제 좌석 수를 확인하세요.'
    )
}

function capacity(c) {
  const { has, raw, facts } = c
  if (
    (!/얼마|몇|계산|필요|알고싶|궁금|최대|걸리|며칠|언제/.test(raw) &&
      !(has('box') && /씩/.test(raw) && /담|넣|포장|나눠|나누/.test(raw))) ||
    has('mean', 'cut', 'stock', 'moneyUnit', 'fee', 'wage', 'increase') ||
    /배속|속도차|비례|제외|무게당|남은자리|빈자리|이미읽|몇쪽씩|몇장씩|몇페이지씩/.test(raw)
  )
    return null
  let formula
  const vehicles =
    /몇대|필요한차량|차량수|차를얼마나/.test(raw) &&
    /차량|버스|자동차|트럭|승합차|차를|태워|태우|탈수|탑승|[0-9]인승/.test(raw) &&
    !/왕복|몇번|운행|배차|비용|나눠서탈/.test(raw)
  if (
    (has('passenger') || facts.some((n) => n.kind === 'people') || (vehicles && has('person'))) &&
    (vehicles || has('journey')) &&
    (vehicles || has('capacity', 'box', 'quantity'))
  )
    formula = [
      vehicles ? '필요한 차량 대수' : '필요한 운행 횟수',
      '전체_인원',
      25,
      '정원',
      8,
      vehicles ? '차량_대수' : '운행_횟수',
      /^(?:명|인|자리|석)$/,
    ]
  else if (has('page') && has('perDay') && (has('days', 'gap') || /완독|다읽|걸리/.test(raw))) {
    const unit = facts.find((n) => /^(장|페이지|쪽)$/.test(n.unit))?.unit
    const label = unit === '장' ? '장수' : unit === '페이지' ? '페이지' : '쪽수'
    formula = [
      '읽기 속도',
      '전체_' + label,
      260,
      '하루_' + label,
      16,
      '필요한_일수',
      /^(?:장|쪽|페이지)$/,
    ]
  } else if (has('box') && has('capacity', 'quantity') && !has('cost', 'purchase', 'weight', 'log'))
    formula = [
      '포장 수량',
      '총_수량',
      28,
      '상자당_수량',
      6,
      '필요한_상자',
      /^(?:개|권|장|대|세트|마리|잔|컵)$/,
    ]
  if (!formula) return null
  const [title, extent, size, portion, amount, output, unit] = formula
  const matched = facts.filter((n) => unit.test(n.unit))
  if (
    matched.length > 2 ||
    new Set(matched.map((n) => (/^(?:인|명|석|자리)$/.test(n.unit) ? '명' : n.unit))).size > 1 ||
    facts.some(
      (n) => !unit.test(n.unit) && !(n.value === 1 && /^(?:번|회|대|일|개|권)$/.test(n.unit))
    )
  )
    return null
  const known = new Map()
  const unassigned = []
  for (const n of matched) {
    if (!Number.isInteger(n.value) || n.value <= 0) return null
    const before = compact(n.before)
    const after = compact(n.after).slice(n.unit.length)
    // In “per trip ... passengers”, the final noun can describe the
    // capacity. Do not let it override a rate scoped to the same clause.
    const withinBatch =
      /(?:한번에|한회에|한대에|회당|한상자에|하루에|대당|상자당)(?:(?![0-9]|전체|총원|합계|모두|전부|인데|이고|지만).){0,14}(?:인원|사람|인원수|수량|개수|쪽수)(?:이|은|는|가)?$/.test(
        before
      )
    const full =
      /(?:총|모두|합계|전체|총원|전부|합쳐서)(?:이|은|가|는|약)?$/.test(before) ||
      (!withinBatch && /인원(?:이|은|가|는|약)?$/.test(before))
    const dailyPortion =
      has('page') &&
      has('perDay') &&
      /(?:하루에|매일|하루)[가-힣]{0,8}$/.test(before) &&
      /^(?:수)?만(?:읽|씩|보|정도)/.test(after)
    const each =
      withinBatch ||
      dailyPortion ||
      (n.unit === '인' && after.startsWith('승')) ||
      /^(씩|까지만|씩은|씩만)/.test(after) ||
      /(?:한번에|한회에|한상자에|한대에|회당|하루|매일|하루에|하루당|당|매회|정원|용량|최대)(?:이|은|는|가)?$/.test(
        before
      )
    if (each && full) return null
    if (!full && !each) {
      unassigned.push(n)
      continue
    }
    const key = each ? portion : extent
    if (known.has(key)) return null
    known.set(key, n.value)
  }
  if (unassigned.length) {
    if (unassigned.length !== 1 || known.size !== 1) return null
    known.set(known.has(portion) ? extent : portion, unassigned[0].value)
  }
  if (
    facts.length &&
    !matched.length &&
    !(has('passenger') && facts.every((n) => n.value === 1 && /^(대|번|회)$/.test(n.unit)))
  )
    return null
  const r = new Relation(title)
  for (const [name, initial] of [
    [extent, size],
    [portion, amount],
  ]) {
    r.field(name, '#' + (known.get(name) ?? initial))
    if (known.has(name)) r.given.add(name)
  }
  return r
    .step('require', extent + '>=0&&' + portion + '>0')
    .step('show', output + '=ceil(' + extent + '/' + portion + ')')
}

// Asking how much an amount changed requires the inverse of applying a
// supplied rate. No guessed rate or calendar-based compound interest.
function changeRate(c) {
  const { has, raw, facts } = c
  if (
    !/(?:퍼센트|몇프로|몇%|증감률|인상률|상승률|하락률|변동률)/.test(raw) ||
    !/올라갔|오른건|올랐|오른지|상승했|늘었|늘어난|줄었|줄어든|증가했|낮아졌|내렸|떨어졌|감소했|변했/.test(
      raw
    ) ||
    /환율|비교순|투자|이자|복리|할인|배당|예상|예측|세금|수수료|연평균|월평균/.test(raw)
  )
    return null
  const amounts = facts.filter(
    (n) => n.value !== 1 || !/^(?:잔|개|달|개월|주|일|회|년|번)$/.test(n.unit)
  )
  const values = bindAmounts(amounts, [
    ['before', 'money'],
    ['after', 'money'],
  ])
  if (!values || (!has('cost') && !values.size)) return null
  const r = new Relation('금액 변화')
  const noun = /가격|정가|원가|단가/.test(raw) ? '가격' : '금액'
  const a = r.field('이전_' + noun, '#' + (values.get('before') ?? 10000))
  const b = r.field('현재_' + noun, '#' + (values.get('after') ?? 10500))
  if (values.has('before')) r.given.add(a)
  if (values.has('after')) r.given.add(b)
  return r
    .step('require', a + '>0&&' + b + '>=0')
    .step('show', '증감률_퍼센트=(' + b + '-' + a + ')/' + a + '*100')
    .step('show', '금액_차이=' + b + '-' + a)
    .step('note', '이전 금액을 기준으로 계산해요. 음수면 줄어든 금액입니다.')
}

// Compose quantity, unit price, percentage and fee edges. The same edges can
// end at a per-person share or an overall cost. A capacity edge reverses
// direction and rounding depending on which side is bounded.
function priced(c) {
  const { raw, has } = c
  if (
    !(
      has('fee') ||
      (has('increase', 'cut') && /정가|가격|기존|인상|월세|원래|결제|낸돈|임대료|금액/.test(raw))
    )
  )
    return null
  if (
    /부가세|팁|마일리지|상환|환전|달러|수수료|세금|무료|이자|기간당|정가가얼마|원래가격[은이]|할인액|할인금액|최대할인|추가할인|할인전|쿠폰|환불|가격차|인상전|판매수익|배송비만|얼마나(?:올|내렸)/.test(
      raw
    )
  )
    return null
  if (
    !/가격|비용|금액|상품|정가|원래|월세|물건값|단가|값을|수량|한개|얼마나내|결제|얼마|총액|다합/.test(
      raw
    )
  )
    return null
  const plus = has('increase'),
    minus = has('cut')
  if (plus && minus) return null
  const each = has('moneyUnit') || /주문수|여러개|수량|개당|권당|잔당|세트당|단가/.test(raw)
  const facts = c.facts.filter(
    (n) =>
      !(
        n.value === 1 &&
        /^(?:개|권|잔|명|인|대|장|세트)$/.test(n.unit) &&
        /^(?:당|에|마다)/.test(compact(n.after).slice(n.unit.length))
      )
  )
  const pieces = each || has('quantity') || facts.some((n) => n.kind === 'quantity')
  const slots = [['price', 'money']]
  if (has('fee')) slots.push(['fee', 'money'])
  if (plus || minus) slots.push(['rate', 'percent'])
  if (pieces) slots.push(['pieces', 'quantity'])
  if (has('equal')) slots.push(['people', 'people'])
  const values = bindAmounts(facts, slots)
  if (!values || (minus && values.get('rate') > 100)) return null
  const r = new Relation('비용 계산')
  const guards = []
  function input(role, name, n) {
    if (values.has(role)) r.given.add(name)
    r.field(name, '#' + (values.get(role) ?? n))
    guards.push(name + '>=0')
    return name
  }
  let expr = input(
    'price',
    pieces ? '개당_가격' : plus ? '기존_가격' : minus ? '정가_원' : '가격_원',
    15000
  )
  if (pieces) {
    expr += '*' + input('pieces', '수량', 3)
    guards.push('floor(수량)==수량')
  }
  if (plus || minus) {
    const rate = input('rate', plus ? '인상률' : '할인율', 10)
    if (minus) guards.push(rate + '<=100')
    expr += '*(1' + (plus ? '+' : '-') + rate + '/100)'
  }
  if (has('fee')) expr += '+' + input('fee', '배송비_원', 3000)
  if (has('equal')) {
    const n = input('people', '인원', 3)
    guards.push(n + '>0', 'floor(인원)==인원')
    expr = '(' + expr + ')/' + n
  }
  const label = has('equal') ? '한명당_금액' : plus ? '인상후_금액' : '총_결제_금액'
  return r.step('require', guards.join('&&')).step('show', label + '=' + expr)
}
// A purchasing limit turns the unit price into a divisor. A budget on
// its own instead belongs to a ledger. Never infer a discount, tax or unit.
function buyingPower(c) {
  const { raw, has } = c
  if (
    !has('budget', 'cutHigh') ||
    !/예산|한도|원으로|원안에/.test(raw) ||
    !/(?:살수|사도|사면|사려|살까|사려면|살만|구매|구입|주문)/.test(raw) ||
    !/몇(?:개|잔|대|장|권|세트|병|팩)|얼마나|얼만큼|최대수량/.test(raw) ||
    has('fee', 'cut', 'mean', 'score', 'duration', 'shared', 'perDay', 'perMonth') ||
    /무게|킬로|리터|그램|할인|세금|수수료|적립|쿠폰|이자|대출|환율|택배|배송|운송|교통비|차비|고정비|기본료|입장료|배달비|추가비|이미|남은|사고나|각각|종류|비교|최저/.test(
      raw
    )
  )
    return null
  const amounts = c.facts.filter(
    (n) =>
      !(
        n.value === 1 &&
        /^(개|권|장|대|세트|잔)$/.test(n.unit) &&
        /^(당|에)/.test(compact(n.after).slice(n.unit.length))
      )
  )
  const values = bindAmounts(amounts, [
    ['capital', 'money'],
    ['price', 'money'],
  ])
  if (!values || values.get('price') === 0) return null
  const r = new Relation('구매 가능한 수량')
  const budget = r.field('예산_원', '#' + (values.get('capital') ?? 20000))
  const price = r.field('개당_가격', '#' + (values.get('price') ?? 3500))
  if (values.has('capital')) r.given.add(budget)
  if (values.has('price')) r.given.add(price)
  const units = 'floor(' + budget + '/' + price + ')'
  return r
    .step('require', budget + '>=0&&' + price + '>0')
    .step('show', '최대_수량=' + units)
    .step('show', '남은_예산=' + budget + '-' + price + '*' + units)
}

function arithmetic(c) {
  const { raw, has } = c
  if (
    c.facts.some((n) => n.value > 1) ||
    /[02-9]|1(?!인분)|부가세|팁|마일리지|상환|환전|달러|수수료|세금|무료|이자|기간당/.test(raw)
  )
    return null
  if (!/얼마|몇|어느정도|계산|필요|알고싶|궁금|최대|얼만|수있|인분/.test(raw)) return null
  const ask = (title, names, output, floor) => {
    const r = new Relation(title)
    const [a, b] = names.map(([k, n]) => r.field(k, '#' + n))
    r.step('require', a + '>=0&&' + b + '>0')
    const ratio = a + '/' + b
    return r.step('show', output + '=' + (floor ? floor + '(' + ratio + ')' : ratio))
  }
  if (has('wage') && has('duration', 'income') && !/주휴|휴식|야간|연장/.test(raw)) {
    const r = new Relation('근무 수당')
    const a = r.field('시급_원', '#11000'),
      b = r.field('근무_시간', '#5')
    return r.step('require', a + '>=0&&' + b + '>=0').step('show', '총_급여_원=' + a + '*' + b)
  }
  const roundUp = (...args) => ask(...args, 'ceil')
  const roundDown = (...args) => ask(...args, 'floor')
  if (has('months') && has('perMonth') && has('goal'))
    return roundUp(
      '목표까지의 기간',
      [
        ['목표_금액', 1000000],
        ['매달_저축액', 80000],
      ],
      '필요한_개월'
    )
  if (
    has('purchase') &&
    has('cutHigh', 'budget') &&
    has('cost', 'moneyUnit') &&
    !has('fee', 'cut', 'score', 'duration')
  )
    return roundDown(
      '살 수 있는 수량',
      [
        ['예산_원', 20000],
        ['개당_가격', 3500],
      ],
      '최대_수량'
    )
  if (
    (has('produce') ||
      (has('capacity') && has('food', 'stock') && /재료|분량|한번|한끼/.test(raw))) &&
    has('gap', 'quantity', 'capacity') &&
    !has('cost', 'sum', 'mean', 'box', 'duration', 'log', 'moneyUnit') &&
    /인분|재료|남은|몇개/.test(raw)
  )
    return roundDown(
      '사용 가능한 분량',
      [
        ['남은_재료량', 600],
        ['한번에_쓰는_양', 80],
      ],
      '최대_수량'
    )
  if (
    has('equal', 'share') &&
    has('cost') &&
    !has('shared', 'cut', 'increase', 'fee', 'quantity', 'duration', 'log') &&
    /나누|나눠|분담|한명당|한사람|몫|인당|부담|각자/.test(raw)
  )
    return ask(
      '균등 분담',
      [
        ['총액_원', 24000],
        ['인원', 3],
      ],
      '한명당_금액'
    )
  if (
    (has('speed') || c.trip) &&
    has('length', 'duration') &&
    !/왕복|평균|만나|속도차|가속|분속|시차|걸음|반대/.test(raw)
  ) {
    if (/몇시간|시간이얼마|얼마나걸|걸릴|걸리는시간/.test(raw)) {
      const estimate = ask(
        '이동 시간',
        [
          ['거리_km', 150],
          ['시속_km', 60],
        ],
        '이동_시간'
      )
      if (c.trip)
        estimate.step(
          'note',
          '직접 적은 거리와 평균 속도로 계산합니다. 경로와 교통 상황은 조회하지 않아요.'
        )
      return estimate
    }
    if (/거리|얼마나가|얼마나갈|얼마나이동|얼마나멀|얼마나나가|몇킬로/.test(raw)) {
      const r = new Relation('이동 거리')
      const a = r.field('시속_km', '#60'),
        b = r.field('이동_시간', '#2')
      return r.step('require', a + '>=0&&' + b + '>=0').step('show', '거리_km=' + a + '*' + b)
    }
  }
  return priced(c)
}

function discrete(c) {
  const { has, raw } = c
  if (/득표율|투표율|가중|익명|당첨확률|투표차|조별|단체전|비례/.test(raw)) return null
  if (
    has('votes') &&
    (!has('days', 'anchor', 'clock') || /투표|득표|다수결|지지[율자하받]|표를|인기/.test(raw))
  )
    return 'votes'
  if (has('attendance', 'journey', 'clock')) return null
  if (has('pair') && /짝|파트너|상대|매칭|한조|팀|같이|바꿔|교대|이인/.test(raw)) return 'pair'
  if (
    has('draw') &&
    (!has('rank') || /제비|추첨|무작위|랜덤/.test(raw)) &&
    !has('score', 'cost', 'sum', 'mean', 'purchase') &&
    /사람|누구|누가|한명|제비|추첨|당첨|랜덤|명단|참여자|직원|대표/.test(raw)
  )
    return 'draw'
  if (
    has('rotation') &&
    !(has('cost') && has('equal', 'share')) &&
    !has('order', 'rank', 'clock', 'loan') &&
    !/일정|예약|마감일|상환|일시불/.test(raw) &&
    /당번|돌아가|담당|사람|교대로|번갈|순환|공평|역할|한명/.test(raw)
  )
    return 'rotate'
  return null
}

function compatible(c) {
  const { legacy, prior, raw, has } = c
  if (!prior?.lines?.length) return false
  if (has('votes') && /투표|득표|다수결|지지[되받]/.test(raw) && !legacy.includes('votes'))
    return false
  if (
    has('rotation') &&
    !has('journey') &&
    /당번|맡[아은기]|담당|교대|번갈/.test(raw) &&
    legacy.includes('batches:share')
  )
    return false
  if (
    has('cost') &&
    has('rank') &&
    !has('page') &&
    /가격|최저가/.test(raw) &&
    !has('moneyUnit', 'cut', 'fee', 'wage', 'purchase', 'budget') &&
    !c.facts.length &&
    /싼|싸[지게고]|저렴|비[싼싸]|최저가/.test(raw)
  )
    return false
  if ((has('book') && c.unique) || (has('dues') && !has('shared') && c.paired)) return false
  if (has('owner') && has('work') && has('complete') && !c.facts.length) return false
  if (
    (!legacy.includes('groupBy') ||
      (has('sum') && legacy.some((k) => /^mean:/.test(k)) && !has('mean'))) &&
    has('duration', 'score', 'cost') &&
    has('rank', 'extreme') &&
    has('sum', 'mean') &&
    !has('speed', 'fee')
  )
    return false
  if (
    legacy.some((k) => /^(geometry|motion|intensity|money|batches|durations|arithmetic):/.test(k))
  ) {
    if (has('mean') && has('person', 'place', 'group', 'label') && c.ranked) return false
    if (has('pack') && has('item', 'complete', 'work') && !c.facts.length) return false
    // Unit-price comparisons and journals take several observations rather
    // than the single-transaction or equal-batch interpretation.
    if (has('moneyUnit', 'weight') && has('low') && has('cost')) return false
    if (
      has('box') &&
      has('capacity') &&
      /몇(?:박스|상자)|상자는몇|박스는몇/.test(raw) &&
      !c.facts.some((n) => n.value > 1)
    )
      return false
    if (c.logged && c.dated && has('income', 'cost', 'quantity', 'score') && !has('speed'))
      return false
    if (has('shared') && c.paired && !c.facts.length) return false
    return true
  }
  if (
    legacy.includes('weighted') ||
    (legacy.includes('pair') && !has('attendance')) ||
    (legacy.includes('rotate') && !has('shared', 'clock', 'attendance', 'journey')) ||
    (legacy.includes('votes') && !has('score') && has('votes'))
  )
    return true
  if (
    legacy.includes('detail') &&
    !has('shared', 'cost') &&
    legacy.includes('open') &&
    !has('deadline', 'date', 'order', 'when') &&
    !/기[안한]/.test(raw)
  )
    return true
  if (legacy.includes('trend') && legacy.includes('lower') && !has('best', 'delta', 'mean', 'sum'))
    return true
  if (
    legacy.includes('balance') &&
    legacy.includes('floor') &&
    !has('category', 'group', 'threshold', 'cutLow', 'movement') &&
    !/품목|종류|물품|각각|제품별/.test(raw)
  )
    return true
  if (
    legacy.includes('groupBy') &&
    !c.unique &&
    !has('budget', 'cutLow', 'deadline', 'expiry') &&
    !legacy.some((k) =>
      /^(?:key:.*때$|key:(?:날|휴일|공휴일|매일|매번|하루)$|(?:sum|mean|count):(?:어디|누가|어느|언제)$)/.test(
        k
      )
    ) &&
    !has('relative', 'best') &&
    !/직전/.test(raw) &&
    !(has('log') && c.dated && !/어느|누가|항목별/.test(raw))
  )
    return true
  return false
}
export function purpose(text, interim, prior) {
  if (
    !/[가-힣]/.test(text) ||
    text.length < 4 ||
    text.length > 200 ||
    /[=<>:;{}[\]#\\]|하지\s*말|말고|취소|연동|취소해|지워|삭제|바꾸라고|보내(?!는|면|고있)|전송|이메일|전해\s*줘|추천\s*검색|조회|구글|뉴스|검색|기온|현위치|실제\s*시간|환율|주식|복리|어디\s*있어\s*$|정확한\s*위치|무슨\s*뜻|번역|알려\s*주지|예측(?!치(?:의|이|와|가|를|을|에서|에|로|\s|$))|확률|미분|표준편차|중앙값|가중|자동\s*인식|자동\s*결제/.test(
      text
    )
  )
    return null
  const c = analyze(text, interim, prior)
  // Only a local rate calculation can use a transfer as an observation.
  // Never interpret an instruction to contact a recipient as a calculation.
  const transfer = /보내/.test(text)
  if (
    transfer &&
    (!/몇|얼마/.test(text) ||
      /자동|대신|해줘|문자|전화|메시지|계좌|송금|메일|카톡|SNS|파일|결제|돈|현금/i.test(text))
  )
    return null
  // Several stated preferences can conflict. Keep non-dominated
  // alternatives unless the speaker specified a different rule.
  if (!transfer && !c.has('medicine') && !/의약|약물|복용|투약|처방|추천|자동/.test(c.raw)) {
    const criteria = readObjectives(text)
    if (criteria) {
      const source = objectiveProgram(criteria)
      if (source)
        return {
          lines: source.split('\n').slice(1),
          confidence: 0.88,
          options: {
            text,
            ko: true,
            numbers: [],
            bindings: new Set(),
            equations: new Map(),
            flags: new Set([
              'purpose:frontier',
              'compare',
              'write',
              ...criteria.map(({ name, higher }) => (higher ? 'max:' : 'min:') + name),
            ]),
          },
        }
    }
  }
  // A measured rate can identify both inputs and the requested output
  // even when the phrase model has never seen the unit.
  const measured = observedRate(c, Relation)
  if (transfer && (!measured || !measured.steps?.some((s) => s.startsWith('show 총량_'))))
    return null
  const observed = measured ?? pooled(c, Relation) ?? summaries(c, Relation)
  if (observed?.decline) return observed
  if (!observed && !c.keys.length) return null
  const open =
    observed ??
    distribute(c) ??
    history(c) ??
    attributes(c, Relation) ??
    projection(c, Relation) ??
    intersection(c) ??
    clockShift(c) ??
    changeRate(c) ??
    buyingPower(c) ??
    activity(c, Relation)
  if (!open && ungroundedTarget(c)) return { decline: true }
  const literals =
    !open &&
    c.facts.length &&
    !c.legacy.some((k) => /^money:/.test(k)) &&
    !c.has('budget', 'mean', 'score') &&
    (c.has('goal')
      ? savings(c)
      : c.has('fee', 'increase') || (c.has('cut') && !c.legacy.some((k) => k.includes('discount')))
        ? priced(c)
        : null)
  const consumption =
    c.has('capacity') && c.has('gap') && c.has('food', 'stock') && /재료|분량|인분/.test(c.raw)
  const batch = open ? null : literals || capacity(c)
  // Keep a learned, fully bound equation when the speaker explicitly
  // describes a calculator. A second inference can rename existing inputs
  // and discard a value edited during an earlier preview.
  if (
    batch &&
    /계산기|입력하면|넣으면/.test(c.raw) &&
    prior?.confidence >= 0.675 &&
    prior.lines?.length &&
    prior.options.equations?.size &&
    prior.options.bindings.size >= c.facts.length &&
    !/운행|차량|몇대/.test(c.raw)
  )
    return null
  if (
    !open &&
    !batch?.given.size &&
    !consumption &&
    compatible(c) &&
    !(batch && /몇대/.test(c.raw))
  )
    return null
  if (
    /포인트|마일리지|보상|스탬프/.test(c.raw) ||
    (c.legacy.includes('capacity') && !c.has('purchase', 'box', 'journey')) ||
    (!open && !batch && c.facts.filter((n) => n.value > 2).length > 1) ||
    (!open && /\d+도/.test(c.raw))
  )
    return null
  if (c.legacy.includes('weighted') || /비례|가중치|빚|대출금|환전|급여세|부가가치세/.test(c.raw))
    return null
  const options = {
    text,
    ko: true,
    numbers: c.facts,
    bindings: new Set(),
    flags: new Set(),
    equations: new Map(),
  }
  // Decisions involving people reuse bounded state transitions already
  // present in the VM. Selection remains independent of the entity noun.
  const balance = open ?? batch ?? (consumption ? arithmetic(c) : null) ?? balances(c)
  const rule = !balance && discrete(c)
  if (rule) {
    if (c.facts.some((n) => n.value > 2 || n.kind === 'money')) return null
    options.flags = new Set(['write', 'name', rule, 'purpose:people'])
    return { lines: collection(options), confidence: 0.87, options }
  }
  const r = balance ?? schedule(c) ?? arithmetic(c) ?? observations(c)
  if (!r) return null
  const outline = r.source()
  const source = compileOutline(outline, r.title)
  if (!source) return null
  const labels = c.keys.map((k) => 'role:' + k)
  options.flags = new Set([
    'purpose:outline',
    ...r.steps.map((s) => 'op:' + s.split(' ')[0]),
    ...labels,
  ])
  options.bindings = r.given
  const confidence = observed ? 0.9 : c.confidence
  return { outline, title: r.title, lines: source.split('\n').slice(1), confidence, options }
}
