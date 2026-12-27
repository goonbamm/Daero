import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createSession } from '../../public/index.js'
import { replay, summarize, median } from '../metrics.js'

const reference = (await readFile(new URL('validation-prompts.jsonl', import.meta.url), 'utf8'))
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line))
const { rows } = JSON.parse(
  await readFile(new URL('../results/validation-live.json', import.meta.url), 'utf8')
)
const expected = new Set(reference.flatMap(({ id }) => ['F2', 'M2'].map((v) => id + '-' + v)))
const results = []
for (const row of rows) {
  assert.ok(expected.delete(row.id) && row.id.startsWith(row.prompt + '-'))
  const prompt = reference.find((p) => p.id === row.prompt)
  assert.ok(row.synthetic && prompt && row.speechEnd > 0 && row.durationMs > 0 && row.setupMs >= 0)
  assert.ok(['endpoint', 'flush', 'no-speech'].includes(row.stop))
  const turn = createSession({ initial: prompt.initial }).begin()
  assert.equal(row.events.length, row.rendered.length)
  for (const [i, [, text]] of row.events.entries()) {
    const event = i === row.events.length - 1 ? turn.commit(text) : turn.preview(text)
    assert.deepEqual(
      event.visible.map((s) => s.type),
      row.rendered[i],
      row.id + ' rendered widgets changed'
    )
  }
  const result = replay({ ...prompt, ...row }, 'guarded')
  results.push({ ...result, lang: prompt.lang, id: row.id })
  if (process.argv.includes('--detail')) console.log(row.id, JSON.stringify(result))
}
assert.equal(expected.size, 0)
console.table({
  live: summarize(results),
  ko: summarize(results.filter((r) => r.lang === 'ko')),
  en: summarize(results.filter((r) => r.lang === 'en')),
})
console.log('Median microphone setup in ms', median(rows.map((r) => r.setupMs)))
console.log(
  'Manual stops',
  rows.filter((r) => r.stop === 'flush').length,
  'empty decodes',
  rows.filter((r) => r.stop === 'no-speech').length
)
