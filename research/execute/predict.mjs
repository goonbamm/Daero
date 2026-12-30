import { axes } from './compile.mjs'
export function predict(model, { grams, cues }) {
  const logits = model.bias.slice()
  for (const i of [...grams, ...cues]) {
    const row = model.columns[i]
    for (let j = 0; j < logits.length; j++) logits[j] += row[j]
  }
  let at = 0
  const scores = {},
    best = {}
  for (const [k, options] of Object.entries(axes)) {
    const values = options.map((v) => [v, logits[at++]])
    values.sort((a, b) => b[1] - a[1])
    best[k] = values[0][0]
    scores[k] = Object.fromEntries(values)
  }
  return { scores, best }
}
