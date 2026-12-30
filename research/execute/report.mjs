// Offline, read-only results viewer. Never executes predicted programs.
import { readFileSync, writeFileSync } from 'node:fs'
const read = (file) => readFileSync(new URL('./results/' + file, import.meta.url), 'utf8')
const lines = (name) =>
  read('blind/' + name + '.jsonl')
    .trim()
    .split('\n')
    .map(JSON.parse)
const data = {
  free: lines('free'),
  records: lines('records'),
  grades: Object.fromEntries(lines('grades').map((x) => [x.id, x])),
  summary: JSON.parse(read('blind/summary.json')),
  speech: JSON.parse(read('speech.json')),
  dev: JSON.parse(read('selection.json')).scores,
  answers: JSON.parse(read('blind/capture.json')).answers,
}
const html = readFileSync(new URL('./report.html', import.meta.url), 'utf8')
writeFileSync(
  process.argv[2],
  html.replace('__RESULTS__', () => JSON.stringify(data).replaceAll('<', '\\u003c'))
)
