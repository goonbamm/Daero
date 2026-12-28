// Export numerical supervision for the optional CPU trainer. Construct the
// vocabulary from frequent connecting words, never a list of known tables.
import { createWriteStream } from 'node:fs'
import { join } from 'node:path'
import { once } from 'node:events'
import { corpus } from './corpus.js'
import { invented } from './augmentation.js'
import { indices, word, ops } from './tokens.js'
const [folder, out] = process.argv.slice(2)
if (!folder || !out) throw Error('Expected DATA_DIR and OUTPUT_DIR')
const expanded = process.argv.includes('--expanded')
const standalone = process.argv.includes('--hangul')
const train = standalone ? invented(26000, 516912, true, true) : corpus(folder, 'train').rows
if (process.argv.includes('--korean'))
  train.push(...(expanded ? invented(16000, 216146, true) : invented(12000)))
const dev = standalone ? invented(2000, 881184, true, true) : corpus(folder, 'dev').rows
const tokens = new Map()
for (const { input, tags } of train)
  for (const [i, t] of input.tokens.entries()) {
    if (tags[i] || /[0-9]/.test(t.raw)) continue
    const key = word(t)
    tokens.set(key, (tokens.get(key) ?? 0) + 1)
  }
const vocab = [...tokens]
  .filter(([, v]) => v >= (standalone ? 70 : expanded ? 2 : 8))
  .sort(([a, u], [b, v]) => v - u || (a < b ? -1 : 1))
  .slice(0, expanded ? 1024 : 640)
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
