// The classifier supplies an operation, never program source. Bind literal
// values from the request and reuse the local, schema-checked widgets.
import { quantities } from '../../public/ground.js'
import { dayNumber } from '../../public/expr.js'
import { valid } from '../../public/schema.js'
import { interactive } from '../execute/interactive.mjs'

const app = (...lines) => [{ type: 'program', source: lines.join('\n') }]

function budget(s, amounts) {
  if (
    /수입|입금|환불|카테고리|항목별|분류별|일별|날짜|평균|저축|수량|단가|차단|막아|못하게|이월|남은기간|하루에|하루당|분배/.test(
      s
    )
  )
    return null
  // Only bind a second amount when the language identifies a past expense.
  const money = amounts.map((q) => q.value)
  if (money.length > 2 || (money.length === 2 && !/썼|사용했|지출했|쓴돈|이미/.test(s))) return null
  const expenseFirst = /^\s*원(?:을)?\s*(?:썼|지출했|사용했)/.test(amounts[0]?.after ?? '')
  if (expenseFirst && money.length === 1) return null
  const [limit = 0, spent = 0] = expenseFirst ? money.reverse() : money
  return app(
    'app 남은 예산',
    'num 예산_원 = ' + limit,
    'state 내역 = ' + JSON.stringify(spent ? [['기존 지출', spent]] : []),
    'text 항목 = ""',
    'num 지출_원 = 0',
    'let 가능 = 예산_원>=0 && floor(예산_원)==예산_원',
    'let 금액확인 = 지출_원>0 && floor(지출_원)==지출_원 && 지출_원<=1000000000',
    'button 지출 추가 if 가능 && 금액확인 && len(내역)<100 && len(항목)<=80 => 내역=append(내역,[trim(항목),지출_원]); 항목=""; 지출_원=0',
    'let 지출 = sum(map(내역,it[1]))',
    'let 잔액 = 예산_원-지출',
    'show 총 지출 · 원 = 지출',
    'show 남은 예산 · 원 = 가능 ? max(0,잔액) : "—"',
    'meter 예산 사용률 = 가능 && 예산_원>0 ? 지출/예산_원 : 0',
    'alert 가능 && 잔액<0 => "예산 초과 · "+abs(잔액)+"원"',
    'alert !가능 => "예산을 0원 이상 정수로 입력하세요"',
    'alert 지출_원!=0 && !금액확인 => "지출은 1원부터 10억원까지 정수로 입력하세요"',
    'alert len(항목)>80 => "항목은 80자까지 입력하세요"',
    'alert len(내역)>=100 => "지출은 100건까지 입력할 수 있어요"',
    'list 지출 내역 · 눌러서 삭제 = map(내역,it[0]+" · "+it[1]+"원") => 내역=remove(내역,i)'
  )
}

const units = new Map([
  ['g', ['g', 1]],
  ['그램', ['g', 1]],
  ['kg', ['g', 1000]],
  ['킬로그램', ['g', 1000]],
  ['ml', ['ml', 1]],
  ['밀리리터', ['ml', 1]],
  ['리터', ['ml', 1000]],
  ['l', ['ml', 1000]],
  ...['개', '장', '병', '캔', '팩', '봉지', '권'].map((unit) => [unit, [unit, 1]]),
])
function unitPrice(s, facts, money) {
  if (/배송|쿠폰|추가|증정|할인|세금|세상품|세제품|세가지|3가지|\d+\+\d+/.test(s)) return null
  const sizes = facts.filter((q) => q.kind === 'quantity' && units.has(q.unit))
  if (money.length && (money.length !== 2 || sizes.length !== 2)) return null
  if (sizes.length > 2 || sizes.some((q) => !q.value)) return null
  const pair = sizes.length === 2 ? sizes : []
  const basis = pair.length
    ? units.get(pair[0].unit)[0]
    : /그램당|g당/.test(s)
      ? 'g'
      : /ml당|밀리리터당/.test(s)
        ? 'ml'
        : /개당|낱개/.test(s)
          ? '개'
          : '수량'
  if (pair.some((q) => units.get(q.unit)[0] !== basis)) return null
  const count = pair.map((q) => q.value * units.get(q.unit)[1])
  return app(
    'app 단가 비교',
    'section 두 상품의 수량을 같은 단위로 입력하세요',
    'num A_가격_원 = ' + (money[0] ?? 0),
    'num A_' + basis + ' = ' + (count[0] ?? 0),
    'num B_가격_원 = ' + (money[1] ?? 0),
    'num B_' + basis + ' = ' + (count[1] ?? 0),
    'let 수량A = A_' + basis,
    'let 수량B = B_' + basis,
    'let 가능 = A_가격_원>=0 && B_가격_원>=0 && 수량A>0 && 수량B>0',
    'let 단가A = 가능 ? A_가격_원/수량A : 0',
    'let 단가B = 가능 ? B_가격_원/수량B : 0',
    'show A 단가 · 원 = 가능 ? round(단가A,4) : "—"',
    'show B 단가 · 원 = 가능 ? round(단가B,4) : "—"',
    'show 더 저렴한 상품 = 가능 ? (단가A==단가B ? "같은 단가" : (단가A<단가B ? "A" : "B")) : "—"',
    'show 단가 차이 · 원 = 가능 ? round(abs(단가A-단가B),4) : "—"',
    'alert !가능 => "가격은 0 이상, 수량은 0보다 크게 입력하세요"'
  )
}

