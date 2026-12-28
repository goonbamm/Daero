// One post-norm encoder and one parallel query decoder. The vocabulary,
// grammar and selection policy live outside this raw-logit network.
import { encode } from './graph-net.js'

const D = 32
const EMBED = 24
const HEAD = 16
const LIMIT = 48
const SLOTS = 16

// Every dot product is over a row of width 16, 24, 32 or 64.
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
  for (let j = 0; j < D; j++) {
    x[offset + j] += residual[j]
    mean += x[offset + j]
  }
  mean /= D
  let variance = 0
  for (let j = 0; j < D; j++) variance += (x[offset + j] - mean) ** 2
  const scale = 1 / Math.sqrt(variance / D + 1e-5)
  for (let j = 0; j < D; j++) x[offset + j] = (x[offset + j] - mean) * scale * weight[j] + bias[j]
}

function build({ weights }) {
  function tensor(name, ...dims) {
    const [shape, scale, data] = weights[name]
    const bytes = atob(data)
    if (
      shape.length !== dims.length ||
      dims.some((d, i) => d !== shape[i] || !Number.isInteger(d) || d < 1) ||
      bytes.length !== dims.reduce((a, b) => a * b) ||
      !Number.isFinite(scale)
    )
      throw new Error('Invalid wiring weight: ' + name)
    const values = new Float32Array(bytes.length)
    for (let i = 0; i < bytes.length; i++) values[i] = ((bytes.charCodeAt(i) << 24) >> 24) * scale
    return values
  }
  const layer = (name, rows, width, bias = true) => ({
    weight: tensor(name + '.weight', rows, width),
    bias: bias ? tensor(name + '.bias', rows) : new Float32Array(rows),
    width,
  })
  const norm = (name) => ({ weight: tensor(name + '.weight', D), bias: tensor(name + '.bias', D) })
  function attention(name, normName) {
    // PyTorch packs Q, K and V consecutively along the output axis. Split them
    // so cross-attention can use query slots for Q and source tokens for K,V.
    const weight = tensor(name + '.in_proj_weight', 3 * D, D)
    const bias = tensor(name + '.in_proj_bias', 3 * D)
    const part = (i) => ({
      weight: weight.subarray(i * D * D, (i + 1) * D * D),
      bias: bias.subarray(i * D, (i + 1) * D),
      width: D,
    })
    return {
      q: part(0),
      k: part(1),
      v: part(2),
      out: layer(name + '.out_proj', D, D),
      norm: norm(normName),
    }
  }
  const feedForward = (name, normName) => ({
    up: layer(name + '.linear1', 64, D),
    down: layer(name + '.linear2', D, 64),
    norm: norm(normName),
  })
  const embed = tensor('embed.weight', 8192, EMBED)
  const project = layer('project', D, EMBED, false)
  const position = tensor('pos.weight', LIMIT, D)
  const encoder = attention('block.self_attn', 'block.norm1')
  const encoderFF = feedForward('block', 'block.norm2')
  const queries = tensor('query.weight', SLOTS, D)
  const self = attention('decoder.self_attn', 'decoder.norm1')
  const cross = attention('decoder.multihead_attn', 'decoder.norm2')
  const decoderFF = feedForward('decoder', 'decoder.norm3')
  const classifier = (name) => layer(name, weights[name + '.weight'][0][0], D)
  const op = classifier('op')
  const scope = classifier('scope')
  const unit = classifier('unit')
  const pointer = (name) => layer(name, D, D, false)
  const start = pointer('start')
  const end = pointer('end')
  const args = [0, 1, 2].map((i) => pointer('args.' + i))

  // Private work buffers are reused synchronously. All returned rows are fresh.
  const x = new Float32Array(LIMIT * D)
  const z = new Float32Array(SLOTS * D)
  const pooled = new Float32Array(EMBED)
  const key = new Float32Array(LIMIT * D)
  const value = new Float32Array(LIMIT * D)
  const query = new Float32Array(D)
  const logits = new Float64Array(LIMIT)
  const heads = new Float32Array(D)
  const ff = new Float32Array(64)
  const out = new Float32Array(D)

  function attend(layer, target, rows, source, count) {
    // Cache all keys and values before mutating the first self-attention row.
    for (let t = 0; t < count * D; t += D) {
      linear(layer.k, source, t, key, t)
      linear(layer.v, source, t, value, t)
    }
    for (let t = 0; t < rows * D; t += D) {
      linear(layer.q, target, t, query)
      heads.fill(0)
      for (let h = 0; h < D; h += HEAD) {
        let max = -Infinity
        for (let i = 0; i < count; i++) {
          logits[i] = dot(query, h, key, i * D + h, HEAD) / Math.sqrt(HEAD)
          max = Math.max(max, logits[i])
        }
        let mass = 0
        for (let i = 0; i < count; i++) mass += logits[i] = Math.exp(logits[i] - max)
        for (let i = 0; i < count; i++) {
          const p = logits[i] / mass
          for (let j = h; j < h + HEAD; j++) heads[j] += p * value[i * D + j]
        }
      }
      linear(layer.out, heads, 0, out)
      normalize(layer.norm, target, t, out)
    }
  }

  function activate(layer, target, rows) {
    for (let t = 0; t < rows * D; t += D) {
      linear(layer.up, target, t, ff)
      for (let j = 0; j < ff.length; j++) ff[j] = Math.max(0, ff[j])
      linear(layer.down, ff, 0, out)
      normalize(layer.norm, target, t, out)
    }
  }

  function classify(layer) {
    const rows = []
    for (let i = 0; i < SLOTS; i++) {
      const row = []
      linear(layer, z, i * D, row)
      rows.push(row)
    }
    return rows
  }

  function point(layer, target, count) {
    const rows = []
    for (let i = 0; i < SLOTS; i++) {
      linear(layer, z, i * D, out)
      const row = []
      for (let j = 0; j < count; j++) row.push(dot(out, 0, target, j * D, D) / Math.sqrt(D))
      rows.push(row)
    }
    return rows
  }

  // The first decoder self-attention sees only fixed learned queries.
  attend(self, queries, SLOTS, queries, SLOTS)
  return function run(tokens, ids) {
    const count = tokens.length
    for (let t = 0; t < count; t++) {
      pooled.fill(0)
      for (const id of ids[t]) {
        for (let j = 0; j < EMBED; j++) pooled[j] += embed[id * EMBED + j]
      }
      const scale = 1 / Math.sqrt(ids[t].length)
      for (let j = 0; j < EMBED; j++) pooled[j] *= scale
      linear(project, pooled, 0, x, t * D)
      for (let j = t * D; j < (t + 1) * D; j++) x[j] += position[j]
    }
    attend(encoder, x, count, x, count)
    activate(encoderFF, x, count)
    z.set(queries)
    attend(cross, z, SLOTS, x, count)
    activate(decoderFF, z, SLOTS)
    return {
      tokens,
      op: classify(op),
      scope: classify(scope),
      unit: classify(unit),
      start: point(start, x, count),
      end: point(end, x, count),
      args: args.map((layer) => point(layer, z, SLOTS)),
    }
  }
}

export function createWiringNetwork(model) {
  let run
  return function predict(text) {
    const { tokens, ids } = encode(text)
    if (!tokens.length)
      return { tokens, op: [], scope: [], unit: [], start: [], end: [], args: [[], [], []] }
    run ??= build(model)
    return run(tokens, ids)
  }
}
