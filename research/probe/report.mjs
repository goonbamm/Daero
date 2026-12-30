// node research/probe/report.mjs /path/to/Daero-CPU.html
// Read only archived data. Never import a model or execute the generated apps.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const [destination] = process.argv.slice(2)
assert(destination && process.argv.length === 3, 'Pass one output file')
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const json = (path) => JSON.parse(read('results/' + path + '.json'))
const lines = (path) =>
  read('results/' + path + '.jsonl')
    .trimEnd()
    .split('\n')
    .map(JSON.parse)
function index(rows, key = 'id') {
  const dict = Object.fromEntries(rows.map((row) => [row[key], row]))
  assert.equal(rows.length, Object.keys(dict).length, 'Duplicate ' + key)
  return dict
}
const methods = ['guard', 'compose', 'single', 'direct', 'probe']
const reviews = Object.fromEntries(
  ['first', 'second', 'reviews'].map((file) => [file, index(lines('free/' + file), 'key')])
)
const data = {
  reviews,
  order: json('order'),
  summary: {},
  grades: {},
  answers: {},
  decisions: index(lines('decisions')),
  training: json('training'),
  regression: json('regression'),
}
for (const set of ['free', 'records', 'pairs']) {
  const prompts = lines('prompts/' + set)
  const summary = json(set + '/summary')
  const capture = read('results/' + set + '/capture.json')
  assert.equal(createHash('sha256').update(capture).digest('hex'), summary.sha256.capture)
  const { answers } = JSON.parse(capture)
  const grades = index(lines(set + '/grades'))
  assert.equal(prompts.length, summary.n)
  assert.equal(Object.keys(grades).length, prompts.length)
  for (const { id, text } of prompts) {
    assert(!Object.hasOwn(data.grades, id))
    assert.equal(grades[id].text, text)
    assert.equal(data.decisions[id].set, set)
    for (const method of methods) {
      const g = grades[id][method]
      assert.equal(g.offered, answers[id][method].length > 0)
      assert.equal(g.ms.n, summary.trials)
      if (set === 'free' && g.offered) {
        for (const source of Object.values(reviews)) assert(source[g.key]?.reason)
        assert.equal(reviews.reviews[g.key].pass, g.hit)
      }
    }
  }
  for (const method of methods) {
    const all = Object.values(grades).map((g) => g[method])
    assert.equal(all.filter((x) => x.hit).length, summary.methods[method].hit)
    assert.equal(all.filter((x) => x.offered).length, summary.methods[method].offered)
    if (set !== 'free') {
      const audit = data.order[set].methods[method]
      assert.equal(data.order[set].sha256.capture, summary.sha256.capture)
      assert.equal(audit.hit, summary.methods[method].hit)
      assert.equal(audit.ordered, audit.hit - audit.lostIds.length)
      for (const id of audit.lostIds) assert(grades[id][method].hit)
    }
    if (set === 'pairs') {
      const { groups, methods: familyScores } = summary.families
      assert.equal(groups.length * 3, prompts.length)
      for (const { family, ids, hits } of groups) {
        assert.deepEqual(
          ids,
          prompts.filter((x) => x.family === family).map((x) => x.id)
        )
        assert.equal(ids.length, 3)
        assert.equal(hits[method], ids.filter((id) => grades[id][method].hit).length)
      }
      assert.equal(groups.filter((g) => g.hits[method] === 3).length, familyScores[method].hit)
    }
  }
  Object.assign(data.grades, grades)
  Object.assign(data.answers, answers)
  data[set] = prompts
  data.summary[set] = summary
}
assert.equal(Object.keys(data.decisions).length, Object.keys(data.grades).length)
// Keep the JSON inert and escape every potential script terminator.
const template = read('report.html')
assert.equal(template.split('__RESULTS__').length, 2)
const html = template.replace('__RESULTS__', () => JSON.stringify(data).replaceAll('<', '\\u003c'))
writeFileSync(destination, html)
console.log('Built', destination, Buffer.byteLength(html), 'bytes')
