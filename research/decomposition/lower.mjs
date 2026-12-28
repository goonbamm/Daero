import { createInterface } from 'node:readline'
import { compileGraph } from '../../public/graph.js'
let n = 0
for await (const row of createInterface({ input: process.stdin })) {
  const { graph, count } = JSON.parse(row)
  const source = compileGraph(graph)
  if (!source) throw Error('Invalid training target ' + row)
  console.log(JSON.stringify({ source, count }))
  n += count
}
console.error('Validated', n, 'positive training targets')
