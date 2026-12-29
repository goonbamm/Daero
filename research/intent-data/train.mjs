import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { build, records, stats } from './build.mjs'
import { blind } from './blind.mjs'
import { byID, dev, discover, emit, norm } from './catalog.mjs'
import assert from 'node:assert/strict'
export function checked(scene, draft, note) {
  const { id, goals } = scene
  assert.equal(note.id, id)
  assert.equal(draft.id, id)
  const { labels, hash } = blind(scene, draft)
  assert.equal(hash, note.hash, 'unreviewed change ' + id)
  assert.equal(note.labels, labels, 'meaning mismatch ' + id)
  assert.equal(note.fallback, draft.limit.side, 'mismatched fallback ' + id)
  assert.equal(note.issue, '', 'unresolved concern ' + id)
  assert(
    note.meaning.length === 2 && note.meaning.every((t) => typeof t === 'string' && t.length > 5)
  )
  const { variants, ask, limit } = draft
  assert(variants.length === 2 && variants.every((v) => v.length === 2))
  assert(ask.question && !limit.question && limit.reply && limit.missing)
  const texts = [...goals, ...variants.flat(), ask.text, limit.text]
  assert.equal(new Set(texts.map(norm)).size, 8, 'same utterance ' + id)
  return { goals: goals.map((s, i) => [s, ...variants[i]]), others: [ask, limit] }
}

export async function train(dir, { base, batches = 8 } = {}) {
  const survey = discover()
  const original = new Set(survey.items.map((x) => x.id))
  const origins = new Set(),
    seen = new Set(),
    clean = new Set()
  const parts = {},
    all = [],
    examples = new Map()
  for (let i = 1; i <= batches; i++) {
    const name = 'pack' + i
    const cases = await build(name)
    const rows = byID(records('./sources/' + name + '-more.jsonl'))
    const reviews = byID(records('./reviews/' + name + '.jsonl'))
    const prior = seen.size
    assert.equal(cases.length, 16)
    assert.equal(rows.size, 16)
    assert.equal(reviews.size, 16)
    for (const pair of cases) {
      const { scene, solutions } = pair
      const { id, origin } = scene
      assert.equal(id, 'T' + String(all.length + 1).padStart(3, '0'))
      if (origin !== 'designed') {
        assert(original.has(origin) && !origins.has(origin), 'missing/repeated parent ' + origin)
        origins.add(origin)
      }
      examples.set(id, checked(scene, rows.get(id), reviews.get(id)))
      for (const solution of solutions) {
        const { core, ambiguous } = solution.fingerprint.at(-1)
        seen.add(core)
        if (!ambiguous) clean.add(core)
      }
      all.push(pair)
    }
    parts[name] = { ...stats(cases), newCores: seen.size - prior }
    if (i > 1) assert(parts[name].newCores || parts['pack' + (i - 1)].newCores, 'two flat batches')
  }
  const detail = {
    origins: origins.size,
    authored: all.length - origins.size,
    resolvedForms: clean.size,
    batches: parts,
  }
  if (batches < 8) return { detail }
  assert(clean.size >= 96, 'insufficient distinct resolved graphs')
  const locked = base ?? (await dev(resolve(dir, '..', 'dev')))
  const exclude = [...survey.items.map((x) => x.goal), ...locked.requests.map((x) => x.text)]
  return emit('train', all, examples, dir, detail, exclude)
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  if (!process.argv[2]) throw Error('provide output folder')
  const result = await train(process.argv[2], { batches: Number(process.argv[3] || 8) })
  console.log(JSON.stringify(result.summary || result.detail, null, 2))
}
