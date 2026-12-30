// Post-freeze diagnostic. Every path must yield exactly the captured offer.
import assert from 'node:assert/strict'
import { createProbe } from './planner.mjs'
import { read, lines, save, jsonl } from './blind/common.mjs'
const get = (name) => read(new URL('results/' + name, import.meta.url))
const planner = createProbe(),
  raw = createProbe({ verify: false })
const rows = []
for (const set of ['free', 'records', 'pairs']) {
  const capture = JSON.parse(get(set + '/capture.json'))
  process.env.DAERO_REFERENCE_DATE = capture.referenceDate
  const counts = {}
  for (const r of lines(get(set + '/grades.jsonl'))) {
    const { id, text } = r
    const { specs, ...info } = planner.inspect(text)
    assert.deepEqual(specs ?? [], capture.answers[id].probe, id)
    assert.deepEqual(raw(text) ?? [], capture.answers[id].direct, id)
    const category = info.tests.at(-1)?.ok
      ? info.path
      : info.tests.length
        ? 'failed'
        : info.path.split('/')[0]
    const bucket = (counts[category] ??= { n: 0, hit: 0, offered: 0 })
    bucket.n++
    bucket.hit += Number(r.probe.hit)
    bucket.offered += Number(r.probe.offered)
    rows.push({ id, set, ...info })
    if (r.probe.hit !== r.compose.hit || r.probe.hit !== r.direct.hit)
      console.log(
        id,
        info.path,
        'compose/direct/probe',
        [r.compose, r.direct, r.probe].map((t) => +t.hit),
        info.reference?.reduce
      )
  }
  console.log(set, counts)
}
save(process.argv[2], jsonl(rows))
