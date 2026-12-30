// Generate a self-contained, offline inspector. Render all captured strings as text.
import { readFileSync, writeFileSync } from 'node:fs'
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const lines = (name) =>
  read('./results/' + name + '.jsonl')
    .trim()
    .split('\n')
    .map(JSON.parse)
const logs = lines('decisions')
const data = { summary: {} }
for (const name of ['free', 'state']) {
  data.summary[name] = JSON.parse(read('./results/' + name + '/summary.json'))
  const { answers } = JSON.parse(read('./results/' + name + '/capture.json'))
  const gold = new Map(lines('prompts/' + name).map(r=>[r.id,r]))
  data[name] = lines(name + '/grades').map((row) => ({
    ...row,
    log: logs.find((x) => x.id === row.id && x.set === name),
    gold: gold.get(row.id),
    apps: answers[row.id],
  }))
}
const html = read('report.html').replace('/*DATA*/', () =>
  JSON.stringify(data).replaceAll('<', '\\u003c')
)
writeFileSync(process.argv[2], html)
