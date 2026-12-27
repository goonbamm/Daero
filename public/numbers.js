// Common cardinal words in English ASR. Only touch words before recognized
// quantities (or after a numeric intent). Never rewrite a user's task labels.
const small =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' '
  )
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
const validWord = new Set([...small, ...tens, 'hundred', 'thousand', 'million'])
function value(words) {
  let total = 0,
    group = 0
  for (const word of words) {
    if (small.includes(word)) group += small.indexOf(word)
    if (tens.includes(word)) group += 10 * (tens.indexOf(word) + 2)
    if (word === 'hundred') group = (group || 1) * 100
    if (word === 'thousand' || word === 'million') {
      total += (group || 1) * (word === 'thousand' ? 1e3 : 1e6)
      group = 0
    }
  }
  return total + group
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
      if (!tokens[i + 1] || !/^[ -]+$/.test(input.slice(end, tokens[i + 1].index))) break
      if (!validWord.has(tokens[i + 1][0].toLowerCase())) break
      i++
    }
    if (!words.length) continue
    const end = tokens[i].index + tokens[i][0].length
    if (
      /^[- ]*(?:hours?|minutes?|seconds?|people|persons?|friends|ways|won|krw|times|reps|glasses|cups)\b/i.test(
        input.slice(end)
      ) ||
      /\b(?:split|among|between|goal|count to)\s+$/i.test(input.slice(0, start))
    ) {
      output += input.slice(offset, start) + value(words)
      offset = end
    }
  }
  return output + input.slice(offset)
}
