import { indices } from './tokens.js'

// Read data only. Input shapes and execution costs are bounded. The parser
// is detached from both the database and the expression evaluator.
export function unpack(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 20 || bytes.byteLength > 1000000)
    throw Error('Expected a compact parser')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 0
  function word() {
    const v = view.getUint32(offset, true)
    offset += 4
    return v
  }
  if (word() !== 0x31304644) throw Error('Expected DF01')
  const length = word(),
    embedding = word(),
    width = word(),
    depth = word()
  if (
    length < 2 ||
    length > 32000 ||
    embedding < 1 ||
    embedding > 64 ||
    width < 8 ||
    width > 128 ||
    depth < 1 ||
    depth > 6
  )
    throw Error('Invalid parser dimensions')
  const vocab = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(offset, offset + length))
  )
  offset += length
  if (
    !Array.isArray(vocab) ||
    vocab.length > 1024 ||
    vocab.some((t) => typeof t !== 'string' || t.length > 64) ||
    new Set(vocab).size !== vocab.length
  )
    throw Error('Unexpected vocabulary')
  const dict = new Map(vocab.map((s, i) => [s, i + 1]))
  function floats(n) {
    const v = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      v[i] = view.getFloat32(offset, true)
      offset += 4
      if (!Number.isFinite(v[i]) || Math.abs(v[i]) > 100) throw Error('Invalid float')
    }
    return v
  }
  function layer(h, w, bias = true) {
    const scale = floats(h)
    const b = bias ? floats(h) : null
    const values = new Float32Array(h * w)
    for (let i = 0; i < h; i++) {
      if (scale[i] <= 0) throw Error('Invalid scale')
      for (let j = 0; j < w; j++) values[i * w + j] = view.getInt8(offset++) * scale[i]
    }
    return { values, b, h, w }
  }
  const words = layer(dict.size + 1, embedding, false).values
  const lift = layer(width, embedding + 15)
  const blocks = Array.from({ length: depth }, () => layer(width, width * 3))
  const roles = layer(11, width),
    decision = layer(9, width)
  if (offset !== bytes.length) throw Error('Extra bytes after parser weights')
  return { dict, embedding, words, lift, blocks, roles, decision }
}

function linear(x, { values, b, h, w }, relu = false, previous = null) {
  const result = new Float32Array(h)
  let k = 0
  for (let i = 0; i < h; i++) {
    let value = b[i]
    for (let j = 0; j < w; j++) value += values[k++] * x[j]
    if (previous) value += previous[i]
    result[i] = relu && value < 0 ? 0 : value
  }
  return result
}

export function score(weights, input) {
  const { dict, embedding, words, lift, blocks, roles, decision } = weights
  const width = lift.h
  const vec = new Float32Array(lift.w)
  let rows = indices(input, dict).map(([key, ...values]) => {
    vec.set(words.subarray(key * embedding, (key + 1) * embedding))
    vec.set(values, embedding)
    return linear(vec, lift, true)
  })
  const pad = new Float32Array(width)
  const context = new Float32Array(width * 3)
  const dilation = [1, 1, 2, 3, 5, 8]
  for (let k = 0; k < blocks.length; k++) {
    const step = dilation[k]
    rows = rows.map((row, i) => {
      context.set(rows[i - step] ?? pad)
      context.set(row, width)
      context.set(rows[i + step] ?? pad, width * 2)
      return linear(context, blocks[k], true, row)
    })
  }
  const best = new Float32Array(9).fill(-Infinity)
  const tags = rows.map((row) => {
    const logits = linear(row, decision)
    for (let i = 0; i < best.length; i++) best[i] = Math.max(best[i], logits[i])
    return linear(row, roles)
  })
  if (!best.every(Number.isFinite) || tags.some((v) => !v.every(Number.isFinite)))
    throw Error('Invalid parser logits')
  return { tags, operations: best.slice(0, 6), sizes: best.slice(6) }
}
