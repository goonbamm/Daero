import { createInterface } from 'node:readline'
import { measure, metrics } from './judge.mjs'

const rows = []
for await (const line of createInterface({ input: process.stdin })) {
  const item = JSON.parse(line)
  const cache = new Map()
  for (const run of item.runs) {
    const row = measure(item, run, item.target, cache)
    if (row.reason === 'target') throw Error('Invalid target in local manifest')
    rows.push({ ...row, positive: item.target !== null })
  }
}
const scores = {}
for (const mode of ['staged', 'direct', 'text']) {
  const group = rows.filter((x) => x.mode === mode)
  scores[mode] = {
    positive: metrics(group.filter((x) => x.positive)),
    outside: metrics(group.filter((x) => !x.positive)),
  }
}
console.log(JSON.stringify(scores, null, 2))
