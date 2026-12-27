import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { evidenceIssue, screenIssue } from '../research/purpose/evidence.js'
import { check } from '../research/purpose/diagnose.js'
import { sets } from '../research/purpose/report.js'
import { plan } from '../public/index.js'

const load = (name) =>
  JSON.parse(
    readFileSync(new URL('../research/results/purpose/' + name + '.json', import.meta.url))
  )
const frozen = sets()

test('the screen audit reproduces the original manual exclusions without removing a scored pass', () => {
  const published = load('studies')
  const originals = [
    'first-after',
    'first-retest',
    'second-after',
    'third-after',
    'validation-after',
  ]
  for (const candidate of originals) {
    const { corpus, review } = published.find((s) => s.candidate === candidate)
    for (const tag of ['after', 'afterTyped', 'before', 'beforeTyped']) {
      const name = tag.startsWith('before') ? corpus + '-before' : candidate
      const run = load(name + (tag.endsWith('Typed') ? '-typed' : ''))
      const issues = run.logs.filter((log, i) => evidenceIssue(frozen[corpus].goals[i], log))
      assert.deepEqual(
        issues.map((l) => l.id),
        Object.keys(review[tag] ?? {}),
        candidate + ' ' + tag
      )
    }
  }
})

test('a later correct edit cannot fix a wrong cap on the initial screen or exported app', () => {
  const goal = frozen.validation.goals.find((g) => g.id === 'v17')
  const log = structuredClone(load('validation-after-typed').logs.find((l) => l.id === goal.id))
  assert.ok(log.passed)
  assert.match(evidenceIssue(goal, log), /10000/)
  log.probes.at(-1).trace[0].fields[0][2] = '10000'
  assert.match(evidenceIssue(goal, log), /저장한 앱/)
  const fresh = plan(goal.request)[0].source
  assert.ok(check(goal, fresh).passed)
  assert.equal(evidenceIssue(goal, { ...log, source: fresh }), null)
  assert.equal(evidenceIssue(goal, { passed: false }), null)
})

test('numeric matches must have the right units and roles', () => {
  const input = (...fields) => [{ fields: fields.map(([name, v]) => [name, 'number', String(v)]) }]
  assert.equal(screenIssue('f01', input(['정원', 1], ['전체 인원', 5])), null)
  assert.match(screenIssue('f01', input(['정원', 5], ['전체 인원', 1])), /한 번/)
  assert.equal(screenIssue('v22', input(['한번에 쓰는 양 병', 1], ['남은 재료량 병', 0])), null)
  assert.match(screenIssue('v22', input(['한번에 쓰는 양', 1], ['남은 재료량', 0])), /병/)
  assert.match(screenIssue('v09', input(['예산 원', 1000]), 'app 추정 예산'), /안내/)
  assert.match(screenIssue('v30', [{ fields: [['담당자', 'text', '']] }]), /참석/)
})

test('one count must follow the actual person at each transition', () => {
  const goal = frozen.validation.goals.find((g) => g.id === 'v26')
  const source = plan(goal.request)[0].source
  const { passed, trace } = check(goal, source)
  assert.ok(passed)
  assert.equal(screenIssue(goal.id, trace, source), null)
  const transition = trace.slice(1).find(([[op, i]]) => op === 'press' && i === 1)
  transition[1].groups[0].rows.forEach((row) => {
    row[1] = '1'
  })
  assert.match(screenIssue(goal.id, trace, source), /완료 횟수/)
})
