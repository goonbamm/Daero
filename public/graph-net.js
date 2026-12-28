// Browser inference for the graph model's single post-norm Transformer block.
const D = 32
const HEAD = 16
const LIMIT = 48
const numeric = (word) => /^\d/.test(word)

function features(token) {
  const word = '^' + (numeric(token) ? '#' : token.slice(0, 18)) + '$'
  const ids = []
  for (let n = 1; n <= 3; n++) {
    // Boundary markers occur only in bigrams and trigrams.
    const skip = n === 1 ? 1 : 0
    for (let i = skip; i + n <= word.length - skip; i++) {
      let hash = 2166136261
      for (let j = i; j < i + n; j++) hash = Math.imul(hash ^ word.charCodeAt(j), 16777619)
      ids.push(1 + ((hash >>> 0) % 8191))
    }
  }
  return ids
}

export function encode(text) {
  const tokens = []
  if (typeof text === 'string') {
    const input = text
      .normalize('NFC')
      .toLowerCase()
      .replace(/(?<=\d),(?=\d)/g, '')
    for (const [word] of input.matchAll(/[가-힣a-z]+|[0-9]+(?:\.[0-9]+)?/g)) {
      tokens.push(word)
      if (tokens.length === LIMIT) break
    }
  }
  const words = tokens.map(features)
  // Keep actual values out of the embeddings. The adjacent words let each
  // number compete for a role, even in prompts containing multiple literals.
  const ids = tokens.map((word, i) =>
    numeric(word)
      ? words[i].concat(words[i - 1] ?? [], words[i + 1] ?? [], words[i + 2] ?? [])
      : words[i]
  )
  return { tokens, ids }
}

// All projections and attention heads use contiguous rows with widths divisible by eight.
function dot(a, i, b, j, width) {
  let sum = 0
  for (const end = i + width; i < end; i += 8, j += 8) {
    sum +=
      a[i] * b[j] +
      a[i + 1] * b[j + 1] +
      a[i + 2] * b[j + 2] +
      a[i + 3] * b[j + 3] +
      a[i + 4] * b[j + 4] +
      a[i + 5] * b[j + 5] +
      a[i + 6] * b[j + 6] +
      a[i + 7] * b[j + 7]
  }
  return sum
}

function linear({ weight, bias, width }, x, offset, out, start = 0) {
  for (let i = 0; i < bias.length; i++)
    out[start + i] = bias[i] + dot(weight, i * width, x, offset, width)
}

function normalize({ weight, bias }, x, offset, residual) {
  let mean = 0
  for (let j = 0; j < D; j++) mean += x[offset + j] += residual[j]
  mean /= D
  let variance = 0
  for (let j = 0; j < D; j++) variance += (x[offset + j] - mean) ** 2
  const scale = 1 / Math.sqrt(variance / D + 1e-5)
  for (let j = 0; j < D; j++) x[offset + j] = (x[offset + j] - mean) * scale * weight[j] + bias[j]
}

