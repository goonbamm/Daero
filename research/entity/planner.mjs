import { createDynamics } from '../dynamics/planner.mjs'
import { accepted } from '../parallel/planner.mjs'
import { compile } from './machine.mjs'
import char from './char.json' with { type: 'json' }

export function lexical(text) {
  const s = text.toLowerCase().replace(/[^가-힣a-z0-9]/g, '')
  const scores = new Float64Array(char.labels.length),
    seen = new Set()
  let norm = 0
  for (const [n, w] of [
    [1, 0.38],
    [2, 1],
    [3, 0.7],
  ])
    for (let i = 0; i + n <= s.length; i++) {
      const k = s.slice(i, i + n)
      if (seen.has(k) || !Object.hasOwn(char.w, k)) continue
      seen.add(k)
      norm += w * w
      for (let j = 0; j < scores.length; j++) scores[j] += w * char.w[k][j]
    }
  return {
    top: char.labels
      .map((x, i) => [x, scores[i] / Math.sqrt(norm || 1)])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4),
  }
}
const numeric =
  /시각|몇시|자정|최신|제일최근|몇개|몇명|얼마|최고로|평균|최대|최소|합계|수량|금액|계산|총액|누적|잔액|점수|가격|그래프|비율|몇번|횟수|출석률|수익|매출|거리|정원|점유율|타이머|랜덤|무작위|세금|날짜|입장료/
export function route(text) {
  if (!accepted(text) || text.length > 256) return false
  const s = text.replace(/\s/g, '')
  if (numeric.test(s)) return false
  return /접수|상태|단계|차례|과정|흐름|대여|반납|대출|빌리|빌려|돌려받|돌려주|수리|고장|파손|훼손|승인|신청|검토|반려|제출|거절|허가|통과|검수|수정요청|반송|확정|예약|취소|예약금|계약금|수령|주문|제작|결제|픽업|출고|입금|진행|작업|완료|체크|끝나|끝난|마친|사용중|수거|수거대기|사용시작|작동|기기|세탁|퇴장|입장|퇴실|입실|출근|퇴근|등원|하원|출석|참석|체크인|체크아웃/.test(
    s
  )
}
export function makePlanner(predict) {
  const old = createDynamics()
  function inspect(text, base = []) {
    let prediction
    if (route(text)) {
      prediction = predict(text)
      const [[label, score], [, next]] = prediction.top
      if (!prediction.truncated && label !== 'other' && score >= 0.15 && score - next >= 0.035)
        return { path: 'entity', label, prediction, specs: compile(label) }
    }
    return { path: 'dynamics', prediction, specs: old(text, base) }
  }
  const p = (t, b) => inspect(t, b).specs
  p.inspect = inspect
  p.guard = old.guard
  p.close = () => predict.close?.()
  return p
}
