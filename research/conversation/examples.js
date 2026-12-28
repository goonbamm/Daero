// Optional trainer for the conversational revision. Never reads the study
// logs or evaluation questions. Train and validation use separate seeds.
import { createWriteStream } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { invented } from '../fields/augmentation.js'
import { indices, word, ops } from '../fields/tokens.js'
import { conversations } from './utterances.js'
const [out] = process.argv.slice(2)
if (!out) throw Error('Expected OUTPUT_DIR')
const train = invented(12000, 623990, true, true).concat(conversations(22000, 918347))
const dev = invented(700, 723082, true, true).concat(conversations(1300, 133849))
const tokens = new Map()
for (const { input, tags } of train)
  for (const [i, t] of input.tokens.entries()) {
    if (tags[i] || /[0-9]/.test(t.raw)) continue
    const key = word(t)
    tokens.set(key, (tokens.get(key) ?? 0) + 1)
  }
const vocab = [...tokens]
  .filter(([, v]) => v >= 70)
  .sort(([a, u], [b, v]) => v - u || (a < b ? -1 : 1))
  .slice(0, 640)
  .map(([token]) => token)
const dict = new Map(vocab.map((s, i) => [s, i + 1]))
for (const [name, rows] of [
  ['fit', train],
  ['check', dev],
]) {
  const stream = createWriteStream(join(out, name + '.jsonl'), { flags: 'wx' })
  stream.write(JSON.stringify({ vocab, count: rows.length }) + '\n')
  for (const { input, tags, query } of rows) {
    const line = [indices(input, dict), tags, ops.indexOf(query.op), query.where.length - 1]
    if (!stream.write(JSON.stringify(line) + '\n')) await once(stream, 'drain')
  }
  stream.end()
  await once(stream, 'finish')
  console.log(name, rows.length, 'vocabulary', vocab.length)
}
