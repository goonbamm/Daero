// CPU inference for a post-norm PyTorch Transformer. All learned tensors are
// private to one model, and every call to encode owns its attention caches.
const D = 48
const HEAD = 16
const vector = (n = D) => new Float32Array(n)

// All input dimensions are multiples of eight. Keep the matrix and attention
// rows contiguous so the dot products don't need sliced input arrays.
function dot(a, start, b, offset, size) {
  let total = 0
  for (let i = start, j = offset; i < start + size; i += 8, j += 8) {
    total +=
      a[i] * b[j] +
      a[i + 1] * b[j + 1] +
      a[i + 2] * b[j + 2] +
      a[i + 3] * b[j + 3] +
      a[i + 4] * b[j + 4] +
      a[i + 5] * b[j + 5] +
      a[i + 6] * b[j + 6] +
      a[i + 7] * b[j + 7]
  }
  return total
}

function linear(layer, x, out, offset = 0) {
  const { weight, bias, width } = layer
  for (let i = 0; i < bias.length; i++)
    out[offset + i] = bias[i] + dot(weight, i * width, x, 0, width)
}

// Apply the residual and LayerNorm in-place. PyTorch uses population variance.
function normalize({ weight, bias }, x, residual) {
  let mean = 0
  for (let i = 0; i < D; i++) mean += x[i] += residual[i]
  mean /= D
  let variance = 0
  for (let i = 0; i < D; i++) variance += (x[i] - mean) ** 2
  const inv = 1 / Math.sqrt(variance / D + 1e-5)
  for (let i = 0; i < D; i++) x[i] = (x[i] - mean) * inv * weight[i] + bias[i]
}

function allocateKV(n) {
  return { keys: vector(n * D), values: vector(n * D) }
}
function appendKV({ key, value }, x, cache, pos) {
  linear(key, x, cache.keys, pos * D)
  linear(value, x, cache.values, pos * D)
}
function buildKV(layer, rows) {
  const cache = allocateKV(rows.length)
  for (let i = 0; i < rows.length; i++) appendKV(layer, rows[i], cache, i)
  return cache
}

function attend(layer, { keys, values }, count, x, tmp) {
  const { q, scores, heads, out } = tmp
  linear(layer.query, x, q)
  for (let h = 0; h < D; h += HEAD) {
    let max = -Infinity
    for (let i = 0; i < count; i++) {
      const logit = dot(keys, i * D + h, q, h, HEAD) / Math.sqrt(HEAD)
      scores[i] = logit
      if (logit > max) max = logit
    }
    let mass = 0
    for (let i = 0; i < count; i++) mass += scores[i] = Math.exp(scores[i] - max)
    heads.fill(0, h, h + HEAD)
    for (let i = 0; i < count; i++) {
      const p = scores[i] / mass
      for (let j = h; j < h + HEAD; j++) heads[j] += p * values[i * D + j]
    }
  }
  linear(layer.output, heads, out)
  normalize(layer.norm, x, out)
}

function feed(layer, x, { ff, out }) {
  linear(layer.up, x, ff)
  for (let i = 0; i < ff.length; i++) ff[i] = Math.max(0, ff[i])
  linear(layer.down, ff, out)
  normalize(layer.norm, x, out)
}

export function createNetwork(model) {
  const tensors = Object.create(null)
  for (const [name, [shape, scale, base64]] of Object.entries(model.weights)) {
    const bytes = atob(base64)
    if (shape.reduce((a, n) => a * n, 1) !== bytes.length || !Number.isFinite(scale))
      throw new Error('Invalid Transformer weight: ' + name)
    const w = vector(bytes.length)
    for (let i = 0; i < w.length; i++) w[i] = ((bytes.charCodeAt(i) << 24) >> 24) * scale
    tensors[name] = w
  }
  const get = (name) => tensors[name + '.weight']
  const layer = (name) => ({
    weight: get(name),
    bias: tensors[name + '.bias'],
    width: model.weights[name + '.weight'][0][1],
  })
  function block(name, decoder) {
    const part = (suffix) => layer(name + '.' + suffix)
    function attention(suffix, norm) {
      const prefix = name + '.' + suffix + '.in_proj_'
      // PyTorch concatenates Q, K and V along the output axis.
      const split = (i) => ({
        weight: tensors[prefix + 'weight'].subarray(i * D * D, (i + 1) * D * D),
        bias: tensors[prefix + 'bias'].subarray(i * D, (i + 1) * D),
        width: D,
      })
      return {
        query: split(0),
        key: split(1),
        value: split(2),
        output: part(suffix + '.out_proj'),
        norm: part(norm),
      }
    }
    return {
      self: attention('self_attn', 'norm1'),
      cross: decoder ? attention('multihead_attn', 'norm2') : null,
      up: part('linear1'),
      down: part('linear2'),
      norm: part(decoder ? 'norm3' : 'norm2'),
    }
  }
  const enc = block('enc.layers.0', false)
  const dec = [block('dec.layers.0', true), block('dec.layers.1', true)]
  const lm = layer('lm'),
    ptr = layer('ptr')
  const ch = get('charEmbed'),
    bi = get('biEmbed'),
    tokens = get('outEmbed')
  const source = get('srcPos'),
    target = get('tgtPos')
  const limit = target.length / D

  return function encode(chars, bis) {
    const n = chars.length
    if (!n || bis.length !== n || n * D > source.length)
      throw new RangeError('Invalid source length')
    const tmp = {
      ff: vector(enc.up.bias.length),
      scores: vector(Math.max(n, limit)),
      q: vector(),
      heads: vector(),
      out: vector(),
    }
    const rows = Array.from({ length: n }, (_, i) => {
      const x = vector()
      for (let j = 0; j < D; j++)
        x[j] = ch[chars[i] * D + j] + bi[bis[i] * D + j] + source[i * D + j]
      return x
    })
    const memory = buildKV(enc.self, rows)
    for (const row of rows) {
      attend(enc.self, memory, n, row, tmp)
      feed(enc, row, tmp)
    }
    const layers = dec.map((layer) => ({
      layer,
      history: allocateKV(limit),
      cross: buildKV(layer.cross, rows),
    }))
    const x = vector()
    let pos = 0
    return function step(id) {
      if (pos >= limit || !Number.isInteger(id) || id < 0 || id * D >= tokens.length)
        throw new RangeError('Invalid decoder step')
      for (let j = 0; j < D; j++) x[j] = tokens[id * D + j] + target[pos * D + j]
      for (const { layer, history, cross } of layers) {
        appendKV(layer.self, x, history, pos)
        attend(layer.self, history, pos + 1, x, tmp)
        attend(layer.cross, cross, n, x, tmp)
        feed(layer, x, tmp)
      }
      pos++
      const base = lm.bias.length
      const logits = vector(base + n)
      linear(lm, x, logits)
      linear(ptr, x, tmp.q)
      for (let i = 0; i < n; i++) logits[base + i] = dot(rows[i], 0, tmp.q, 0, D) / Math.sqrt(D)
      return logits
    }
  }
}
