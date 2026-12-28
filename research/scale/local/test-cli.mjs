// Development smoke test only. Does not use independent evaluation inputs.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { createMachine } from '../../../public/program.js'
import { valid } from '../../../public/schema.js'
import { createRecordPlanner } from './record.mjs'

const cli = fileURLToPath(new URL('record.mjs', import.meta.url))
const example = JSON.parse(readFileSync(new URL('view/examples.json', import.meta.url)))[0]
const bowling = JSON.parse(readFileSync(new URL('../../flow/reading.json', import.meta.url)))[1]
  .text
function execute(args, input = '') {
  const r = spawnSync(process.execPath, [cli, ...args], { input, encoding: 'utf8' })
  if (r.error) throw r.error
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stderr, '')
  return r.stdout
}
test('one-shot and persistent requests agree with JS API and reset on decline', () => {
  const plan = createRecordPlanner()
  const items = [example.text, '', '비밀번호 기록', bowling, '<script>', '가'.repeat(271), bowling]
  const actual = execute([], items.join('\r\n'))
    .trimEnd()
    .split('\n')
    .map((x) => JSON.parse(x))
  assert.deepEqual(actual, items.map(plan))
  assert.deepEqual(actual[0], JSON.parse(execute([example.text])))
  assert.deepEqual(actual[3], actual[6])
  for (const i of [1, 2, 4, 5]) assert.deepEqual(actual[i], { status: 'declined' })
  assert.equal(actual[0].status, 'draft')
  assert.equal(actual[3].status, 'draft')
  assert.match(execute(['--help']), /one request per line/)
})
test('sample app handles equality, grouping and editing the cutoff', () => {
  const result = createRecordPlanner()(example.text)
  assert(valid(result.specs))
  const m = createMachine(result.specs[0].source)
  const table = () => m.view.find((x) => x.kind === 'table').value
  for (const [name, n] of example.entries) {
    assert(m.set('이름', name) && m.set('시간', n) && m.press('추가'))
  }
  assert.deepEqual(table(), [
    ['민서', 42, 31],
    ['지호', 30, 27],
  ])
  assert(m.set('기준', 25))
  assert.deepEqual(table(), [
    ['민서', 42, 42],
    ['지호', 30, 30],
  ])
})
