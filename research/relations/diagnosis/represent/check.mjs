// Post-score proofs. No prompt interpretation, candidate listing or scoring.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { encode, decode } from '../../codec.js'
import { lower } from '../../lower.js'
import { execute } from '../../field/action.mjs'
import { inspect, prescribed } from '../../field/essential.mjs'
import { read, sha } from '../../field/mask.mjs'
import { targeted } from './targeted.mjs'
import { free } from './free.mjs'
import { extraCases } from './extra.mjs'

const data = (name) => read(new URL(name, import.meta.url))
export function cases() {
  return [...targeted(), ...free(), ...data('./A.json'), ...data('./B.json'), ...extraCases()].sort(
    (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  )
}

const isTest = (cmd) => ['lines', 'text', 'includes', 'value'].includes(cmd)
export function prove(fixtures) {
  const work = [],
    scripts = [],
    records = []
  const goals = new Map(data('../../field/data/goals.json').map((g) => [g.id, g]))
  for (const t of fixtures) {
    const { id, slots, vm, ui, coverage, scope, extra } = t
    assert(/^[ABH]/.test(id) && goals.has(id) && !records.some((r) => r.id === id))
    assert(scope && !!slots !== !!t.source)
    assert.equal(coverage.length, goals.get(id).steps.length, id)
    for (const refs of coverage) {
      assert(refs.length && refs.every((i) => Number.isInteger(i) && isTest(ui[i]?.[0])), id)
    }
    const packet = slots ? encode(id, slots) : null
    if (packet) assert.deepEqual(decode(packet), slots)
    const source = packet ? lower(packet).source : t.source
    const base = execute(source, vm),
      changed = execute(source, extra)
    assert(base.pass && changed.pass && JSON.stringify(vm) !== JSON.stringify(extra), id)
    let evidence
    if (id[0] === 'H') {
      const { proven, requirements, witnesses, tests } = inspect(
        packet,
        t,
        prescribed[id.slice(0, 2)]
      )
      evidence = {
        proven,
        requirements,
        changes: witnesses.map((indices) => indices.map((i) => tests[i].change)),
      }
    }
    records.push({
      id,
      slotCount: slots?.length ?? null,
      scope,
      sourceHash: sha(source),
      bindingHash: sha(JSON.stringify(t)),
      steps: coverage.length,
      checks: base.events.length,
      additionalChecks: changed.events.length,
      browserChecks: ui.filter(([cmd]) => isTest(cmd)).length,
      evidence,
    })
    work.push({ id, submissions: [{ token: id, source }] })
    scripts.push({ token: id, ui })
  }
  return { work, scripts, records }
}

if (import.meta.main) {
  const [cmd, dir] = process.argv.slice(2)
  const { work, scripts, records } = prove(cases())
  if (cmd === 'prepare') {
    const save = (name, text) => writeFileSync(join(dir, name), text + '\n', { flag: 'wx' })
    save('review.jsonl', work.map((x) => JSON.stringify(x)).join('\n'))
    save('scripts.json', JSON.stringify(scripts, null, 2))
    console.log(
      records.length,
      'cases',
      records.filter((r) => r.evidence && !r.evidence.proven).map((r) => r.id)
    )
  } else {
    assert.equal(cmd, 'check')
    const reference = data('../../field/data/render.json')
    const browser = dir ? read(dir) : data('./render.json.gz')
    for (const k of ['css', 'js']) assert.equal(browser[k], reference[k])
    assert.equal(browser.rows.length, records.length)
    for (const [i, row] of browser.rows.entries()) {
      const { id, browserChecks } = records[i]
      assert(row.pass && row.token === id && row.entries.length === browserChecks, id)
      const expected = scripts[i].ui.flatMap(([cmd, , expected], index) =>
        isTest(cmd) ? [{ cmd, expected, index }] : []
      )
      for (const [j, entry] of row.entries.entries()) {
        const { cmd, expected: want, index } = expected[j]
        assert(entry.pass && index === entry.index, id)
        const tokens = entry.actual.split(/[\t\n]+/).map((s) => s.trim())
        if (cmd === 'lines') assert.deepEqual(tokens.filter(Boolean), want.map(String), id)
        else if (cmd === 'includes')
          assert(
            want.every((item) => tokens.includes(String(item))),
            id
          )
        else assert.equal(entry.actual, String(want), id)
      }
    }
    console.log(JSON.stringify(records, null, 2))
  }
}
