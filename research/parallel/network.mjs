import model from './model.json' with { type: 'json' }
import { features, numbers, vocabSize } from './features.mjs'
import { check } from '../relations/codec.js'
const bytes = (name) =>
  Float32Array.from(
    new Float32Array(Uint8Array.from(atob(model[name]), (c) => c.charCodeAt(0)).buffer)
  )
const E = bytes('embed.weight'),
  W = bytes('out.weight'),
  b = bytes('out.bias'),
  d = model.width
check(vocabSize === model.vocab && E.length === d * vocabSize && W.length === b.length * d)
export function logits(ids) {
  const h = new Float32Array(d)
  for (const id of ids) for (let i = 0; i < d; i++) h[i] += E[id * d + i]
  for (let i = 0; i < d; i++) h[i] = Math.tanh(h[i])
  const out = b.slice()
  for (let j = 0; j < b.length; j++) {
    let value = b[j]
    for (let i = 0; i < d; i++) value += h[i] * W[j * d + i]
    out[j] = value
  }
  return out
}
export function predict(text) {
  const raw = logits(features(text)),
    p = {},
    best = {},
    ops = {}
  let j = 0
  for (const [key, labels] of Object.entries(model.labels)) {
    const values = labels.map((label) => [label, raw[j++]])
    values.sort((a, b) => b[1] - a[1])
    const max = values[0][1],
      z = values.reduce((s, [, v]) => s + Math.exp(v - max), 0)
    p[key] = Object.fromEntries(values.map(([k, v]) => [k, Math.exp(v - max) / z]))
    best[key] = values[0][0]
  }
  for (const op of model.ops) ops[op] = 1 / (1 + Math.exp(-raw[j++]))
  check(j === raw.length)
  const { write, output, action } = best
  const fields = Array.from({ length: Number(best.fields) }, (_, i) => best['field' + i])
  return { p, best, action, hints: { ops, fields, write, output } }
}

const names = { text: '이름', num: '수치', time: '시각', date: '날짜', check: '조건' }
function materialize(y, nums) {
  const slots = [],
    ids = new Map(),
    used = new Set()
  const put = (key, ...args) => {
    ids.set(key, slots.length)
    slots.push(args)
  }
  const get = (k) => {
    check(ids.has(k))
    used.add(k)
    return ids.get(k)
  }
  const counts = {}
  for (let i = 0; i < Number(y.fields); i++) {
    const op = y['field' + i],
      n = (counts[op] = (counts[op] || 0) + 1)
    check(names[op])
    put('f' + i, op, names[op] + (n > 1 ? n : ''), ...(op === 'num' ? [0] : []))
  }
  put('w', y.write, '저장', ...slots.map((_, i) => i))
  const node = (at) => {
    if (y[at] === 'const') {
      const literal = y[at + '_n']
      const value = literal.startsWith('copy') ? nums[Number(literal.slice(4))] : Number(literal)
      check(Number.isFinite(value))
      put(at, 'const', '', value)
    } else {
      const m = y[at]?.match(/^([a-zA-Z]+)(\d+)$/)
      check(m && (at !== 'view' || m[1] === y.output))
      put(
        at,
        m[1],
        at === 'view' ? '결과' : '값' + slots.length,
        ...Array.from({ length: Number(m[2]) }, (_, i) => get(y[at + '_' + i]))
      )
    }
  }
  for (let i = 0; i < Number(y.nodes); i++) node('c' + i)
  node('view')
  check(used.has('w'))
  for (let i = 0; i < Number(y.nodes); i++) check(used.has('c' + i))
  if (y.write === 'append') put('edit', 'edit', '수정', ids.get('w'))
  put('remove', 'remove', '삭제', ids.get('w'))
  return slots
}
// Propose graph repairs by changing a single uncertain head, keeping the
// numerical forward pass parallel. Multiple references share node identity.
export function* decodeCandidates(text, { best, p }) {
  const nums = numbers(text)
  const options = [{ cost: 0, patch: {} }]
  for (const [key, values] of Object.entries(p)) {
    if (key === 'action' || key === 'output') continue
    for (const [k, v] of Object.entries(values)) {
      if (k === best[key] || v < 0.025) continue
      const patch = { [key]: k }
      if (key === 'view') patch.output = k.replace(/\d+$/, '')
      options.push({ patch, cost: Math.log(values[best[key]] / v) })
    }
  }
  const seen = new Set()
  for (const { cost, patch } of options.sort((a, b) => a.cost - b.cost).slice(0, 28)) {
    try {
      const slots = materialize({ ...best, ...patch }, nums)
      const key = JSON.stringify(slots)
      if (seen.has(key)) continue
      seen.add(key)
      yield { slots, title: '기록 분석', score: 0.62 - 0.04 * cost }
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e
    }
  }
}

import layouts from './layouts.json' with { type: 'json' }
const frames = layouts.map(Object.entries)
const log = (x) => Math.log(Math.max(0.0001, x ?? 0))
// Maximize per-head compatibility for each pointer layout. We never consult
// a phrase matcher to choose the write, the operator or the layout here.
export function* structured(text, net) {
  const { p, hints, best } = net
  const nums = numbers(text)
  const choices = []
  for (const frame of frames) {
    let weight = 0,
      score = 0
    const y = { write: best.write }
    for (const [k, v] of frame) {
      const node = /^c\d+$/.test(k)
      const w = node ? 1.5 : k.includes('_') ? 0.4 : 1.8
      const vals = Array.isArray(v) ? v : [v]
      let opt = -Infinity
      for (const tag of vals) {
        const op = tag.replace(/\d+$/, '')
        const q = log(p[k]?.[tag]) + (node ? 0.8 * log(hints.ops[op]) : 0)
        if (q > opt) {
          opt = q
          y[k] = tag
        }
      }
      if (v === 'const') {
        const key = k + '_n'
        const keys = Object.keys(p[key] ?? {}).filter((x) =>
          x.startsWith('copy')
            ? Number(x.slice(4)) < nums.length
            : ['0', '1', '-1', '2', '60', '100'].includes(x)
        )
        keys.sort((a, b) => p[key][b] - p[key][a])
        if (!keys.length) {
          score = -Infinity
          break
        }
        y[key] = keys[0]
      }
      weight += w
      score += w * opt
    }
    if (Number.isFinite(score)) choices.push({ y, score: score / weight })
  }
  for (const { y, score } of choices.sort((a, b) => b.score - a.score).slice(0, 6)) {
    try {
      const slots = materialize(y, nums)
      yield { slots, title: '기록 분석', score: 0.69 + 0.055 * score }
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e
    }
  }
}
