import { readFileSync } from 'node:fs'
import { inferGraph } from '../../public/graph.js'
const inputs = process.argv.slice(2).flatMap((path) => JSON.parse(readFileSync(path)))
console.log(
  JSON.stringify(
    inputs.map(({ id, text }) => ({ id, text, ...inferGraph(text) })),
    null,
    2
  )
)
