// Shuffle the four rewrites per scenario independently. Reviewers see
// no compiled program, oracle, answer order, event values or file split.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { sha, lines } from './catalog.mjs'
import { records } from './build.mjs'
export function blind(stem, draft) {
  const { id, goals } = stem
  assert.equal(id, draft.id)
  const { ask, limit } = draft
  const variants = draft.variants.flatMap((xs, side) =>
    xs.map((text, index) => ({ side, index, text, key: sha(id + ' ' + text) }))
  )
  variants.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  const input = {
    id,
    goals,
    variants: variants.map((v) => v.text),
    ask,
    limit: { text: limit.text, reply: limit.reply },
  }
  const labels = variants.map((v) => v.side).join('')
  return { input, labels, hash: sha(JSON.stringify(input)) }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const stems = records('./sources/' + process.argv[2] + '.jsonl')
  const drafts = readFileSync(process.argv[3], 'utf8').trim().split('\n').map(JSON.parse)
  assert.equal(stems.length, drafts.length)
  console.log(lines(stems.map((s, i) => blind(s, drafts[i]).input)).trimEnd())
}