function dates(s) {
  if (/주말|평일|영업일|공휴일|개월|주차|며칠뒤|일후|요일/.test(s)) return null
  const values = []
  const rest = s.replace(/(\d{4})[-.년/](\d{1,2})[-.월/](\d{1,2})일?/g, (_, year, month, day) => {
    const iso = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-')
    dayNumber(iso)
    values.push(iso)
    return ''
  })
  if (/\d/.test(rest) || values.length > 2) return null
  // The VM has no clock. Take a single editable local calendar snapshot.
  const now = new Date(
    process.env.DAERO_REFERENCE_DATE ? process.env.DAERO_REFERENCE_DATE + 'T12:00:00' : Date.now()
  )
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((v) => String(v).padStart(2, '0'))
    .join('-')
  const elapsed = /지났|경과|오늘까지/.test(s)
  const initial =
    values.length === 2
      ? values
      : elapsed
        ? [values[0] ?? '', today]
        : [/오늘|남았|남은|디데이|d-day/.test(s) ? today : '', values[0] ?? '']
  return app(
    'app 날짜 차이',
    'date 시작일 = ' + JSON.stringify(initial[0]),
    'date 종료일 = ' + JSON.stringify(initial[1]),
    'check 시작일_포함 = ' + /시작일?(?:도|을)?포함|양끝포함|첫날포함/.test(s),
    'let 가능 = 시작일!="" && 종료일!=""',
    'let 차이 = 가능 ? dayNumber(종료일)-dayNumber(시작일) : 0',
    'show 일수 = 가능 ? 차이+(시작일_포함?(차이<0?-1:1):0) : "—"'
  )
}

// Existing builders are private to interactive(). Pin both the operation and
// the acceptable result: a conflicting route must never silently win.
const widgets = {
  'act.tasks': ['체크리스트', '할 일'],
  'act.attendance': ['출석부', '출석부'],
  'act.draw': ['무작위 추첨', '무작위 추첨', '주사위', '숫자 추첨'],
  'act.teams': ['무작위 팀 편성', '무작위 팀 편성'],
  'act.votes': ['투표', '투표'],
  'act.queue': ['대기열', '대기 순서'],
  'act.roster': ['명단 등록', '명단'],
  'act.score': ['점수판', '점수판'],
  'act.progress': ['카운터', '목표 진행도', '횟수 카운터'],
  'act.timer': ['타이머', 'timer'],
  'act.discount': ['할인 계산기', '할인 계산기'],
  'act.words': ['글자 수', '글자 수'],
}

