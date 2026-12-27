import { features, words } from './terms.js'
import * as goalModel from './goal-weights.js'

// Max pool over short overlapping spans. Clauses can contribute independent
// edges. A new noun between two strong cues shouldn't dilute either one.
export function predict(text, { targets, weights } = goalModel) {
  const tokens = words(text.replace(/%/g, ' percent '))
  if (tokens.length > 64) return []
  const best = new Float32Array(targets.length)
  const row = new Float32Array(targets.length)
  function pool(span) {
    row.fill(0)
    for (const [f, value] of features(span)) {
      const pairs = Object.hasOwn(weights, f) ? weights[f] : null
      if (!pairs) continue
      for (let k = 0; k < pairs.length; k += 2) row[pairs[k]] += (value * pairs[k + 1]) / 256
    }
    for (let i = 0; i < row.length; i++) best[i] = Math.max(row[i], best[i])
  }
  for (let i = 0; i < tokens.length; i++) {
    for (let j = i + 1; j <= Math.min(i + 5, tokens.length); j++) pool(tokens.slice(i, j))
    const bare = tokens[i].replace(
      /(?<=[가-힣]{2})(?:으로|까지|만큼|에서|대로|이야|이죠|이니|인가요|일까요|할까요|이나요|할까|일까|할래|하려고|했으면|마다|인지|하는지|인지를|을|를|이|가|의|은|는|로|에|도|만|와|과|야|해|좀|라|씩|다|요|하고)$/,
      ''
    )
    if (bare !== tokens[i]) pool([bare])
  }
  return targets
    .map((label, i) => [label, best[i]])
    .filter(([, v]) => v > 0.15)
    .sort((a, b) => b[1] - a[1])
}
