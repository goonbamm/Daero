// Both training and inference see the same morphology. Nouns unknown to
// the tagger remain copyable even when none of their characters were seen.
export const roles = [
  'skip',
  'key',
  'field',
  'sum',
  'mean',
  'min',
  'max',
  'count',
  'asc',
  'desc',
  'delta',
  'signed',
  'done',
  'deadline',
  'unique',
]

export function words(text) {
  return text
    .normalize()
    .replace(/[\s,，.?!~。·"'“”‘’()[\]]+/gu, ' ')
    .replace(/([가-힣A-Za-z])(별로는|별로도|별로|마다의|마다|별)(?= |$)/gu, '$1 $2')
    .replace(/몇\s+(건|회|번|차례|개|명)/gu, '몇$1')
    .replace(
      /(평균|최고|최저|최대|최소)(?=[가-힣]{2,})(?!값|치는|치가|치의|보다|으로|하고|이랑|부터|내|적인|적으로|인 )/gu,
      '$1 '
    )
    .trim()
    .split(/\s+/)
}

// Adjacent postpositions and clause boundaries are useful even for an
// unseen word. Avoid the cost of a full morphological analyzer on speech.
export function shape(word) {
  const particle = word.match(
    /^.+?(에서의|에서는|에서도|끼리|이랑|하고|마다|별로|별|로는|으로|의|와|과|이|가|은|는|을|를|에|도|로|씩|씩은|만)$/u
  )?.[1]
  return particle || '-'
}
export function lemma(word, lexicon) {
  if (lexicon.has(word)) return word
  const head = word.replace(
    /(까지|하고|이랑|이나|인지|으로|부터|들|이|가|도|은|는|을|를|의|과|와|만|로|랑|씩|순|엔)$/u,
    ''
  )
  return lexicon.has(head) ? head : ''
}
export function features(tokens, vocabulary, lexicon) {
  const keys = tokens.map((w) => lemma(w, lexicon) || (vocabulary.has(w) ? w : '*'))
  const endings = tokens.map(shape)
  return tokens.map((word, i) => {
    const self = keys[i]
    const before = keys[i - 1] ?? '^'
    const after = keys[i + 1] ?? '$'
    const root = lemma(word, lexicon)
    return [
      'lemma' + root,
      'w' + self,
      'p' + endings[i],
      'l' + before,
      'r' + after,
      'll' + (keys[i - 2] ?? '^'),
      'rr' + (keys[i + 2] ?? '$'),
      'lp' + (endings[i - 1] ?? '^'),
      'rp' + (endings[i + 1] ?? '$'),
      'c' + (self === '*' ? 'u' : 'k') + ':' + before + ':' + after,
      'a' + word.slice(0, 2),
      'b' + word.slice(0, 3),
      'e' + word.slice(-2),
    ]
  })
}

export function predict(input, weights) {
  const values = new Int32Array(roles.length)
  return input.map((row) => {
    values.fill(0)
    for (const key of row) {
      const coeff = weights[key]
      if (!coeff) continue
      for (let i = 0; i < coeff.length; i += 2) values[coeff[i]] += coeff[i + 1]
    }
    let best = 0
    for (let c = 1; c < values.length; c++) if (values[c] > values[best]) best = c
    return roles[best]
  })
}
