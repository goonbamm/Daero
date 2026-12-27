// Shared by training and inference. Korean space boundaries are often unstable
// in recognition. English stems and character grams back off across inflections.
export function words(text) {
  return (
    text
      .normalize()
      .toLowerCase()
      .match(/[a-z]+|[가-힣]+/g) ?? []
  ).map((s) =>
    /^[a-z]{4}/.test(s) ? s.replace(/ies$/, 'y').replace(/(?<=[a-z]{3})(?:ing|ed|s)$/, '') : s
  )
}

export function features(tokens) {
  const f = new Map()
  const add = (name, weight) => f.set(name, weight)
  for (let i = 0; i < tokens.length; i++) {
    const word = tokens[i]
    if (/^[a-z]/.test(word)) {
      add('=' + word, 1.5)
      if (i) add(tokens[i - 1] + ' ' + word, 1.5)
      for (let p = 0; p < word.length - 2; p++) add(word.slice(p, p + 3), 0.65)
    }
  }
  const korean = tokens.join('').replace(/[a-z]+/g, ' ')
  for (let i = 0; i < korean.length - 1; i++) {
    for (let size = 2; size <= Math.min(4, korean.length - i); size++) {
      const s = korean.slice(i, i + size)
      if (!s.includes(' ')) add(s, size === 2 ? 1 : 1.3)
    }
  }
  const norm = Math.hypot(...f.values()) || 1
  for (const [key, value] of f) f.set(key, value / norm)
  return f
}