function build({ weights, labels, slots }) {
  function unpack(name, ...dims) {
    const [shape, scale, data] = weights[name]
    const bytes = atob(data)
    if (
      shape.length !== dims.length ||
      dims.some((d, i) => shape[i] !== d) ||
      bytes.length !== dims.reduce((a, b) => a * b) ||
      !Number.isFinite(scale)
    )
      throw new Error('Invalid graph weight: ' + name)
    return { bytes, scale }
  }
  function tensor(name, ...dims) {
    const { bytes, scale } = unpack(name, ...dims)
    const values = new Float32Array(bytes.length)
    for (let i = 0; i < values.length; i++) values[i] = ((bytes.charCodeAt(i) << 24) >> 24) * scale
    return values
  }
  const layer = (name, rows, width, separator = '.') => ({
    weight: tensor(name + separator + 'weight', rows, width),
    bias: tensor(name + separator + 'bias', rows),
    width,
  })
  const norm = (name) => ({ weight: tensor(name + '.weight', D), bias: tensor(name + '.bias', D) })
  // The embedding table dominates the model. Accumulate its signed bytes
  // directly and apply the shared quantization scale once per token.
  const { bytes: embed, scale: embedScale } = unpack('embed.weight', 8192, D)
  const position = tensor('pos.weight', LIMIT, D)
  const input = layer('block.self_attn.in_proj', 3 * D, D, '_')
  const output = layer('block.self_attn.out_proj', D, D)
  const norm1 = norm('block.norm1')
  const up = layer('block.linear1', 64, D)
  const down = layer('block.linear2', D, 64)
  const norm2 = norm('block.norm2')
  const head = layer('head', labels.length, D)
  const point = layer('point', slots.length, D)

  // Reuse private scratch space across synchronous predictions. Only the first
  // count rows participate in attention and pooling, so padding is unnecessary.
  const x = new Float32Array(LIMIT * D)
  const qkv = new Float32Array(LIMIT * 3 * D)
  const heads = new Float32Array(D)
  const ff = new Float32Array(64)
  const out = new Float32Array(D)
  const logits = new Float64Array(LIMIT)

  function attend(t, count) {
    heads.fill(0)
    for (let h = 0; h < D; h += HEAD) {
      let max = -Infinity
      for (let i = 0; i < count; i++) {
        logits[i] = dot(qkv, t * 3 * D + h, qkv, i * 3 * D + D + h, HEAD) / Math.sqrt(HEAD)
        max = Math.max(max, logits[i])
      }
      let mass = 0
      for (let i = 0; i < count; i++) mass += logits[i] = Math.exp(logits[i] - max)
      for (let i = 0; i < count; i++) {
        const p = logits[i] / mass
        for (let j = h; j < h + HEAD; j++) heads[j] += p * qkv[i * 3 * D + 2 * D + j]
      }
    }
    linear(output, heads, 0, out)
    normalize(norm1, x, t * D, out)
    linear(up, x, t * D, ff)
    for (let j = 0; j < ff.length; j++) ff[j] = Math.max(0, ff[j])
    linear(down, ff, 0, out)
    normalize(norm2, x, t * D, out)
  }

  return function run(tokens, ids) {
    const count = tokens.length
    const candidates = []
    x.fill(0, 0, count * D)
    for (let t = 0; t < count; t++) {
      if (numeric(tokens[t])) candidates.push(t)
      const offset = t * D
      for (const id of ids[t]) {
        for (let j = 0; j < D; j++) x[offset + j] += (embed.charCodeAt(id * D + j) << 24) >> 24
      }
      const scale = embedScale / Math.sqrt(ids[t].length)
      for (let j = offset; j < offset + D; j++) x[j] = x[j] * scale + position[j]
      // PyTorch packs Q, K and V consecutively along the output axis.
      linear(input, x, offset, qkv, t * 3 * D)
    }
    for (let t = 0; t < count; t++) attend(t, count)

    const scores = {}
    for (let k = 0; k < labels.length; k++) {
      let max = -Infinity
      for (let t = 0; t < count; t++) {
        logits[t] = head.bias[k] + dot(head.weight, k * D, x, t * D, D)
        max = Math.max(max, logits[t])
      }
      let mass = 0
      for (let t = 0; t < count; t++) mass += Math.exp(logits[t] - max)
      scores[labels[k]] = 1 / (1 + Math.exp(-(max + Math.log(mass))))
    }

    const numbers = {}
    const pointerScores = {}
    for (let k = 0; k < slots.length; k++) {
      // NONE has a fixed logit of zero and competes only with numeric tokens.
      let best = -1
      let max = 0
      for (const t of candidates) {
        logits[t] = point.bias[k] + dot(point.weight, k * D, x, t * D, D)
        if (logits[t] > max) {
          best = t
          max = logits[t]
        }
      }
      let mass = Math.exp(-max)
      for (const t of candidates) mass += Math.exp(logits[t] - max)
      if (best >= 0) numbers[slots[k]] = Number(tokens[best])
      pointerScores[slots[k]] = 1 / mass
    }
    return { scores, numbers, pointerScores }
  }
}

export function createGraphNetwork(model) {
  let run
  return function predict(text) {
    const { tokens, ids } = encode(text)
    if (!tokens.length) return { scores: {}, numbers: {}, pointerScores: {} }
    run ??= build(model)
    return run(tokens, ids)
  }
}
