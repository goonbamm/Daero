// Copy constants and labels, never source code, from the request. Prediction
// and the independent explicit-clause reading share only these literals.
import { quantities } from '../../public/ground.js'
import { requirements } from '../guard/requirements.mjs'

const countWord = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6 }
export function anchors(text) {
  const plain = text.replace(/\s+/g, '').replace(/(\d),(?=\d{3})/g, '$1')
  const recent = plain.match(
    /(?:최근|마지막|끝에서|최신|막판|직전|맨끝|마지막으로)(\d+|한|두|세|네|다섯|여섯)(?:개|건|번|회|줄|값)/
  )
  const n = recent ? Number(countWord[recent[1]] || recent[1]) : undefined
  const thresholds = [
    ...plain.matchAll(
      /(-?\d+(?:\.\d+)?)(만|천|백)?(?:원|점|분|시간|회|도|개|개비|일|초|명|장|대|미터|센티|리터|kg|km|cm|ml|mm|g|m|°C|℃|쪽|권|잔)?(?:을|를|은|는)?(이상|이하|미만|초과|이내|넘지않|넘[어는으면긴게]|보다(?:더)?(?:적|많|낮|높|작|크)|안되|부터)/gi
    ),
  ]
  const limit =
    thresholds.length === 1
      ? Number(thresholds[0][1]) * ({ 만: 10000, 천: 1000, 백: 100 }[thresholds[0][2]] || 1)
      : undefined
  const old = requirements(text)
  const selected = Array.from(
    text.matchAll(/(?:^|[\s,])([가-힣]{1,10}?)(?:별로|별(?=\s|$)|마다|끼리|\s*단위로|\s*이름)/g),
    (r) => r[1]
  ).filter((x) => !/(?:때|할|경우|건|회|시|분|일|번|원|기록|시간|그날|적을|나올|받을)$/.test(x))
  const key =
    old.groupName ||
    selected.at(-1) ||
    text.match(/각\s*([가-힣]{1,8}?)의\s/)?.[1] ||
    text.match(/(?:^|\s)([가-힣]{1,8}?)(?:이랑|와|과|하고)\s+/)?.[1]
  const flag = old.flag || text.match(/([가-힣]{1,8}?)\s*(?:여부|체크|한 건|한 것|한 경우)/)?.[1]
  const nouns =
    /개당가격|기본요금|판매가격|납부액|도약거리|이동거리|주행거리|연습시간|걸린시간|공부시간|대기시간|소요시간|평점|점수|거리|무게|길이|속도|높이|중량|온도|기온|습도|수치|금액|비용|단가|수량|가격|판매가|개수|장수|인원|매출액|매출|수입|지출|요금|판매량|입고량|출고량|가로|세로|몸무게|지연시간|강수량|수확량|작업량|횟수|걸음수|시간|임금|시급|원가|잔액/g
  const nums = old.operands?.length
    ? old.operands
    : [...new Set(plain.match(nouns) ?? [])].filter((x) => x !== flag && x !== key)
  return { plain, n, old, limit, thresholds, labels: { key, flag, nums: nums.slice(0, 2) } }
}
export function normalizePlan(input) {
  const p = { ...input }
  if (p.mode !== 'record') return p
  if (p.reduce === 'raw' || p.reduce === 'distinct') p.group = 'no'
  if (['raw', 'distinct', 'count'].includes(p.reduce) && p.where === 'any') p.map = 'x'
  if (p.group === 'yes' || p.write === 'upsert' || ['raw', 'distinct'].includes(p.reduce))
    p.key = 'yes'
  return p
}
export function counter(text) {
  const plain = text.replace(/\s/g, '')
  if (
    /달마다|매일초기화|제외|이상|이하|보다큰|마다자동|날짜|자정|하루마다|주마다|초과|미만|누가|평균|기기|초간격|타이머|하루에한번만|음수|단위변환|차감|빼서|단가|배율/.test(
      plain
    )
  )
    return null
  let facts
  try {
    facts = quantities(text).filter((q) => q.unit && q.value > 0)
  } catch {
    return null
  }
  const literal = facts.filter(
    (q) => !(q.value === 1 && /^(?:개|번|회|명|장|잔|컵|권|마리|쪽)$/.test(q.unit))
  )
  if (literal.length > 2) return null
  const gain =
    literal.find((q) => /^[가-힣a-z]{1,5}씩/.test(q.after)) ||
    literal.find((q) => /당\s*$|마다\s*$/.test(q.before))
  const goal = /목표|달성|채우|도달|진행률/.test(plain)
    ? literal.find((q) => q !== gain)
    : undefined
  const step = gain || literal.find((q) => q !== goal)
  if (literal.some((q) => q !== goal && q !== step) || (goal && step && goal.unit !== step.unit))
    return null
  const unit =
    step?.unit ||
    goal?.unit ||
    plain.match(/(?:한|몇|1)(단|바퀴|줄|번|회|개|잔|권|쪽|알|세트|명|걸음|마리|점)/)?.[1] ||
    '회'
  return { mode: 'step', step: step?.value || 1, goal: goal?.value, unit }
}
