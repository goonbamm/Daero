// Offline annotation and coverage only. No evidence or follow-up is shown to inference.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { records } from './build.mjs'
import { byID, sha, read, save, lines } from './catalog.mjs'
import { jsonl, resultDir } from './export.mjs'
import { columnName } from './compile.mjs'
import amounts from './sources/amounts.mjs'
const root = process.argv[2]
const fields = byID(records('./sources/anchors.jsonl'))
const links = byID(records('./discovery/lineage.jsonl'))
const devReviews = byID(
  ['pilot', 'middle', 'last'].flatMap((k) => records('./reviews/' + k + '-final.jsonl'))
)
const trainReviews = byID(
  Array.from({ length: 8 }, (_, i) => records('./reviews/pack' + (i + 1) + '.jsonl')).flat()
)
const grades = byID(jsonl(join(root, 'dev'), 'grading.jsonl'))
const ideas = byID(jsonl(root, 'ideas.jsonl'))
assert.equal(fields.size, 160)
assert.equal(links.size, 80)
for (const id of Object.keys(amounts)) assert(fields.has(id))
const lineage = { aligned: 0, specified: 0, changed: 0 }
for (const { id, origin, relation, side, note } of links.values()) {
  assert.equal(ideas.get(origin)?.derivedRoot, id)
  assert([0, 1, null].includes(side) && Object.hasOwn(lineage, relation) && note.trim().length > 6)
  lineage[relation]++
}
function occurrence(text, surface) {
  assert(surface && surface.trim() === surface)
  const found = []
  for (let k = 0; (k = text.indexOf(surface, k)) !== -1; k += surface.length) {
    if (/^\d/.test(surface) && k > 0 && /\d/.test(text[k - 1])) continue
    if (/\d$/.test(surface) && /\d/.test(text[k + surface.length] || '')) continue
    found.push([k, k + surface.length])
  }
  assert(found.length, 'missing evidence ' + surface + ' in ' + text)
  for (const [a, b] of found) assert.equal(text.slice(a, b), surface)
  // If the same string occurs twice, preserve all hits, never say the first one is right.
  return { surface, spans: found }
}
const summary = { lineage }
for (const split of ['train', 'dev']) {
  const dev = split === 'dev'
  const dir = join(root, split)
  const meta = JSON.parse(read(resultDir, split + '-manifest.json'))
  for (const [name, hash] of Object.entries(meta.sha256)) assert.equal(sha(read(dir, name)), hash)
  const examples = jsonl(dir, 'targets.jsonl'),
    request = byID(jsonl(dir, 'requests.jsonl'))
  const scenes = new Map(jsonl(dir, 'cases.jsonl').map((x) => [x.scene.id, x]))
  const alignments = []
  const provenance = examples.map((t) => {
    const { id, root, action } = t
    const { scene, solutions } = scenes.get(root)
    const origin = scene.origin
    if (origin && origin !== 'designed') assert.equal(links.get(root).origin, origin)
    const kind = action === 'build' ? (t.index === 0 ? 'canonical' : 'rewrite') : action
    const out = {
      id,
      root,
      split,
      origin: origin || 'designed',
      kind,
      corpus: 'daero-intent-1',
      author: 'ai',
      review: 'ai',
      human: null,
      redistribution: 'pending',
      modelObservation: dev ? 'dev/grading.jsonl' : null,
    }
    if (kind !== 'canonical') return out
    const { side } = t,
      text = request.get(id).text
    assert.equal(text, scene.goals[side])
    const evidence = fields.get(root).a
    assert.equal(evidence.length, 2)
    assert.equal(evidence[side].length, scene.fields.length)
    const inputs = scene.fields.map((def, i) => {
      const phrase = evidence[side][i]
      return {
        slot: i,
        name: columnName(def),
        type: def[0],
        unit: def[2] ?? null,
        cue: phrase === null ? null : occurrence(text, phrase),
      }
    })
    const numbers = (amounts[root] || [])
      .filter((row) => row[3] == null || row[3] === side)
      .map(([surface, value, unit, , normalized, newUnit]) => {
        assert(Number.isFinite(value) && unit)
        const item = { ...occurrence(text, surface), value, unit }
        for (const [a] of item.spans)
          assert(!(/^\d/.test(surface) && a > 0 && /\d/.test(text[a - 1])), surface + ' ' + text)
        if (normalized != null) {
          assert.equal(normalized, value * { 시간: 60, 주: 7 }[unit])
          item.converted = { value: normalized, unit: newUnit }
        }
        return item
      })
    const meaning = dev
      ? devReviews.get(root + '-' + side).meaning
      : trainReviews.get(root).meaning[side]
    const solution = solutions[side]
    const controls = solution.slots.flatMap(([op, label], i) =>
      ['append', 'upsert', 'remove', 'edit'].includes(op) ? [{ slot: i, op, label }] : []
    )
    const app = {
      initialRows: [],
      write: solution.write,
      controls,
      output: scene.outputs[side],
      budget: solution.slots.length,
    }
    const item = { id, root, side, meaning, inputs, numbers, app }
    if (dev) {
      const g = grades.get(id)
      item.relation = {
        pool: g.size,
        stage: g.stage,
        any: g.results.some((x) => x.hit),
        first: Boolean(g.results[g.first]?.hit),
      }
    }
    alignments.push(item)
    return out
  })
  const inputs = alignments.flatMap((x) => x.inputs),
    numbers = alignments.flatMap((x) => x.numbers)
  assert.equal(alignments.length, meta.programs)
  const count = {
    records: provenance.length,
    annotated: alignments.length,
    inputs: inputs.length,
    withText: inputs.filter((x) => x.cue).length,
    sharedCues: alignments
      .filter((x) => {
        const words = x.inputs.flatMap((f) => (f.cue ? [f.cue.surface] : []))
        return new Set(words).size !== words.length
      })
      .map((x) => x.root + '-' + x.side),
    repeatedSubstring: inputs.filter((x) => x.cue?.spans.length > 1).length,
    missing: alignments
      .filter((x) => x.inputs.some((f) => !f.cue))
      .map((x) => x.root + '-' + x.side),
    numericPhrases: numbers.length,
    converted: numbers.filter((x) => x.converted).length,
    sha256: {},
  }
  for (const [name, rows] of Object.entries({ evidence: alignments, provenance })) {
    const file = name + '.jsonl'
    const data = lines(rows)
    count.sha256[file] = sha(data)
    save(dir, file, data)
  }
  summary[split] = count
}
save(root, 'evidence-report.json', JSON.stringify(summary, null, 2) + '\n')
console.log(summary)
