// An example-retrieval control that can copy new field names. The
// development and test tables are never part of its dictionary.
import { analyze, ops, word } from './tokens.js'
import { decode } from './parse.js'
import { finish, inScope, language } from './design.js'

function encode(input, dict) {
  const tokens = input.tokens
  return tokens.map((t) => {
    const id = dict.get(word(t)) ?? 0
    const kind = /^\d+$/.test(t.raw) ? 1 : /^\W/.test(t.raw) ? 2 : /^[A-Z]/.test(t.raw) ? 3 : 4
    return id * 8 + kind
  })
}
function nearest(rows, features) {
  let distance = Infinity,
    best
  for (const row of rows) {
    let cost = 0
    for (let j = 0; j < features.length; j++) {
      const a = row.features[j],
        b = features[j]
      if (a !== b) {
        if ((a & 7) !== (b & 7)) cost += 2
        if (a >> 3 !== b >> 3) cost += 5
      }
      if (cost >= distance) break
    }
    if (cost < distance) {
      distance = cost
      best = row
      if (!cost) break
    }
  }
  return best
}

export function retrieve(training, dict) {
  const index = new Map()
  for (const row of training) {
    const features = encode(row.input, dict)
    if (!index.has(features.length)) index.set(features.length, [])
    index
      .get(features.length)
      .push({ features, tags: row.tags, op: row.query.op, count: row.query.where.length })
  }
  return (sentence) => {
    const input = analyze(sentence)
    if (!input || language(input.text) !== 'en' || !inScope(input, false)) return null
    const features = encode(input, dict)
    const example = nearest(index.get(features.length) ?? [], features)
    if (!example) return null
    const one = (n, k, value) => Array.from({ length: n }, (_, i) => (i === k ? value : 0))
    const result = decode(input, {
      tags: example.tags.map((tag) => one(11, tag, 3)),
      operations: one(ops.length, ops.indexOf(example.op), 6),
      sizes: one(3, example.count - 1, 6),
    })
    return finish(input, result, 1, false)
  }
}
