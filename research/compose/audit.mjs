// Post-freeze audit, never imported by the planners or the collectors.
import assert from 'node:assert/strict'
import { createCompose } from './planner.mjs'
import { read, lines, save, jsonl } from './blind/common.mjs'
const get = (name) => read(new URL('results/' + name, import.meta.url))
const planner = createCompose(),
  unverified = createCompose({ verify: false })
const rows = []
for (const set of ['free', 'records']) {
  const capture = JSON.parse(get(set + '/capture.json'))
  process.env.DAERO_REFERENCE_DATE = capture.referenceDate
  const count = {}
  for (const r of lines(get(set + '/grades.jsonl'))) {
    const { id, text } = r
    const { specs, ...info } = planner.inspect(text)
    assert.deepEqual(specs ?? [], capture.answers[id].compose, id)
    assert.deepEqual(unverified(text) ?? [], capture.answers[id].unchecked, id)
    const x = info.path
    count[x] = (count[x] || 0) + 1
    rows.push({ id, set, ...info })
    if (r.compose.hit || info.rejected?.length)
      console.log(
        id,
        x,
        r.compose.hit,
        info.tags.map((t) => t.tag + '=' + t.text).join(' '),
        info.rejected?.map((x) => x.code)
      )
  }
  console.log(set, count)
}
save(process.argv[2], jsonl(rows))
