// Assemble the source bank and reference-only annotations. No planner import.
import { build, stats, records } from './build.mjs'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
export const sha = (s) => createHash('sha256').update(s).digest('hex')
export const lines = (rs) => rs.map((x) => JSON.stringify(x)).join('\n') + '\n'
export const save = (dir, name, text) => {
  mkdirSync(dir, { recursive: true })
  writeFileSync(resolve(dir, name), text)
}
export const read = (dir, name) => readFileSync(resolve(dir, name), 'utf8')
export const norm = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
export const byID = (items) => new Map(items.map((r) => [r.id, r]))
const notEmpty = (s) => assert(typeof s === 'string' && s === s.trim() && s.length > 0)
export function discover() {
  const items = ['a', 'b', 'c', 'd'].flatMap((letter) => {
    const goals = records('./discovery/' + letter + '.jsonl')
    assert.equal(goals.length, 50)
    return goals.map(({ goal, wish }, i) => ({
      id: letter + String(i + 1).padStart(2, '0'),
      goal,
      wish,
    }))
  })
  const counts = { keep: 0, revise: 0, clarify: 0, extend: 0, duplicate: 0 }
  const notes = records('./discovery/editorial.jsonl')
  assert.equal(notes.length, items.length)
  const prior = new Set()
  for (const [i, { id, status, of, reason, focus }] of notes.entries()) {
    assert.equal(items[i].id, id)
    assert(Object.hasOwn(counts, status))
    if (status === 'duplicate') assert(prior.has(of))
    else {
      assert.equal(of, null)
      prior.add(id)
    }
    for (const s of [items[i].goal, items[i].wish, reason, focus]) notEmpty(s)
    counts[status]++
  }
  assert.equal(new Set(items.map((x) => norm(x.goal))).size, items.length)
  return { items, counts }
}
export function emit(dataset, all, examples, dir, detail, base = []) {
  const roots = new Set(),
    seen = new Set(base.map((x) => norm(x)))
  const requests = [],
    targets = []
  const add = (text, meta) => {
    notEmpty(text)
    assert(!seen.has(norm(text)), 'normalized duplicate ' + text)
    seen.add(norm(text))
    const id = sha(text).slice(0, 20)
    requests.push({ id, text })
    targets.push({ id, ...meta })
  }
  assert.equal(all.length, examples.size)
  for (const { scene, solutions } of all) {
    const root = scene.id
    assert(!roots.has(root))
    roots.add(root)
    for (const { side } of solutions) {
      const variants = examples.get(root).goals[side]
      assert.equal(variants.length, dataset === 'dev' ? 1 : 3)
      assert.equal(variants[0], scene.goals[side])
      for (const [index, text] of variants.entries())
        add(text, { root, action: 'build', side, index })
    }
    for (const { text, question, replies, missing, reply, side } of examples.get(root).others) {
      if (question) {
        assert.equal(replies.length, 2)
        for (const s of [question, ...replies]) notEmpty(s)
        assert.equal((question.match(/\?/g) || []).length, 1)
        assert.notEqual(norm(replies[0]), norm(replies[1]))
        add(text, {
          root,
          action: 'ask',
          question,
          branches: replies.map((reply, side) => ({ reply, side })),
        })
      } else {
        notEmpty(missing)
        notEmpty(reply)
        assert(side === 0 || side === 1)
        add(text, { root, action: 'limit', missing, reply, manualSide: side })
      }
    }
  }
  const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  requests.sort(byId)
  targets.sort(byId)
  assert.equal(byID(requests).size, requests.length)
  const counts = Object.fromEntries(
    ['build', 'ask', 'limit'].map((a) => [a, targets.filter((t) => t.action === a).length])
  )
  const scale =
    dataset === 'dev' ? { build: 64, ask: 16, limit: 16 } : { build: 768, ask: 128, limit: 128 }
  assert.deepEqual(counts, scale)
  const blobs = {
    'requests.jsonl': lines(requests),
    'targets.jsonl': lines(targets),
    'cases.jsonl': lines(all),
  }
  for (const [name, data] of Object.entries(blobs)) save(dir, name, data)
  const summary = {
    dataset,
    counts,
    ...stats(all),
    ...detail,
    sha256: Object.fromEntries(Object.entries(blobs).map(([k, v]) => [k, sha(v)])),
  }
  save(dir, 'manifest.json', JSON.stringify(summary, null, 2) + '\n')
  return { summary, requests, targets, all }
}

export async function dev(dir) {
  const bank = discover()
  const all = [],
    detail = {},
    examples = new Map()
  const decisions = records('./sources/decisions.jsonl')
  const audit = records('./reviews/decisions-final.jsonl')
  assert.equal(audit.length, 32)
  assert.equal(decisions.length, 32)
  for (const batch of ['pilot', 'middle', 'last']) {
    const pairs = await build(batch)
    const version = byID(records('./reviews/' + batch + '-final.jsonl'))
    const draft = byID(records('./reviews/' + batch + '.jsonl'))
    let changed = 0,
      flagged = 0
    assert.equal(version.size, 2 * pairs.length)
    for (const pair of pairs) {
      const { scene } = pair
      const { id } = scene
      for (const [index, goal] of scene.goals.entries()) {
        const key = id + '-' + index
        const note = version.get(key)
        assert.equal(note.text, goal)
        assert.equal(note.issue, '')
        notEmpty(note.meaning)
        changed += Number(draft.get(key).text !== goal)
        flagged += Number(Boolean(draft.get(key).issue))
      }
      const others = decisions.filter((r) => r.root === id)
      assert.equal(others.length, 1)
      assert.equal(audit.find((n) => n.root === id)?.issue, '')
      examples.set(id, { goals: scene.goals.map((text) => [text]), others })
      all.push(pair)
    }
    detail[batch] = { ...stats(pairs), flagged, changed }
  }
  return emit(
    'dev',
    all,
    examples,
    dir,
    { discovery: bank.counts, batches: detail },
    bank.items.map((x) => x.goal)
  )
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  if (!process.argv[2]) throw Error('provide output directory')
  const { summary } = await dev(process.argv[2])
  console.log(JSON.stringify(summary, null, 2))
}
