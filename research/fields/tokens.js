// The parser receives just the user's sentence. The same token offsets
// are used to label training spans and copy new words at inference time.
export const ops = ['list', 'max', 'min', 'count', 'sum', 'mean']
export const comparisons = ['=', '>', '<', '>=', '<=']
export function analyze(question) {
  if (
    typeof question !== 'string' ||
    question.length > 256 ||
    /[\p{Cc}\p{Zl}\p{Zp}]/u.test(question)
  )
    return null
  const text = question.normalize().trim().replace(/\s+/gu, ' ')
  if (!text || text.length > 180) return null
  // Hangul particles attach to open-ended user terms. Use individual
  // syllables in that script. Keep Latin letters and digits in word units.
  const tokens = Array.from(text.matchAll(/[A-Za-z0-9]+|[^\s]/gu), (m) => ({
    raw: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }))
  if (tokens.length < 3 || tokens.length > 64) return null
  return { text, tokens }
}
export const word = (t) => t.raw.toLowerCase()
export const numeric = (s) => /^(?:0|[1-9][0-9]{0,7})(?:\.[0-9]{1,4})?$/.test(s)
export const field = (s) =>
  typeof s === 'string' &&
  s.length <= 24 &&
  /^[a-zA-Z가-힣][A-Za-z0-9가-힣]*(?:[ -][A-Za-z0-9가-힣]+){0,4}$/.test(s)
export const literal = (s) =>
  typeof s === 'string' &&
  s.length <= 40 &&
  /^[A-Za-z0-9가-힣]+(?:[ .'-][A-Za-z0-9가-힣]+){0,5}$/.test(s)

// Static, local shape features complement the learned word embedding.
export function shape({ tokens }, i) {
  const t = tokens[i],
    s = t.raw
  return [
    +/^[0-9]+$/.test(s),
    +/[0-9]/.test(s),
    +/[A-Z]/.test(s),
    +/[a-z]/.test(s),
    +/^[A-Z]/.test(s),
    +/^[가-힣]$/.test(s),
    +/^[^A-Za-z0-9가-힣]$/u.test(s),
    +(s.length === 1),
    Math.min(1, s.length / 10),
    +(i === 0),
    +(i === tokens.length - 1),
    +(i > 0 && tokens[i - 1].end === t.start),
    +(tokens[i + 1]?.start === t.end),
    Math.min(1, i / 15),
    Math.min(1, (tokens.length - i - 1) / 15),
  ]
}

export function indices(example, dict) {
  return example.tokens.map((t, i) => [dict.get(word(t)) ?? 0, ...shape(example, i)])
}
