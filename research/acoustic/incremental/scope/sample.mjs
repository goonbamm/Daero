// Fixed publication order. A trial's input is selected without its prediction.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const lines = (path) =>
  readFileSync(new URL(path, import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x))

export const demo = lines('../../demo.jsonl')[0]
export const modes = ['staged', 'previous', 'text']
export const selected = [
  ...lines('data/holdout.jsonl').filter((_, i) => [0, 1, 2, 3, 40, 52].includes(i % 60)),
  ...lines('data/free.jsonl').filter((_, i) => i % 12 < 2),
]
assert.equal(selected.length, 24)
assert.equal(selected.filter((r) => r.target).length, 12)
assert.equal(selected.filter((r) => r.split === 'free').length, 6)
export const schedule = (list) =>
  list.flatMap((doc, i) => modes.map((_, j) => ({ doc, mode: modes[(i + j) % modes.length] })))
