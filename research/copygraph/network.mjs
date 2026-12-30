// Inference-only CPU implementation of model.py. Row-major, no JS dependencies.
const d = 48
const heads = 4
const width = d / heads
const scale = 1 / Math.sqrt(width)
const vector = (a) => Float64Array.from(a.flat())

// Each input width (16, 48, 96) is divisible by four.
function linear(weights, name, sep = '.') {
  const rows = weights[name + sep + 'weight']
  const w = vector(rows)
  const b = vector(weights[name + sep + 'bias'])
  const m = rows[0].length
  const out = b.length
  return (x, y = new Float64Array((x.length / m) * out)) => {
    let offset = 0
    // 2 tokens x 4 output channels reuse activations and weights.
    // Handle odd output widths and an odd final token below.
    let base = 0
    for (; base + 2 * m <= x.length; base += 2 * m) {
      let k = 0,
        j = 0
      for (; j + 4 <= out; j += 4) {
        let y00 = b[j]
        let y01 = b[j + 1]
        let y02 = b[j + 2]
        let y03 = b[j + 3]
        let y10 = b[j]
        let y11 = b[j + 1]
        let y12 = b[j + 2]
        let y13 = b[j + 3]
        for (let t = base; t < base + m; t++, k++) {
          const w0 = w[k]
          const w1 = w[k + m]
          const w2 = w[k + 2 * m]
          const w3 = w[k + 3 * m]
          const x0 = x[t]
          y00 += x0 * w0
          y01 += x0 * w1
          y02 += x0 * w2
          y03 += x0 * w3
          const x1 = x[t + m]
          y10 += x1 * w0
          y11 += x1 * w1
          y12 += x1 * w2
          y13 += x1 * w3
        }
        y[offset] = y00
        y[offset + 1] = y01
        y[offset + 2] = y02
        y[offset + 3] = y03
        y[offset + out] = y10
        y[offset + out + 1] = y11
        y[offset + out + 2] = y12
        y[offset + out + 3] = y13
        k += 3 * m
        offset += 4
      }
      for (; j < out; j++) {
        for (let u = 0; u < 2; u++) {
          let y0 = b[j]
          for (let t = 0; t < m; t++) y0 += w[k + t] * x[base + u * m + t]
          y[offset + u * out] = y0
        }
        k += m
        offset++
      }
      offset += out
    }
    for (let i = base; i < x.length; i += m) {
      let k = 0
      for (let j = 0; j < out; j++) {
        let s = b[j]
        for (let t = i; t < i + m; t += 4, k += 4) {
          s += x[t] * w[k] + x[t + 1] * w[k + 1] + x[t + 2] * w[k + 2] + x[t + 3] * w[k + 3]
        }
        y[offset++] = s
      }
    }
    return y
  }
}

function residual(weights, name) {
  const a = vector(weights[name + '.weight'])
  const b = vector(weights[name + '.bias'])
  return (x, update) => {
    for (let i = 0; i < x.length; i += d) {
      let mean = 0,
        variance = 0
      for (let j = i; j < i + d; j++) mean += x[j] += update[j]
      mean /= d
      for (let j = i; j < i + d; j++) variance += (x[j] - mean) ** 2
      const inv = 1 / Math.sqrt(variance / d + 1e-5)
      for (let j = 0; j < d; j++) x[i + j] = (x[i + j] - mean) * inv * a[j] + b[j]
    }
  }
}

function attend(qkv, pad, out, tmp) {
  const n = pad.length
  for (let i = 0; i < n; i++) {
    for (let h = 0; h < d; h += width) {
      const q = i * 3 * d + h
      let max = -Infinity
      for (let j = 0; j < n; j++) {
        if (pad[j]) {
          tmp[j] = -Infinity
          continue
        }
        const k = j * 3 * d + d + h
        let s = 0
        for (let c = 0; c < width; c++) s += qkv[q + c] * qkv[k + c]
        tmp[j] = s * scale
        max = Math.max(max, tmp[j])
      }
      let total = 0
      for (let j = 0; j < n; j++) total += tmp[j] = Math.exp(tmp[j] - max)
      const base = i * d + h
      for (let j = 0; j < n; j++) {
        const p = tmp[j] / total
        const v = j * 3 * d + 2 * d + h
        for (let c = 0; c < width; c++) out[base + c] += p * qkv[v + c]
      }
    }
  }
}

function encoder(weights, index) {
  const p = 'enc.layers.' + index + '.'
  const project = linear(weights, p + 'self_attn.in_proj', '_')
  const output = linear(weights, p + 'self_attn.out_proj')
  const fc1 = linear(weights, p + 'linear1')
  const fc2 = linear(weights, p + 'linear2')
  const norm1 = residual(weights, p + 'norm1')
  const norm2 = residual(weights, p + 'norm2')
  return (x, pad) => {
    const a = new Float64Array(x.length)
    attend(project(x), pad, a, new Float64Array(pad.length))
    const update = output(a)
    norm1(x, update)
    const ff = fc1(x)
    for (let j = 0; j < ff.length; j++) if (ff[j] < 0) ff[j] = 0
    norm2(x, fc2(ff, update))
  }
}

export function network(weights) {
  const emb = vector(weights['emb.weight'])
  const tail = vector(weights['tail.weight'])
  const pos = linear(
    weights,
    'pos'
  )(vector(weights.wave.map((row) => [...row.map(Math.sin), ...row.map(Math.cos)])))
  const layers = [encoder(weights, 0), encoder(weights, 1)]
  const op = linear(weights, 'op')
  const qk = linear(weights, 'qk')
  const none = linear(weights, 'none')
  const bias = vector(weights['bias.weight'])
  const count = weights['op.bias'].length
  return function predict(features) {
    const n = features.length
    if (n > weights.wave.length) throw new RangeError('Too many tokens')
    const pad = features.map((x) => x[0] === 39)
    const x = new Float64Array(n * d)
    for (let i = 0; i < n; i++) {
      const [a, b] = features[i]
      for (let j = 0; j < d; j++) x[i * d + j] = emb[a * d + j] + tail[b * d + j] + pos[i * d + j]
    }
    for (const run of layers) run(x, pad)
    const logits = op(x),
      pair = qk(x),
      missing = none(x)
    const tags = [],
      scores = []
    for (let i = 0; i < n; i++) {
      let best = 0
      for (let j = 1; j < count; j++) if (logits[i * count + j] > logits[i * count + best]) best = j
      tags.push(best)
      const links = []
      for (let h = 0; h < 2; h++) {
        const row = [missing[2 * i + h]]
        const q = 96 * i + h * 24
        for (let j = 0; j < n; j++) {
          const k = 96 * j + 48 + h * 24
          let dot = 0
          for (let c = 0; c < 24; c++) dot += pair[q + c] * pair[k + c]
          row.push(pad[j] ? -1e4 : dot / 5 + bias[2 * weights.delta[i][j] + h])
        }
        links.push(row)
      }
      scores.push(links)
    }
    return { tags, scores }
  }
}
