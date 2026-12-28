// Diagnostic only. Completely bypass the pre-existing language planner.
import { tinyPlan, decode } from '../../public/tiny.js'
import fs from 'node:fs'
const p = (name) => new URL(name, import.meta.url)
const rows = JSON.parse(fs.readFileSync(p('goals.json'))).map(({ text }, i) => {
  const raw = decode(text)
  const source = tinyPlan(text)?.[0].source
  return { i: i + 1, confidence: raw?.confidence ?? null, source: source ?? null }
})
console.log(rows.map((r) => [r.i, r.source?.split('\n')[0], r.confidence?.toFixed(2)]))
fs.writeFileSync(p('alone.json'), JSON.stringify(rows, null, 2) + '\n', { flag: 'wx' })
