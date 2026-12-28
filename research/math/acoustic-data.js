// Prepare synthetic *training* speech separately from the published voice trials.
// Reserve F1/M1 throughout, also reserve F5/M5 for development and future checks.
import { split, hash } from './source.js'
import { reading } from './speech.js'
import { lines } from './selection.js'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const order = (r) => hash('spoken-train-v1:' + r.id)
const ranked = (rows) =>
  rows
    .map((r) => [order(r), r])
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
    .map(([, r]) => r)
function samples(group, rows, voices, base) {
  return ranked(rows).map((row, i) => {
    // Supertonic rejects an equals sign. Verbalize equations on the input
    // side only. No answer or reference arithmetic is read by the speaker.
    const text = row.request.includes('=')
      ? row.request.replaceAll('+', ' 더하기 ').replaceAll('=', '는 ')
      : row.request
    return {
      id: group + row.id,
      speaker: voices[i % voices.length],
      seed: base + i,
      request: reading(text),
      text,
      group,
    }
  })
}
export function acousticRows({ train, dev }) {
  const fit = samples('t', train, ['M2', 'F3', 'M4', 'F2', 'M3', 'F4'], 31100)
  const check = samples('d', dev, ['F5', 'M5'], 32200)
  // Interleave for streaming training. Keep the two groups disjoint in the fitter.
  const records = fit.flatMap((row, i) => [
    row,
    ...check.slice(
      Math.floor((i * check.length) / fit.length),
      Math.floor(((i + 1) * check.length) / fit.length)
    ),
  ])
  return records
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [data, output] = process.argv.slice(2)
  if (!data || !output) throw Error('Usage: node research/math/acoustic-data.js DATA OUTPUT')
  const parts = split(data)
  const content = lines(acousticRows(parts))
  writeFileSync(join(output, 'train-speech.jsonl'), content, { flag: 'wx' })
  console.log('Audio training', parts.train.length, 'development', parts.dev.length, hash(content))
}
