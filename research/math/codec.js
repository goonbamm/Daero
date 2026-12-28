// DA1 + revision byte, a little-endian Float64 scale, then sparse rows.
// Every retained ID has six signed 8-bit values for the pair orientations.
const version = 0x31414401
const width = 10
export function pack(weights, cutoff = 15) {
  let peak = 0
  for (const row of weights.values()) for (const v of row) peak = Math.max(peak, Math.abs(v))
  if (!(peak > 0 && Number.isFinite(peak))) throw Error('Empty model')
  const data = new Uint8Array(12 + weights.size * width)
  const view = new DataView(data.buffer)
  view.setUint32(0, version)
  view.setFloat64(4, peak / 127, true)
  let cursor = 12
  for (const [key, row] of weights) {
    const z = Int8Array.from(row, (w) => Math.round((w * 127) / peak))
    if (!z.some((w) => Math.abs(w) > cutoff)) continue
    view.setUint32(cursor, key, true)
    data.set(z, cursor + 4)
    cursor += width
  }
  return data.slice(0, cursor)
}
export function unpack(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 22 || (bytes.length - 12) % width)
    throw Error('Invalid model length')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const scale = view.getFloat64(4, true)
  if (view.getUint32(0) !== version || !(Number.isFinite(scale) && scale > 0))
    throw Error('Invalid model header')
  const result = new Map()
  for (let p = 12; p < bytes.length; p += width) {
    const id = view.getUint32(p, true)
    if (result.has(id)) throw Error('Duplicate feature')
    const row = new Float64Array(6)
    for (let k = 0; k < 6; k++) row[k] = view.getInt8(p + 4 + k) * scale
    result.set(id, row)
  }
  return result
}
