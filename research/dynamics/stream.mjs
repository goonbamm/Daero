// Text-prefix replay on development examples only. No ASR or audio clock.
import { createSession } from '../../public/session.js'
import { methods } from './methods.mjs'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const cases = [
  '창고 재고를 수량만큼 입고 출고하고 재고보다 많이 출고하지 못하게 해줘',
  '정원 12명인 강의실 입장 퇴장 버튼을 만들고 정원이 차면 입장을 막아줘',
  '잔액 금액 입금 출금 부족하면 차단하고 이체',
  '스탬프 2개 3개 4개 5개 6개 7개 8개 9개 10개 11개 12개 13개 교환',
]
const m = methods(),
  raw = {}
for (const [k, p] of Object.entries(m)) {
  raw[k] = { prefix: [], final: [] }
  for (const s of cases) console.log(k, s, p.inspect(s).path)
}
for (let t = -1; t < 30; t++)
  for (const [i, s] of cases.entries()) {
    const order = Object.keys(m)
    if ((t + i) % 2) order.reverse()
    for (const k of order) {
      const turn = createSession({ planner: m[k] }).begin()
      const pieces = s.split(' ')
      for (let n = 1; n < pieces.length; n++) {
        const text = pieces.slice(0, n).join(' ')
        const start = performance.now()
        turn.preview(text)
        if (t >= 0) raw[k].prefix.push(performance.now() - start)
      }
      const start = performance.now()
      const r = turn.commit(s)
      if (t >= 0) raw[k].final.push(performance.now() - start)
      assert.deepEqual(r.visible, m[k](s) || [])
    }
  }
const summary = {}
for (const [k, obj] of Object.entries(raw)) {
  summary[k] = {}
  for (const [name, a] of Object.entries(obj)) {
    const b = a.toSorted((x, y) => x - y)
    summary[k][name] = {
      n: b.length,
      p50: b[Math.ceil(0.5 * b.length) - 1],
      p95: b[Math.ceil(0.95 * b.length) - 1],
    }
  }
}
console.log(summary)
writeFileSync(process.argv[2], JSON.stringify({ summary, cases, raw }) + '\n', { flag: 'wx' })
