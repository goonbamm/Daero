// Infer money-valued terms before deciding whether the question asks for a
// total, the amount owed by one person, or a remaining balance. The noun
// of a charge carries its role even if the recognizer revises the verb.
const chargeNames = [
  '예산',
  '생활비',
  '용돈',
  '잔액',
  '월급',
  '급여',
  '매출',
  '수입',
  '수익금',
  '지원금',
  '보조금',
  '교통비',
  '식비',
  '식사비',
  '밥값',
  '음식값',
  '커피값',
  '점심값',
  '저녁값',
  '음료값',
  '간식비',
  '버스비',
  '버스요금',
  '지하철요금',
  '택시비',
  '택시요금',
  '기차표',
  '기름값',
  '주유비',
  '통행료',
  '주차비',
  '주차요금',
  '관리비',
  '전기료',
  '전기세',
  '가스요금',
  '수도세',
  '전기요금',
  '가스비',
  '수도요금',
  '통신비',
  '보험료',
  '임대료',
  '월세',
  '공과금',
  '입장료',
  '관람료',
  '참가비',
  '등록비',
  '대여료',
  '수강료',
  '숙박비',
  '숙박료',
  '항공료',
  '렌트비',
  '회비',
  '기본료',
  '기본요금',
  '추가요금',
  '이용료',
  '사용료',
  '가입비',
  '설치비',
  '준비비',
  '재료비',
  '포장비',
  '대관료',
  '인건비',
  '배송비',
  '배달비',
  '택배비',
  '운송비',
  '물건값',
  '상품값',
  '구입비',
  '표값',
  '티켓값',
  '정가',
  '원가',
  '판매가',
  '단가',
  '쿠폰금액',
  '할인액',
  '적립금',
  '포인트',
  '결제금액',
  '판매금액',
  '주문금액',
  '상품가격',
  '구매금액',
  '총비용',
  '총액',
]
const charge = new RegExp(chargeNames.sort((a, b) => b.length - a.length).join('|'), 'g')
const funds = /^(?:예산|생활비|용돈|잔액|월급|급여|매출|수입|수익금|지원금|보조금)$/
const reduction = /쿠폰금액|포인트|적립금|할인액/
const units = {
  일수: '하루',
  이용_횟수: '회당',
  인원: '인당',
  수량: '개당',
  개월수: '월',
  이용_시간: '시간당',
  이용_분: '분당',
  주수: '주당',
  숙박_일수: '박당',
}
const frequency = [
  [/하루|매일|일일|일당|하룻밤|박당|일마다|날마다/, '일수'],
  [/회당|한번에|번당|건당|때마다|탈때|이용할때|타는데/, '이용_횟수'],
  [/명당|사람당|인당|한사람에|한명에/, '인원'],
  [/개당|장당|권당|한장에|단가/, '수량'],
  [/매월|매달|한달|월마다|월정/, '개월수'],
  [/시간당|한시간에/, '이용_시간'],
  [/분당/, '이용_분'],
  [/매주|일주일에|한주에/, '주수'],
]
const repetition =
  /일수|동안|일간|박수|숙박일|며칠|여러날|총며칠|번|횟수|건수|사람수|회원수|인원|몇명|개수|갯수|수량|장수|개월|기간|몇달|몇주|몇시간|이용시간|주수|출근일|통근일|왕복/
const once = /가입비|기본료|기본요금|등록비|설치비|배송비|배달비|택배비|운송비|준비비/
export function components(s, b) {
  if (
    !/얼마|총|다합|합쳐|합치|모두|남[아을는지았]|실제|필요한돈|비용|정산/.test(s) ||
    /기록|할인(?!액)|[률율]|퍼센트|비교|최소|최대|수수료|세금|더싼|더저렴|저렴한|싼쪽|어느|환전|이자|영수증|대출|연체|월급날|복리|무료|누진|초과|따로|모으|저축|언제|절약률/.test(
      s
    )
  )
    return null
  const split = /나누|나눠|각자|얼마씩|한명당얼마|한사람당얼마|인당얼마|더치페이|똑같이내/.test(s)
  const parts = [...new Set(s.match(charge) ?? [])]
  if (
    parts.length > 1 &&
    /총액|총비용|결제금액/.test(parts.at(-1)) &&
    !/에서|기준|빼면/.test(s.slice(s.lastIndexOf(parts.at(-1))))
  )
    parts.pop()
  if (
    !parts.length ||
    parts.length > 4 ||
    /할부|이미|세후|세전|차이|아끼|저축|몇개살|몇장살|걸릴까|원래|충전|부족|모자라/.test(s)
  )
    return null
  const base = parts.filter((x) => funds.test(x))
  const balance =
    base.length && /남[아을는지았]|나머지|잔액|빼고|제외|쓰고나|모자|부족|떼고|수익|순이익/.test(s)
  if ((base.length && !balance) || (balance && base.length === parts.length)) return null
  const rates = frequency.filter(([p, k]) => p.test(s) && (!split || k !== '인원'))
  if (rates.length > 1) return null
  let span = rates[0]?.[1]
  if (!span && /출근일|통근일|이용일수|며칠간|일수|며칠동안/.test(s)) span = '일수'
  if (!span && /숙박비|숙박료/.test(s) && /며칠|박수|몇박/.test(s)) span = '숙박_일수'
  if (!span && /이용횟수|탈횟수|가는횟수|총횟수/.test(s)) span = '이용_횟수'
  if (!span && !split && /인원|사람수|회원수|몇명/.test(s)) span = '인원'
  if (!span && /장수|수량|개수|갯수/.test(s)) span = '수량'
  if (!span && /개월|몇달/.test(s)) span = '개월수'
  if (span && !repetition.test(s) && !/다합|총|여러|전체|모두/.test(s)) span = null
  if (!span && !split && parts.length < 2) return null
  const multiplier = span ? (/시간|분/.test(span) ? b.input(span, 3) : b.count(span, 3)) : null
  const income = [],
    costs = [],
    credits = []
  const round = /왕복|오가는|오갈때|갈때랑올때/.test(s) && !/왕복요금|왕복비용|왕복가격/.test(s)
  const travel = /버스|기차|지하철|교통비|택시|통행료/
  let used = false
  for (const p of parts) {
    if (funds.test(p)) {
      income.push(b.won(p, 50000))
      continue
    }
    if (reduction.test(p)) {
      credits.push(b.won(p, 1000))
      continue
    }
    const repeated = multiplier && !once.test(p)
    let amount = b.won((repeated ? units[span] + '_' : '') + p)
    if (round && travel.test(p)) amount += '*2'
    if (repeated) {
      amount += '*' + multiplier
      used = true
    }
    costs.push(amount)
  }
  if (!costs.length || (multiplier && !used)) return null
  let total = costs.join('+')
  if (credits.length) {
    b.guards.add('(' + total + ')>=(' + credits.join('+') + ')')
    total += '-(' + credits.join('+') + ')'
  }
  if (balance) total = income.join('+') + '-(' + total + ')'
  if (split) total = '(' + total + ')/' + b.count('인원', 4, '>0')
  const title = balance ? '남은 금액' : split ? '부담 금액' : '총 비용'
  const note =
    (balance ? '가용 금액에서 비용 차감' : '표시된 비용 합산') +
    (split ? ' · 균등 분담' : '') +
    (round ? ' · 교통비는 편도 금액으로 입력' : '')
  return b.result('charges', split ? '한 명당 ' + title : title, total, note)
}
