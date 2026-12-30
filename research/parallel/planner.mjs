import { encode, fields } from '../relations/codec.js'
import { lower } from '../relations/lower.js'
import { blocked } from '../relations/planner.js'
import { createMachine } from '../../public/program.js'
import { createBook } from '../../public/book.js'
import { predict, decodeCandidates, structured } from './network.mjs'
import { synthesize } from './grammar/index.mjs'

const external =
  /사진.{0,12}(?:보고|읽|훑|분석)|여러.{0,4}(?:폰|기기)|각자.{0,3}(?:폰|휴대폰)|(?:카메라|슬랙|카톡|문자|센서|무선태그|블루투스|이메일|스마트폰|위치정보|지피에스|실시간시세|환율조회|불러와|자동연동|백그라운드)/
const record =
  /기록|수치|몇[개번시간일명장권건분]|얼마|계산|마지막|모두|가장|제일|합계|평균|총|적[어을고기]|고쳐|입력|별[로 ]|마다|담아|집계|누적|이상|이하|초과|미만|동[점률]|금액|점수|수량|최[대소]|날짜|시각/
const direct = /타이머|스톱워치|카운트다운|주사위|체크리스트|할일목록|카운터|메모장|추첨|뽑기/
export function accepted(text) {
  return (
    typeof text === 'string' &&
    text.length <= 512 &&
    text.trim().length > 1 &&
    !blocked(text) &&
    !external.test(text.replace(/\s/g, ''))
  )
}
export function signature(slots) {
  return JSON.stringify(slots.map(([op, , ...args]) => [op, ...args]))
}
function agreement(slots, { p, hints }) {
  const ops = slots.map((s) => s[0])
  const schema = ops.filter((x) => fields.has(x))
  const write = ops.find((x) => x === 'upsert' || x === 'append')
  const view = ops.find((x) => ['show', 'list', 'table'].includes(x))
  const parts = schema.map((v, i) => p['field' + i]?.[v] ?? 0)
  let balance = 0,
    n = 0
  for (const [op, prob] of Object.entries(hints.ops)) {
    if (ops.includes(op) || prob > 0.5) {
      balance += ops.includes(op) ? prob : 1 - prob
      n++
    }
  }
  const input = (p.fields[schema.length] ?? 0) + parts.reduce((a, b) => a + b, 0) / parts.length
  return 0.14 * p.write[write] + 0.11 * p.output[view] + 0.08 * input + 0.19 * (n ? balance / n : 1)
}
export function propose(text, mode = 'parallel', limit = 4) {
  if (!accepted(text)) return []
  const net = mode === 'grammar' ? null : predict(text)
  const standalone = mode === 'network' || mode === 'typed'
  if (standalone && net.action !== 'build') return []
  if (!standalone && !record.test(text) && direct.test(text.replace(/\s/g, ''))) return []
  if (mode === 'parallel' && net.p.action.build < 0.16) return []
  if (!standalone && !record.test(text)) return []
  const raw = []
  if (!standalone)
    for (const r of synthesize(text, net?.hints, true)) {
      raw.push({
        ...r,
        origin: 'grammar',
        score: r.score + (net ? 0.55 * agreement(r.slots, net) : 0),
      })
    }
  if (net && mode === 'typed' && net.action === 'build')
    for (const r of structured(text, net)) {
      raw.push({ ...r, origin: 'typed', score: r.score + agreement(r.slots, net) })
    }
  if (net && mode !== 'typed' && net.action === 'build')
    for (const r of decodeCandidates(text, net)) {
      raw.push({
        ...r,
        origin: 'network',
        score: r.score + (standalone ? 1 : 0.45) * agreement(r.slots, net),
      })
    }
  const pool = [],
    seen = new Set()
  for (const candidate of raw.sort((a, b) => b.score - a.score)) {
    const { title, slots } = candidate,
      key = signature(slots)
    if (seen.has(key)) continue
    try {
      const { source } = lower(encode(title, slots))
      createMachine(source)
      seen.add(key)
      pool.push({ ...candidate, source })
      if (pool.length >= Math.min(4, limit)) break
    } catch (e) {
      if (!(e instanceof SyntaxError || e instanceof RangeError)) throw e
    }
  }
  return pool
}
export function createParallel(mode = 'parallel') {
  const fallback = createBook({})
  const plan = (text, base = []) => {
    const [top] = propose(text, mode, 1)
    if (top) return [{ type: 'program', source: top.source }]
    if (
      mode !== 'network' &&
      mode !== 'typed' &&
      accepted(text) &&
      (!record.test(text) || direct.test(text.replace(/\s/g, '')))
    )
      return fallback.planner(text, base)
    return null
  }
  // Stabilize speech partials. A final transcript always goes through plan().
  plan.guard = (text) =>
    /(?:줘|줘요|싶어|싶어요|알려|볼래|보여|얼마야|만들어|할래|할까|되나|몇개야|몇명이야|해줘|계산해|궁금해|알고싶다)[.?!]*$/.test(
      text.replace(/\s/g, '')
    )
  return plan
}