function build(label, text) {
  const s = text.toLowerCase().replace(/\s/g, '')
  if (
    /익명|인증|메일|연락처|전화번호|비밀번호|로그인|공유|온라인|동기화|알림|알람|문자발송|전송|엑셀|내보내|다운로드|저장해뒀|다시열|실시간연동|자동으로매|반복|매주|월별|주별|날짜별|그래프|차트|말고|하지마|필요없|달러|유로|엔화|[$€£]|마이너스/.test(
      s
    )
  )
    return null
  if (label === 'act.dates') return dates(s)
  if (/-\s*\d/.test(s) && !(label === 'act.draw' && /\d-\d/.test(s))) return null
  text = text.replace(/(\d+)\s*프로/g, '$1퍼센트')
  const facts = quantities(text)
  const amounts = facts.filter((q) => q.kind === 'money')
  const money = amounts.map((q) => q.value)
  if (money.some((v) => !Number.isInteger(v))) return null
  if (label === 'act.budget')
    return facts.some((q) => q.kind === 'percent') ? null : budget(s, amounts)
  if (label === 'act.unitprice') return unitPrice(s, facts, money)
  if (label === 'act.split') {
    if (
      /제외|비율|추가|할인|각각|차등|다르게|가중|선결제|낸사람|송금|항목별|목록|입력할때마다/.test(
        s
      ) ||
      money.length > 1 ||
      facts.some((q) => q.kind === 'percent')
    )
      return null
    const people = facts.filter((q) => q.kind === 'people').map((q) => q.value)
    const native = ['둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열']
    const group = s.match(/(둘|셋|넷|다섯|여섯|일곱|여덟|아홉|열)이(?:서|나눠|내|부담|먹)/)
    if (group) people.push(native.indexOf(group[1]) + 2)
    if (people.length > 1) return null
    return [{ type: 'split', amount: money[0] ?? 0, people: people[0] ?? 2 }]
  }
  if (!Object.hasOwn(widgets, label)) return null
  if (
    label === 'act.discount' &&
    (money.length > 1 ||
      facts.filter((q) => q.kind === 'percent').length > 1 ||
      /쿠폰|배송|부가세|세금|포인트|할부|원깎/.test(s))
  )
    return null
  if (label === 'act.votes' && /중복|취소|한번|제한|한사람당|1인당/.test(s)) return null
  if (label === 'act.roster') text = text.replace(/명인(?=\s)/g, '명')
  if (label === 'act.teams') {
    if (/실력|성별|남녀|가중치|같은팀|다른팀/.test(s)) return null
    text = text.replace(/(\d+)\s*개\s*(팀|조|모둠)/g, '$1팀').replace(/(\d+)\s*편/g, '$1팀')
  }
  if (label === 'act.draw')
    text = text.replace(/번호/g, '숫자').replace(/(\d+)\s*부터\s*(\d+)/g, '$1부터$2')
  if (label === 'act.timer' && !facts.some((q) => q.kind === 'duration')) {
    if (!/뽀모도로/.test(s) || /\d/.test(s)) return null
    text += ' 25분 집중 5분 휴식'
  }
  if (label === 'act.timer') text = text.replace(/(쉬는|휴식|휴게)\s*시간/g, '휴식')
  if (label === 'act.tasks')
    text = text.replace(/(,\s*[가-힣]+?)(?:으로|로)(?=\s*(?:체크|할 일|목록))/g, '$1')
  if (label === 'act.words') {
    if (/바이트|이모지|형태소|줄수|영단어|한글만|알파벳|특수문자|제한|이상|초과/.test(s))
      return null
    text = ''
  }
  const [intent, ...allowed] = widgets[label]
  let cue = intent
  if (label === 'act.progress') {
    if (/진행률|달성률|진도|목표/.test(s) && !/누르|누를|눌|버튼|클릭|카운터|카운트|씩/.test(s))
      cue = '목표 진행률'
    text = text.replace(/(잔|컵|장|개|권|쪽|번|회)\s*(?=(?:마실|할|먹을|읽을)\s*때마다)/g, '$1씩 ')
  }
  // The shared step recognizer checks for 씩 immediately after a quantity.
  if (label === 'act.progress' || label === 'act.teams')
    text = text.replace(
      /([0-9한두세네섯곱덟홉열십백천만])\s+(?=(?:잔|컵|장|개|권|쪽|번|회|명|걸음|점)씩)/g,
      '$1'
    )
  const specs = interactive(cue + ' ' + text)
  const item = specs?.[0]
  const key = item?.type === 'program' ? item.source.split('\n', 1)[0].slice(4) : item?.type
  return allowed.includes(key) ? specs : null
}

export function action(label, text) {
  if (
    typeof label !== 'string' ||
    typeof text !== 'string' ||
    text.length > 960 ||
    !/[가-힣]/.test(text) ||
    /[\u0000-\u001f<>{};=]/.test(text)
  )
    return null
  try {
    const specs = build(label, text.trim().normalize('NFC'))
    return valid(specs) ? specs : null
  } catch {
    return null
  }
}
