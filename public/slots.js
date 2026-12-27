// Linear sequence labelling shared by training and inference. Training
// never needs a dictionary of places, products, people or measurements.
// English words and Korean syllables retain their original offsets.
const cues = {
  avg: '평균|mean|average|avg',
  sum: '합계|총합|누계|누적|총액|총|sum|total|combined|cumulative',
  min: '최솟값|최소값|최저|최소|minimum|min',
  max: '최댓값|최대값|최고|최대|maximum|max|peak',
  rate: '비율|률|rate|rates|percentage',
  count: '빈도|횟수|건수|몇 번|number of times|how often|count|frequency',
  group: '별로|별|마다|by|across|for each|for every|per|between|among',
  which: '어느|어떤|무슨|which|what kind of',
  desc: '제일 많이|가장 많이|most|greatest|highest|longest|biggest|largest',
  asc: '제일 적게|가장 적게|least|lowest|shortest|fewest|smallest',
  plus: '이랑|하고|그리고|또는|랑|와|과|and',
}
const terms = new Map(
  Object.entries(cues).flatMap(([tag, words]) => words.split('|').map((s) => [s, tag]))
)
const patterns = [...terms.keys()]
  .sort((a, b) => b.length - a.length)
  .map((s) => (/^[a-z]/.test(s) ? '\\b' + s + '\\b' : s))
const token = new RegExp(patterns.join('|') + '|[a-z]+|[가-힣]|[,]', 'gi')

export function lex(text) {
  return [...text.matchAll(token)].map((m) => {
    const raw = m[0].toLowerCase()
    const cue =
      raw === '율' &&
      m.index > 0 &&
      /[가-힣]/.test(text[m.index - 1]) &&
      !/[효비]$/.test(text.slice(0, m.index))
        ? 'rate'
        : terms.get(raw)
    const end = m.index + raw.length
    const word = cue ? '#' + cue : raw
    return {
      word,
      cue,
      start: m.index,
      end,
      space: m.index === 0 || /\s/.test(text[m.index - 1]),
      last: end === text.length || !/[\p{L}]/u.test(text[end]),
    }
  })
}

// Labels O, B-key, I-key, B-value, I-value. Features can apply to unseen
// spans. Keep the query and surface strings out of the model output.
export const states = 5
export function observations(tokens, known) {
  const names = tokens.map(({ word }) =>
    word[0] === '#'
      ? word
      : /^[a-z]{3,}ed$/.test(word)
        ? '~ed'
        : known.has(word)
          ? word
          : /[a-z]/.test(word)
            ? '_'
            : '*'
  )
  const at = (i) => names[i] ?? (i < 0 ? '^' : '$')
  return tokens.map(({ space, last }, i) => {
    const a = at(i - 2),
      b = at(i - 1),
      c = at(i),
      d = at(i + 1),
      e = at(i + 2)
    const shape = (space ? 'b' : 'i') + (last ? 'e' : 'i')
    return [
      '1',
      shape,
      'w' + c,
      '-1' + b,
      '-2' + a,
      '+1' + d,
      '+2' + e,
      's' + shape + c,
      'l' + shape + b,
      'r' + shape + d,
      'ab' + a + ' ' + b,
      'bc' + b + ' ' + c,
      'cd' + c + ' ' + d,
      'de' + d + ' ' + e,
      'bd' + b + ' ' + d,
    ]
  })
}

// Viterbi decoding. Inside labels cannot start a slot or cross a boundary.
// Orthographic fragments can belong to either adjacent slot or to neither.
export function decode(observations, weights) {
  const cells = []
  let last
  const get = (k) => (Object.hasOwn(weights, k) ? weights[k] : undefined)
  const edges = Array.from({ length: states }, (_, i) => get('t' + i))
  for (const row of observations) {
    const values = new Float64Array(states)
    const parents = new Int8Array(states)
    for (const key of row) {
      const w = get(key)
      if (w) for (let j = 0; j < states; j++) values[j] += w[j]
    }
    for (let j = 0; j < states; j++) {
      const inside = j === 2 || j === 4
      if (!last) {
        if (inside) values[j] = -Infinity
        continue
      }
      let high = -Infinity
      for (let k = 0; k < states; k++) {
        if (inside && k !== j && k !== j - 1) continue
        const v = last[k] + (edges[k]?.[j] ?? 0)
        if (v > high) {
          high = v
          parents[j] = k
        }
      }
      values[j] += high
    }
    last = values
    cells.push(parents)
  }
  if (!last) return []
  let at = last.indexOf(Math.max(...last))
  const path = []
  for (let i = cells.length - 1; i >= 0; i--) {
    path[i] = at
    at = cells[i][at]
  }
  return path
}
