// Extra histories are isolated from the frozen corpus and candidate run.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { records } from './build.mjs'
import { validate } from './exercises.mjs'
import { byID, lines, read, save, sha } from './catalog.mjs'
import { testProgram } from './grade.mjs'
const root = process.argv[2]
const input = records('./sources/fresh.jsonl')
const extra = byID(input)
assert.equal(input.length, 160)
assert.equal(extra.size, 160)
const dev = resolve(root, 'dev')
const observations = byID(read(dev, 'observations.jsonl').trim().split('\n').map(JSON.parse))
const targets = read(dev, 'targets.jsonl').trim().split('\n').map(JSON.parse)
const scenes = []
for (const name of [
  'pilot',
  'middle',
  'last',
  ...Array.from({ length: 8 }, (_, i) => 'pack' + (i + 1)),
]) {
  const original = records('./sources/' + name + '.jsonl')
  const revised = original.map((scene) => {
    const { events } = extra.get(scene.id)
    assert(events.length >= 4 && events.length <= 8)
    assert.notDeepEqual(events, scene.events, scene.id)
    const old = new Set(scene.events.map((r) => JSON.stringify(r)))
    assert(
      events.some((r) => !old.has(JSON.stringify(r))),
      scene.id + ' no new rows'
    )
    return { ...scene, events, extra: [scene.events] }
  })
  const programs = (await import('./sources/' + name + '.mjs')).default
  try {
    const results = validate(name, revised, programs)
    for (const { scene, differences, solutions } of results) {
      // Use only the new, authored sequence for the extra candidate check.
      const rows = solutions.map(({ side, runs }) => {
        const target = targets.find(
          (x) => x.root === scene.id && x.action === 'build' && x.side === side
        )
        const one = { side, runs: [runs[0]] }
        if (!target) return one
        const offer = observations.get(target.id)
        const tests = offer.pool.map((x) => testProgram(x.source, scene, one).hit)
        return { ...one, first: !!tests[offer.first], any: tests.includes(true) }
      })
      scenes.push({ id: scene.id, differences, rows })
    }
  } catch (e) {
    console.error(e.message.split('\n').filter(Boolean).join('\n'))
    process.exitCode = 1
  }
}
if (!process.exitCode) {
  const totals = {}
  for (const [dataset, prefix] of [
    ['train', 'T'],
    ['dev', 'D'],
  ]) {
    const cases = scenes.filter((x) => x.id.startsWith(prefix))
    const actions = cases.flatMap((x) => x.rows)
    const checks = actions.reduce((s, x) => s + x.runs[0].length, 0)
    totals[dataset] = {
      cases: cases.length,
      actions: actions.length,
      checks,
      events: cases.reduce((n, x) => n + extra.get(x.id).events.length, 0),
      differ: cases.filter((x) => x.differences.length > 0).length,
    }
    if (prefix === 'D')
      Object.assign(totals.dev, {
        first: actions.filter((x) => x.first).length,
        any: actions.filter((x) => x.any).length,
      })
  }
  save(root, 'fresh.jsonl', lines(scenes))
  totals.source = sha(lines(input))
  totals.results = sha(lines(scenes))
  save(root, 'fresh-report.json', JSON.stringify(totals, null, 2) + '\n')
  console.log(totals)
}
