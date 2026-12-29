// Replay one successful intervention per subject, with the original tests.
// The source is from the unchanged composer and never re-parsed from text.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { realize } from '../compose.js'
import { decode } from '../codec.js'
import { read, sha } from '../field/mask.mjs'
import { translate, visible } from './represent/translate.mjs'
import { execute } from '../field/action.mjs'
const local = (s) => read(new URL(s, import.meta.url))
const { rows } = local('./frames.json')
const [cmd, path] = process.argv.slice(2)
const cases = [],
  scripts = []
for (const { id, frame, changes, edited, sameFrame } of rows) {
  const chosen = edited ?? sameFrame
  assert.equal(chosen.matched.length, 1)
  const entry = chosen.matched[0]
  const { packet, source } = realize({ ...frame, ...changes }, entry.nearest.edges)
  assert.equal(sha(source), entry.sha256)
  const slots = decode(packet)
  assert.deepEqual(slots, entry.slots)
  const table = ['5', '6'].includes(id[1])
  const script = translate(id, id, {
    fields: [slots[0][1], slots[1][1]],
    save: slots[2][1],
    label: slots.find(([op]) => op === (table ? 'table' : 'show'))[1],
    column: table ? 1 : null,
    reason: '사후에 지정한 입력과 역할. 신규 점수에서 제외한다.',
  })
  const vm = execute(source, script.vm)
  assert(vm.pass)
  assert.deepEqual(
    vm.events.map((e) => e.actual),
    entry.outputs
  )
  cases.push({ id, submissions: [{ token: id, source }] })
  scripts.push(script)
}
assert.equal(rows.length, 7)
if (cmd === 'prepare') {
  const save = (name, text) => writeFileSync(join(path, name), text + '\n', { flag: 'wx' })
  save('review.jsonl', cases.map((t) => JSON.stringify(t)).join('\n'))
  save('scripts.json', JSON.stringify(scripts, null, 2))
} else {
  assert.equal(cmd, 'check')
  const ui = path ? read(path) : local('./frames-ui.json')
  const original = local('../field/data/render.json')
  for (const key of ['css', 'js']) assert.equal(ui[key], original[key])
  assert.equal(ui.rows.length, cases.length)
  let n = 0
  for (const [i, { token, pass, entries }] of ui.rows.entries()) {
    const script = scripts[i]
    const { outputs } = (rows[i].edited ?? rows[i].sameFrame).matched[0]
    assert(pass && token === cases[i].id)
    assert.equal(entries.length, outputs.length)
    for (const [j, test] of entries.entries()) {
      const [kind, , expected] = script.ui[test.index]
      assert(test.pass && (kind === 'lines' || kind === 'text'))
      if (kind === 'lines') {
        assert.deepEqual(outputs[j].flat().map(visible), expected)
        assert.deepEqual(
          test.actual
            .split(/[\t\n]+/)
            .map((s) => s.trim())
            .filter(Boolean),
          expected
        )
      } else assert(expected === test.actual && visible(outputs[j]) === expected)
      n++
    }
  }
  console.log(rows.length, 'hand-specified interventions,', n, 'matching observations')
}
