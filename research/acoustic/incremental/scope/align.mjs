// Locate the unpadded synthetic reference in a resampled microphone stream.
// This calculation happens only after inference and uses no model output.
export const minCorrelation = 0.7
export function align(reference, input) {
  const samples = (buf) => {
    const out = new Float64Array(buf.length / 2)
    for (let i = 0; i < out.length; i++) out[i] = buf.readInt16LE(i * 2)
    return out
  }
  const x = samples(reference)
  const y = samples(input)
  const score = (lag, start, end, stride) => {
    let xx = 0,
      yy = 0,
      xy = 0
    for (let i = start; i < end; i += stride) {
      const a = x[i],
        b = y[i + lag] ?? 0
      xx += a * a
      yy += b * b
      xy += a * b
    }
    return xx && yy ? xy / Math.sqrt(xx * yy) : 0
  }
  // Align the last 800 ms. Browser capture can slip at the beginning or
  // in the middle. Measure whole-signal similarity at this offset as well.
  const start = Math.max(0, x.length - 12800)
  const best = []
  for (let lag = -3200; lag <= 19200; lag++) {
    const s = score(lag, start, x.length, 37)
    if (best.length === 8 && s <= best[7].s) continue
    best.push({ lag, s })
    best.sort((a, b) => b.s - a.s)
    if (best.length > 8) best.pop()
  }
  let correlation = -Infinity,
    offset = 0
  for (const { lag } of best) {
    const tail = score(lag, start, x.length, 1)
    if (tail > correlation) {
      correlation = tail
      offset = lag
    }
  }
  const end = x.length + offset
  return {
    offset,
    correlation,
    fullCorrelation: score(offset, 0, x.length, 1),
    endPacket:
      correlation >= minCorrelation && end > 1280 && end <= y.length ? Math.ceil(end / 1280) : null,
  }
}
