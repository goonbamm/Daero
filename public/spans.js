// A phrase can express several semantic properties. Normalize over a span,
// then max-pool per property. Evidence for an early verb survives a later
// qualifier without needing a complete sentence in the training corpus.
export const compact = (text) =>
  text
    .normalize()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
const width = 12
function sounds(text) {
  // A low-weight second channel shares Korean initials and vowels between
  // recognition variants with different final consonants.
  return text.replace(/[가-힣]/g, (c) => {
    const n = c.charCodeAt(0) - 44032
    const syllable = Math.floor(n / 28)
    const vowel = syllable % 21
    return String.fromCharCode(44032 + 28 * (syllable - (vowel === 5 ? 4 : 0)))
  })
}
function extend(raw, sound, lo, hi, add) {
  for (let n = 2; n <= 5 && n <= hi - lo; n++) {
    const token = raw.slice(hi - n, hi)
    add(token, n === 2 ? 1 : n === 3 ? 1.35 : 1.1)
    if (n <= 4) add('~' + sound.slice(hi - n, hi), n === 2 ? 0.45 : 0.7)
  }
}
export function vector(text) {
  const raw = compact(text)
  if (raw.length < 2 || raw.length > width) throw new Error('Bad span size ' + text)
  const sound = sounds(raw),
    map = new Map()
  let norm = 0
  function add(key, value) {
    if (map.has(key)) return
    map.set(key, value)
    norm += value ** 2
  }
  for (let i = 2; i <= raw.length; i++) extend(raw, sound, 0, i, add)
  for (const [k, v] of map) map.set(k, v / Math.sqrt(norm))
  return map
}
export function spans(model, text) {
  const raw = compact(text)
  const sound = sounds(raw)
  const { targets, sparse } = model
  const size = targets.length
  const best = new Float64Array(size),
    scores = new Float64Array(size)
  const at = new Array(size)
  const seen = new Set(),
    touched = []
  let norm
  const add = (key, value) => {
    if (seen.has(key)) return
    seen.add(key)
    norm += value * value
    const pairs = sparse[key]
    if (!Array.isArray(pairs)) return
    for (let i = 0; i < pairs.length; i += 2) {
      const k = pairs[i]
      if (scores[k] === 0) touched.push(k)
      scores[k] += pairs[i + 1] * value
    }
  }
  for (let start = 0; start < raw.length - 1; start++) {
    if (!/[가-힣]/.test(raw[start])) continue
    seen.clear()
    touched.length = 0
    scores.fill(0)
    norm = 0
    for (let end = start + 2; end <= Math.min(raw.length, start + width); end++) {
      extend(raw, sound, start, end, add)
      const scale = 1 / (256 * Math.sqrt(norm))
      for (const k of touched) {
        const value = scores[k] * scale
        if (value <= best[k]) continue
        best[k] = value
        at[k] = [start, end]
      }
    }
  }
  const result = new Map()
  for (let i = 0; i < size; i++)
    if (best[i] >= 0.4)
      result.set(targets[i], {
        value: Math.min(1, best[i]),
        start: at[i][0],
        end: at[i][1],
        phrase: raw.slice(...at[i]),
      })
  return result
}
