import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { list, fixture, check, sourceOf } from './replay.mjs'
import { read } from '../field/mask.mjs'
const file = (name) => fileURLToPath(new URL(name, import.meta.url))
const run = (args, input) => {
  const reply = spawnSync(process.execPath, [file('./replay.mjs'), ...args], {
    encoding: 'utf8',
    input,
    timeout: 10000,
  })
  if (reply.error) throw reply.error
  return reply
}
const team = read(file('../field/data/controls.json.gz')).rows.find((r) => r.id === 'H5a')
test('manual, first and numbered programs are distinct archived choices', () => {
  const controls = read(file('../field/data/controls.json.gz')).rows
  const scores = read(file('../field/data/score.json')).rows
  let candidates = 0
  let answered = 0
  for (const { id } of list()) {
    assert.equal(sourceOf(id), fixture(id).source)
    const row = controls.find((r) => r.id === id)
    for (const [i, candidate] of row.candidates.entries()) {
      assert.equal(sourceOf(id, String(i + 1)), candidate.source)
      candidates++
    }
    const first = scores.find((r) => r.id === id).arms.lab
    if (first.token) {
      assert(sourceOf(id, 'first').startsWith('app '))
      answered++
    } else assert.throws(() => sourceOf(id, 'first'), /No saved program/)
    if (row.candidates.length < 4) assert.throws(() => sourceOf(id, '4'), /No saved program/)
  }
  assert.equal(answered, 32)
  assert.equal(candidates, 80)
  assert.throws(() => sourceOf('H5a', '0'))
  assert.equal(sourceOf('H5a', 'first'), team.candidates[0].source)
})
test('all public references match both sets of values', () => {
  const rows = list()
  assert.equal(rows.length, 36)
  assert.equal(new Set(rows.map((x) => x.id)).size, 36)
  for (const { id, text } of rows) {
    const f = fixture(id)
    assert.equal(f.goal.text, text)
    const report = check(id, f.source)
    assert(report.pass, id)
    assert(report.additional.checks && report.original.checks, id)
  }
})
test('renamed stored candidates still disagree on repeated team scores', () => {
  const generic = { set: { 팀: '이름' }, expect: { '상한 적용': '이름별 합계' } }
  const correct = check('H5a', team.candidates[2].source, generic)
  const overwritten = check('H5a', team.candidates[0].source, {
    ...generic,
    press: { 추가: '저장' },
  })
  assert(correct.pass)
  assert(!overwritten.pass)
  assert(!overwritten.additional.pass)
  assert.equal(overwritten.original.firstMismatch.operation, 10)
  assert.equal(overwritten.original.firstMismatch.actual[0][1], 35)
  assert.equal(overwritten.original.firstMismatch.expected[0][1], 100)
})
test('label adapters cannot change expectations or collapse distinct inputs', () => {
  const { source } = fixture('H5a')
  assert.throws(() => fixture('X01'))
  for (const bad of [
    { set: { 팀: '점수' } },
    { press: { 추가: [] } },
    null,
    { set: null },
    { expected: 100 },
    { set: { abc: '팀' } },
    JSON.parse('{"__proto__":{}}'),
  ]) {
    assert.throws(() => check('H5a', source, bad))
  }
  assert(!check('H5a', 'not a program').pass)
})
test('CLI supports standard input and separates failures from usage errors', () => {
  const app = run(['source', 'H5a'])
  assert.equal(app.status, 0)
  assert.equal(run(['test', 'H5a', '-'], app.stdout).status, 0)
  assert.equal(run(['test', 'H5a', '-'], 'invalid').status, 1)
  assert.equal(run(['show', 'unavailable']).status, 2)
})
