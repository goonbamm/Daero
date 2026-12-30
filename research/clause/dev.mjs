import { predict, encode } from './predict.mjs'
import { features } from './features.mjs'
import parity from './parity.json' with { type: 'json' }
import { build } from '../compact/compiler.mjs'
import { readFileSync } from 'node:fs'
const rows = readFileSync('../forms/pilot.jsonl', 'utf8').trim().split('\n').map(JSON.parse)
let diff = [0, 0, 0, 0]
let sparseDiff = 0
for (const [text, ys] of parity) {
  const rs = encode(features(text).tokens)(0, 313)
  rs.forEach((r, i) => {
    const best = (v) => v.indexOf(Math.max(...v))
    const scores = r.value()
    const winner = best(scores)
    if (Math.abs(scores[winner] - r.score(winner)) > 1e-7) sparseDiff++
    ;[best(r.op), best(r.link), r.clause, winner].forEach((y, k) => (diff[k] += y !== ys[k][i]))
  })
}
console.log('parity differences', diff)
if (sparseDiff || diff.some(Boolean)) throw Error('JS parity mismatch')
let ok = 0
for (let i = 196; i < 616; i += 30) {
  const { src } = predict(rows[i].text)
  try {
    build(src)
    if (src) ok++
  } catch {}
  console.log(i, src.split('\n').slice(-3).join(' '))
}
console.log('built', ok)
for (const text of [
  '책 단가에 권수를 곱하고 제본비를 한 번 더해 줘. 83400원 초과면 경고해 줘.',
  '식비와 대관비를 합쳐 지원금을 빼고 인원수로 나눠 줘. 19500원 이상이면 경고해 줘.',
  '최고 온도와 최저 온도의 차이를 절댓값으로 구해 줘. 13도 초과일 때 경고해 줘.',
]) {
  console.log(text, predict(text).src)
}
