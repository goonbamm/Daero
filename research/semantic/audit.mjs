// Inspect only after blind scoring. Compare against archived visible apps.
import assert from 'node:assert/strict'
import { createSemantic } from './planner.mjs'
import { read, lines, save, jsonl } from './blind/common.mjs'
const local = (file) => read(new URL('results/' + file, import.meta.url))
function verdicts(file) {
  return lines(local('free/' + file + '.jsonl'))
    .map((x) => [x.key, x.pass])
    .sort()
}
assert.deepEqual(verdicts('reviews'), verdicts('second'))
const semantic = createSemantic(),
  lexical = createSemantic('lexical')
const output = []
try {
  for (const set of ['free', 'records']) {
    const { answers, referenceDate } = JSON.parse(local(set + '/capture.json'))
    process.env.DAERO_REFERENCE_DATE = referenceDate
    const cases = lines(local(set + '/grades.jsonl'))
    for (const { id, text, semantic: grade } of cases) {
      const row = { set, id, correct: grade.hit }
      for (const [name, p] of Object.entries({ semantic, lexical })) {
        const { specs, ...decision } = p.inspect(text)
        assert.deepEqual(specs ?? [], answers[id][name], id + '/' + name)
        row[name] = decision
      }
      output.push(row)
    }
    const paths = {}
    for (const x of output.filter((r) => r.set === set)) {
      const key = (x.semantic.prediction ? 'encoder ' : 'bypass ') + x.semantic.path
      paths[key] = (paths[key] || 0) + 1
      if (x.correct) console.log('hit', x.id, key)
    }
    console.log(set, paths)
  }
  save(process.argv[2], jsonl(output))
} finally {
  semantic.close()
  lexical.close()
}
