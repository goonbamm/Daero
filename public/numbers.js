// Only parse English cardinals next to an explicit numeric intent or unit.
// Bad ASR sequences such as "two five people" are ambiguous. Do not turn
// them into a plausible head count by summing adjacent number words.
const small =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' '
  )
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
const scales = new Map([
  ['million', 1e6],
  ['thousand', 1e3],
])
const validWord = new Set([...small, ...tens, 'hundred', ...scales.keys()])

function group(words) {
  let n = 0
  if (words[1] === 'hundred') {
    const hundreds = small.indexOf(words[0])
    if (hundreds < 1 || hundreds > 9) return null
    n = hundreds * 100
    words = words.slice(2)
    if (!words.length) return n
  }
  const [a, b] = words
  if (words.length === 1 && small.includes(a)) return n + small.indexOf(a)
  if (!tens.includes(a) || words.length > 2) return null
  const units = b === undefined ? 0 : small.indexOf(b)
  if (units < 0 || units > 9 || b === 'zero') return null
  return n + (tens.indexOf(a) + 2) * 10 + units
}

function value(words) {
  let start = 0,
    ceiling = Infinity,
    total = 0
  for (let i = 0; i < words.length; i++) {
    const scale = scales.get(words[i])
    if (!scale) continue
    const part = group(words.slice(start, i))
    if (!part || scale >= ceiling) return null
    total += part * scale
    ceiling = scale
    start = i + 1
  }
  const rest = start === words.length ? 0 : group(words.slice(start))
  return rest === null ? null : total + rest
}

export function spokenNumbers(input) {
  const tokens = [...input.matchAll(/\b[a-z]+\b/gi)]
  let output = '',
    offset = 0
  for (let i = 0; i < tokens.length; i++) {
    const start = tokens[i].index
    const words = []
    while (i < tokens.length) {
      const word = tokens[i][0].toLowerCase()
      if (!validWord.has(word)) break
      words.push(word)
      const end = tokens[i].index + word.length
      const next = tokens[i + 1]
      if (!next || !/^[ -]+$/.test(input.slice(end, next.index))) break
      const following = next[0].toLowerCase()
      if (
        following === 'and' &&
        (word === 'hundred' || scales.has(word)) &&
        validWord.has(tokens[i + 2]?.[0].toLowerCase()) &&
        /^\s+$/.test(input.slice(next.index + 3, tokens[i + 2].index))
      ) {
        i += 2
      } else if (validWord.has(following)) i++
      else break
    }
    if (!words.length) continue
    const end = tokens[i].index + tokens[i][0].length
    if (
      /^[- ]*(?:hours?|minutes?|seconds?|people|persons?|friends|ways|won|krw|times|reps|glasses|cups)\b/i.test(
        input.slice(end)
      ) ||
      /\b(?:split|among|between|goal|count to)\s+$/i.test(input.slice(0, start))
    ) {
      const n = value(words)
      if (n === null || /\b(?:point|minus|negative)\s+$/i.test(input.slice(0, start))) return null
      output += input.slice(offset, start) + n
      offset = end
    }
  }
  return output + input.slice(offset)
}
