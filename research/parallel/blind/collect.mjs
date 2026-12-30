// Inference process accepts no rubric, gold result, training set or reference.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cpus } from 'node:os'
import { readFileSync, writeFileSync } from 'node:fs'
import { createSession } from '../../../public/session.js'
import { createBook } from '../../../public/book.js'
import { withTransformer } from '../../relations/bridge.js'
import { createParallel } from '../planner.mjs'
const sha = (s) => createHash('sha256').update(s).digest('hex')
const read = readFileSync(process.argv[2], 'utf8')
const path = process.argv[3]
const lines = read.trim().split('\n').map(JSON.parse)
for (const item of lines) {
  assert.deepEqual(Object.keys(item).sort(), ['id', 'text'])
  assert(item.text.trim().length && /^[FR]\d+$/.test(item.id))
}
const unique = (xs) => assert.equal(new Set(xs).size, xs.length)
unique(lines.map((x) => x.id))
unique(lines.map((x) => x.text))
const methods = { release: createBook({}), research: withTransformer(createBook({})) }
for (const key of ['network', 'typed', 'grammar', 'parallel'])
  methods[key] = { planner: createParallel(key) }
const names = Object.keys(methods)
const trials = 7,
  answers = {},
  ms = {}
const rows = lines.map(({ id, text }) => {
  answers[id] = {}
  ms[id] = Object.fromEntries(names.map((k) => [k, []]))
  return { id, text }
})
for (let t = -1; t < trials; t++) {
  const order = rows.slice().sort((a, b) => sha(t + a.id).localeCompare(sha(t + b.id)))
  for (const [i, { id, text }] of order.entries()) {
    for (let k = 0; k < names.length; k++) {
      const name = names[(k + i + t + 1) % names.length]
      const start = performance.now()
      const visible = createSession(methods[name]).begin({ policy: 'guarded' }).commit(text).visible
      const elapsed = performance.now() - start
      if (t < 0) answers[id][name] = visible
      else {
        assert.deepEqual(visible, answers[id][name])
        ms[id][name].push(+elapsed.toFixed(5))
      }
    }
  }
}
const save = (key, body) => writeFileSync(path + '/' + key, body, { flag: 'wx' })
const raw =
  JSON.stringify({
    input: sha(read),
    node: process.version,
    cpu: cpus()[0].model,
    trials,
    names,
    answers,
    ms,
  }) + '\n'
save('capture.json', raw)
const blinded = []
for (const { id, text } of rows.filter((x) => x.id.startsWith('F'))) {
  const variants = [...new Set(Object.values(answers[id]).map((v) => JSON.stringify(v)))]
  for (const s of variants) {
    if (s === '[]') continue
    blinded.push({ key: sha(id + s).slice(0, 16), text, specs: JSON.parse(s) })
  }
}
unique(blinded.map((x) => x.key))
save(
  'masked.jsonl',
  blinded
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((x) => JSON.stringify(x))
    .join('\n') + '\n'
)
console.log('requests', rows.length, 'masked offers', blinded.length, 'sha256', sha(raw))
