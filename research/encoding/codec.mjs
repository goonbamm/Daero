// Byte BPE. Each merge only references older entries, decoding needs no model.
export function vocabulary(merges) {
  const bytes = Array.from({ length: 256 }, (_, i) => Uint8Array.of(i))
  const ranks = new Map()
  for (const [a, b] of merges) {
    if (!bytes[a] || !bytes[b] || bytes[a].length + bytes[b].length > 24 || bytes.length >= 2048)
      throw Error('bad merge')
    ranks.set(a * 2048 + b, bytes.length)
    bytes.push(Uint8Array.from([...bytes[a], ...bytes[b]]))
  }
  function tokenize(input) {
    let ids = Array.from(input)
    while (ids.length > 1) {
      let best = Infinity
      for (let j = 1; j < ids.length; j++) {
        const rank = ranks.get(ids[j - 1] * 2048 + ids[j])
        if (rank < best) best = rank
      }
      if (!Number.isFinite(best)) break
      const next = []
      for (let j = 0; j < ids.length; j++) {
        if (ranks.get(ids[j] * 2048 + ids[j + 1]) === best && j + 1 < ids.length) {
          next.push(best)
          j++
        } else next.push(ids[j])
      }
      ids = next
    }
    return ids
  }
  function detokenize(ids) {
    let n = 0
    for (const id of ids) {
      if (!bytes[id] || (n += bytes[id].length) > 65536) throw Error('bad token sequence')
    }
    const out = new Uint8Array(n)
    let p = 0
    for (const id of ids) {
      out.set(bytes[id], p)
      p += bytes[id].length
    }
    return out
  }
  return { tokenize, detokenize, size: bytes.length }
}
// Two byte length followed by little-endian 11-bit IDs. Book selected per deployment.
export function pack(ids) {
  if (ids.length > 65535) throw Error('too long')
  const out = new Uint8Array(2 + Math.ceil((ids.length * 11) / 8))
  out[0] = ids.length
  out[1] = ids.length >> 8
  let acc = 0,
    bits = 0,
    pos = 2
  for (const id of ids) {
    if (!Number.isInteger(id) || id < 0 || id >= 2048) throw Error('invalid id')
    acc |= id << bits
    bits += 11
    while (bits >= 8) {
      out[pos++] = acc
      acc >>>= 8
      bits -= 8
    }
  }
  if (bits) out[pos] = acc
  return out
}
export function unpack(bytes) {
  const n = bytes[0] + 256 * bytes[1]
  if (bytes.length !== 2 + Math.ceil((n * 11) / 8)) throw Error('bad length')
  const ids = []
  let acc = 0,
    bits = 0,
    pos = 2
  for (let i = 0; i < n; i++) {
    while (bits < 11) {
      acc |= bytes[pos++] << bits
      bits += 8
    }
    ids.push(acc & 2047)
    acc >>>= 11
    bits -= 11
  }
  if (acc !== 0) throw Error('nonzero padding')
  return ids
}
