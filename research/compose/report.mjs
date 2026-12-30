// Offline report. Keep the review data inert, including generated program strings.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const json = (name) => JSON.parse(read('results/' + name + '.json'))
const lines = (name) =>
  read('results/' + name + '.jsonl')
    .trimEnd()
    .split('\n')
    .map(JSON.parse)
const dict = (xs) => Object.fromEntries(xs.map((x) => [x.id, x]))
const data = {
  grades: {},
  answers: {},
  summary: {},
  second: Object.fromEntries(lines('free/second').map((x) => [x.key, x.reason])),
  decisions: dict(lines('decisions')),
  dev: json('regression'),
  speech: json('speech/report'),
}
for (const set of ['free', 'records']) {
  data[set] = lines('prompts/' + set)
  data.summary[set] = json(set + '/summary')
  Object.assign(data.grades, dict(lines(set + '/grades')))
  Object.assign(data.answers, json(set + '/capture').answers)
  assert.equal(data[set].length, data.summary[set].n)
  for (const { id, text } of data[set]) {
    const x = data.grades[id]
    assert.equal(text, x.text)
    assert.equal(data.decisions[id].set, set)
    for (const key of ['release', 'guard', 'semantic', 'unchecked', 'compose']) {
      assert.equal(x[key].offered, data.answers[id][key].length > 0)
      if (set === 'free' && x[key].offered) assert(data.second[x[key].key])
    }
  }
}
assert(process.argv[2], 'Pass the path for the generated HTML report')
writeFileSync(
  process.argv[2],
  read('report.html').replace('__RESULTS__', () => JSON.stringify(data).replaceAll('<', '\\u003c'))
)
