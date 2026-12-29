// A scripted, revision-capable input feed. Keep answers out of the event file.
import assert from 'node:assert/strict'
import { createMachine } from '../../../public/program.js'
import { columnName } from '../compile.mjs'
import { matches } from '../exercises.mjs'
import { jsonl } from '../export.mjs'
import { records } from '../build.mjs'
import { byID, save, lines, sha } from '../catalog.mjs'
const dir = process.argv[2]
const cues = byID(records('./speech/cues.jsonl'))
assert.equal(cues.size, 32)
const events = [],
  annotations = []
const repair = '아, 아니야.'
const textDecl = (source, n) => source.split('\n').slice(0, n + 1)
for (const { scene, solutions } of jsonl(dir, 'cases.jsonl')) {
  const { shared, evidence, tails } = cues.get(scene.id)
  assert.equal(evidence.length, scene.fields.length)
  assert.equal(tails.length, 2)
  assert.notEqual(tails[0], tails[1])
  const fields = evidence.map((phrase, i) => {
    const start = shared.indexOf(phrase)
    assert(start >= 0, scene.id + ' ' + phrase)
    return { slot: columnName(scene.fields[i]), range: [start, start + phrase.length], phrase }
  })
  const decl = textDecl(solutions[0].source, fields.length)
  assert.deepEqual(decl, textDecl(solutions[1].source, fields.length))
  const draft = decl.concat('show 준비 = "조건을 듣고 있어요"').join('\n')
  const blank = createMachine(draft)
  assert(!blank.view.some((n) => n.interactive || n.label === '결과'))
  for (const side of [0, 1])
    for (const mode of ['plain', 'replace', 'repair']) {
      const next = mode === 'plain' ? side : 1 - side
      const start = shared + ' ' + tails[side]
      const retract = start + ' ' + repair
      const prefixes = [shared, start]
      if (mode === 'repair') prefixes.push(retract)
      const final =
        mode === 'plain'
          ? start
          : mode === 'replace'
            ? shared + ' ' + tails[next]
            : retract + ' ' + tails[next]
      // The model-facing interface receives only a growing (or corrected) transcript.
      const id = sha(JSON.stringify([prefixes, final])).slice(0, 20)
      events.push({ id, prefixes, final })
      const states = [
        { at: 0, allowFields: fields, provisionalSide: null },
        { at: 1, provisionalSide: side },
      ]
      if (mode === 'repair') states.push({ at: 2, provisionalSide: null })
      // Fork specifically across the same titled, paired reference declarations.
      // This is an oracle demonstration, never a way to migrate arbitrary app state.
      let m = createMachine(draft)
      const row = scene.events[0]
      const check = () => fields.forEach(({ slot }, i) => assert.equal(m.read(slot), row[i]))
      fields.forEach(({ slot }, i) => m.set(slot, row[i]))
      for (const { provisionalSide: s } of states.slice(1)) {
        m = m.fork(s === null ? draft : solutions[s].source)
        check()
        if (s === null) assert(!m.view.some((n) => n.interactive || n.label === '결과'))
        else
          assert.deepEqual(
            m.view.find((x) => x.label === '결과').value,
            createMachine(solutions[s].source).view.find((x) => x.label === '결과').value
          )
      }
      const end = solutions[next]
      m = m.fork(end.source)
      check()
      assert(m.press(end.submit))
      const answer = () => m.view.find((x) => x.label === '결과').value
      assert(matches(answer(), end.runs[0][0].expected))
      assert(m.undo())
      check()
      assert(
        matches(answer(), createMachine(end.source).view.find((x) => x.label === '결과').value)
      )
      annotations.push({
        id,
        root: scene.id,
        mode,
        states,
        finalSide: next,
        retainUnsubmitted: fields.map((f) => f.slot),
        draft,
      })
    }
}
assert.equal(byID(events).size, 192)
for (const [name, items] of [
  ['turns', events],
  ['turn-targets', annotations],
])
  save(dir, name + '.jsonl', lines(items.sort((a, b) => (a.id < b.id ? -1 : 1))))
