import { readFileSync } from 'node:fs'
import { features } from './features.mjs'
const cues = {
  '+': /합|더|붙|추가/,
  '-': /빼|차이|남|제외/,
  '*': /곱|마다|당|전체/,
  '/': /나눠|나누|비율|당|퍼센트/,
  '@ceil': /올림|몇/,
  '@floor': /버림|완성/,
  '>': /초과|넘/,
  '>=': /이상|도달/,
  '<': /미만/,
  '<=': /이하/,
  alert: /경고|알림/,
  show: /보여|표시|알려/,
}
for (const line of readFileSync('../forms/pilot.jsonl', 'utf8').trim().split('\n')) {
  const { text, frame, id } = JSON.parse(line),
    { tokens, clauses, numbers } = features(text),
    nodes = []
  function visit([op, v, ...args], parent = -1) {
    const i = nodes.length
    const raw = op.startsWith('#') ? op.slice(1) : v
    const n = numbers.lastIndexOf(raw)
    if (
      (op === 'lit' || op.startsWith('#')) &&
      n >= 0 &&
      (!['0', '1', '100'].includes(raw) ||
        (parent >= 0 && ['>', '>=', '<', '<='].includes(nodes[parent][0])))
    ) {
      op = 'lit'
      v = '$' + n
    }
    const c = clauses.findIndex(
      (s) => (v && s.includes(v)) || (n >= 0 && s.includes(raw)) || cues[op]?.test(s)
    )
    nodes.push([op, args.length, v, parent < 0 ? 0 : i - parent, c])
    for (const a of args) visit(a, i)
  }
  for (const root of frame) visit(root)
  console.log(JSON.stringify({ id, text, tokens, nodes }))
}
