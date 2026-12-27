// Offline research only. Keep the original behavioral checks for everyday,
// then reject plausible numbers that stand for the wrong quantities.
import { surface } from '../goals/drive.js'
import { checkOpen } from '../goals/open.js'
const original = (goal) => checkOpen(goal, null, surface)

const roles = {
  perimeterCost: [[/가로|폭/, /세로|높이/, /미터|길이|단가|m당/], /금액|가격|비용|원/],
  drainRound: [[/지름/, /높이|깊이/, /유량|시간당|분당/], /시간|분/],
  floorRatio: [
    [/전체|총|보유|재고|남은|사용가능/, /당|한벌|하나|개별/],
    /벌|개수|수량|생산량|최대/,
  ],
  payback: [[/구매|구입|초기|투자|취득/, /월|매달|대여|임대/], /개월|달|월수/],
  approach: [[/거리|간격/, /속|시속/, /속|시속/], /시간|분/],
  cutout: [[/가로|폭/, /세로|높이/, /가로|폭/, /세로|높이/], /넓이|면적/],
  original: [
    [/할인율|할인률|퍼센트|%/, /세일|할인가|할인후|판매가|지불/],
    /원가|정가|원래|할인전|원금/,
  ],
  returnSpeed: [[/속|시속/, /속|시속/], /평균.*속|속.*평균/],
}
const compact = (s) => s.replace(/[\s_·]/g, '').normalize()
function* match(rules, fields, used = []) {
  if (!rules.length) {
    yield used
    return
  }
  const [rule, ...rest] = rules
  for (const field of fields)
    if (!used.includes(field) && rule.test(compact(field.ariaLabel)))
      yield* match(rest, fields, [...used, field])
}

// The held-out contracts bind inputs by label, not position. Check three
// different input vectors on one visible output of the same mounted app.
function judge(goal) {
  const root = document.querySelector('#surface .program')
  const visible = (el) => el.checkVisibility() && !!el.getClientRects().length
  const inputs = Array.from(root.querySelectorAll('.pg-input input[type=number]:enabled')).filter(
    visible
  )
  const out = Array.from(root.querySelectorAll('.pg-value output')).filter(visible)
  const blind = !!goal.vectors
  const checks = blind
    ? [goal.inputs.map((s) => new RegExp(s, 'i')), new RegExp(goal.output, 'i')]
    : roles[goal.test]
  const observation = { in: inputs.map((el) => el.ariaLabel), out: out.map((el) => el.ariaLabel) }
  window.study.probes ??= []
  window.study.probes.push(observation)
  if (!checks) return original(goal)
  const [rules, result] = checks
  const outputs = out.filter((el) => result.test(compact(el.ariaLabel)))
  if (!outputs.length || inputs.length > 6) return false
  for (const order of match(rules, inputs)) {
    if (!blind) return original(goal)
    if (order.length !== inputs.length) return false
    let candidates = outputs.slice()
    const readings = []
    for (const vector of goal.vectors) {
      for (const [i, field] of order.entries()) {
        field.value = String(vector[i])
        field.dispatchEvent(new Event('input', { bubbles: true }))
        if (field.getAttribute('aria-invalid') === 'true' || field.valueAsNumber !== vector[i])
          return false
      }
      const expected = vector.at(-1)
      const read = (el) => (el.value.trim() ? Number(el.value.replaceAll(',', '')) : NaN)
      readings.push(outputs.map(read))
      candidates = candidates.filter(
        (el) =>
          Number.isFinite(read(el)) &&
          Math.abs(read(el) - expected) < Math.max(0.006, Math.abs(expected) * 0.002)
      )
    }
    Object.assign(observation, {
      order: order.map((el) => el.ariaLabel),
      outputs: outputs.map((el) => el.ariaLabel),
      readings,
    })
    if (candidates.length) return true
  }
  return false
}
window.testField = judge
