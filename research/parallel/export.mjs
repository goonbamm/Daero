import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { features, numbers, vocabSize } from './features.mjs'
import { decode, fields } from '../relations/codec.js'
import { compose } from '../relations/compose.js'
import { make } from '../relations/training/generator.mjs'
const load = (name) => readFileSync(name, 'utf8').trim().split('\n').map(JSON.parse)
const src = process.argv[2] + '/conservative/'
const id = (text) => createHash('sha256').update(text).digest('hex').slice(0, 20)
const byId = new Map()
function emit(text, target, fold, root, set) {
  const { action, slots } = target
  const y = { action }
  const ops = []
  if (action === 'build') {
    const names = [],
      nums = numbers(text)
    let nf = 0,
      nc = 0,
      write
    for (const [op, , ...args] of slots) {
      if (fields.has(op)) {
        y['field' + nf] = op
        names.push('f' + nf++)
      } else if (op === 'append' || op === 'upsert') {
        write = args.map((i) => names[i])
        y.write = op
        names.push('w')
      } else if (['remove', 'edit'].includes(op)) {
        names.push(null)
      } else {
        const isView = ['list', 'table', 'show'].includes(op)
        if (isView && y.output) return false
        const at = isView ? 'view' : 'c' + nc++
        if (isView) y.output = op
        else ops.push(op)
        if (op === 'const') {
          y[at] = op
          const k = nums.indexOf(args[0])
          y[at + '_n'] = k < 0 ? String(args[0]) : 'copy' + k
        } else {
          y[at] = op + args.length
          for (const [j, i] of args.entries()) {
            if (!names[i]) return false
            y[at + '_' + j] = names[i]
          }
        }
        names.push(at)
      }
    }
    if (!y.output || !write || write.length !== nf || write.some((x, i) => x !== 'f' + i))
      return false
    y.fields = String(nf)
    y.nodes = String(nc)
  }
  console.log(
    JSON.stringify({
      id: id(text),
      set,
      fold,
      root,
      vocabSize,
      x: features(text),
      y,
      ops: [...new Set(ops)],
    })
  )
  return true
}
const train = load(src + 'examples.jsonl')
const groups = load(src + 'groups.jsonl').filter((x) => x.file === 'examples.jsonl')
assert.equal(train.length, 640)
for (const [i, { input, target }] of train.entries()) {
  const { line, fold, root } = groups[i]
  assert.equal(line, i + 1)
  byId.set(id(input), { target, fold, root })
  assert(emit(input, target, fold, root, 'base'))
}
if (!process.argv.includes('--pilot')) {
  const extra = load(new URL('./short/short.jsonl', import.meta.url))
  assert.equal(extra.length, 160)
  for (const { text, original, fold, root, status } of extra) {
    const source = byId.get(original)
    assert.equal(root, source.root)
    assert.equal(fold, source.fold)
    if (status === 'keep') assert(emit(text, source.target, fold, root, 'short'))
  }
}
for (const { text, facts, edges } of make(1536)) {
  const slots = decode(compose(facts, edges))
  emit(text, { action: 'build', slots }, -1, null, 'legacy')
}
