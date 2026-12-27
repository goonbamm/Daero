import { features, words } from './terms.js'
import * as goalModel from './goal-weights.js'
import * as measureModel from './measure-weights.js'

// Both label sets consume exactly the same sparse features. Build each span
// once. Keep the accumulators separate so quantization and pooling order
// stay identical to two independent predictions.
function head({ targets, weights }) {
  const best = new Float32Array(targets.length),
    row = new Float32Array(targets.length)
  function pool(vector) {
    row.fill(0)
    for (const [f, value] of vector) {
      const pairs = Object.hasOwn(weights, f) ? weights[f] : null
      if (!pairs) continue
      for (let k = 0; k < pairs.length; k += 2) row[pairs[k]] += (value * pairs[k + 1]) / 256
    }
    for (let i = 0; i < row.length; i++) best[i] = Math.max(row[i], best[i])
  }
  const ranked = () =>
    targets
      .map((label, i) => [label, best[i]])
      .filter(([, v]) => v > 0.15)
      .sort((a, b) => b[1] - a[1])
  return { pool, ranked }
}

// Pool over short overlapping spans. A new name between strong clauses
// should not dilute either one. A number's value has no effect here.
export function predict(text) {
  const tokens = words(text.replace(/%/g, ' percent '))
  const main = head(goalModel),
    units = head(measureModel)
  const score = (span) => {
    const vector = features(span)
    main.pool(vector)
    units.pool(vector)
  }
  if (tokens.length <= 64)
    for (let i = 0; i < tokens.length; i++) {
      for (let j = i + 1; j <= Math.min(i + 5, tokens.length); j++) score(tokens.slice(i, j))
      const bare = tokens[i].replace(
        /(?<=[가-힣]{2})(?:으로|까지|만큼|에서|대로|이야|이죠|이니|인가요|일까요|할까요|이나요|할까|일까|할래|하려고|했으면|마다|인지|하는지|인지를|을|를|이|가|의|은|는|로|에|도|만|와|과|야|해|좀|라|씩|다|요|하고)$/,
        ''
      )
      if (bare !== tokens[i]) score([bare])
    }
  return { ranking: main.ranked(), measures: new Map(units.ranked()) }
}

// Only try this on a deferred Korean request. Preserve negation, the
// surface supplied to the binding pass and the original title. A clausal
// connective often makes otherwise familiar evidence invisible to a span.
export function stems(text) {
  return text
    .replace(
      /([가-힣])으려고(?:요)?(?=[^가-힣]|$)/gu,
      (_, last) => last + ((last.charCodeAt(0) - 0xac00) % 28 ? '고' : '으고')
    )
    .replace(/(?<=[가-힣])려고(?:요)?(?=[^가-힣]|$)/gu, '고')
    .replace(
      /(?<=[가-힣])(?:겠(?:어|다|지|네|습니다)(?:요)?|고자|겠는데|겠지만|야겠는데|고싶(?:어|다|은데)(?:요)?|면좋겠(?:어|다)|도록하(?:자|려)|세요|는데요|하려는데|려고하는데|으?려는데|고있(?:어|어요|습니다))(?=[^가-힣]|$)/gu,
      ''
    )
}
