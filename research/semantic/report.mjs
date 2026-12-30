// Offline viewer. All strings are untrusted data, never run captured programs.
import { readFileSync, writeFileSync } from 'node:fs'
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const json = (name) => JSON.parse(read('results/' + name + '.json'))
const lines = (name) =>
  read('results/' + name + '.jsonl')
    .trimEnd()
    .split('\n')
    .map(JSON.parse)
const dict = (xs) => Object.fromEntries(xs.map((x) => [x.id, x]))
const data = {
  free: lines('prompts/free'),
  records: lines('prompts/records'),
  grades: dict([...lines('free/grades'), ...lines('records/grades')]),
  summary: { free: json('free/summary').methods, records: json('records/summary').methods },
  answers: { ...json('free/capture').answers, ...json('records/capture').answers },
  second: Object.fromEntries(lines('free/second').map((x) => [x.key, x.reason])),
  decisions: dict(lines('decisions')),
  schedule: json('schedule'),
  dev: json('regression'),
  speech: json('speech/report'),
}
writeFileSync(
  process.argv[2],
  read('report.html').replace('__RESULTS__', () => JSON.stringify(data).replaceAll('<', '\\u003c'))
)
