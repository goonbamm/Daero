// Post hoc decomposition and error analysis. Never imported by either model.
import { createContrast, arbitrate } from './planner.mjs'
import { predictor } from '../probe/network.mjs'
import { readIntent } from './reader.mjs'
import { jsonl, lines, read, save } from './blind/common.mjs'
import { isDeepStrictEqual as same } from 'node:util'
import assert from 'node:assert/strict'
import plain from './plain.json' with { type: 'json' }
import paired from './paired.json' with { type: 'json' }
const base = predictor(plain),
  generator = predictor(paired)
const get = (x) => read(new URL('results/' + x, import.meta.url))
const plan = createContrast()
const result = []
for (const set of ['free', 'pairs']) {
  const capture = JSON.parse(get(set + '/capture.json'))
  process.env.DAERO_REFERENCE_DATE = capture.referenceDate
  const counts = {
    total: 0,
    read: 0,
    disagree: 0,
    changed: 0,
    changedOffer: 0,
    delegate: 0,
    vm: 0,
    defaultChanged: 0,
  }
  for (const { id, text } of lines(get(set + '/requests.jsonl'))) {
    const { specs, legacy, ...info } = plan.inspect(text)
    const offers = capture.answers[id]
    assert.deepEqual(offers.contrast, specs ?? [])
    counts.total++
    if (info.review) counts.read++
    if (info.conflicts?.length) counts.disagree++
    if (info.edits?.length) counts.changed++
    if (info.legacy || legacy) counts.delegate++
    if (info.tests.at(-1)?.ok) counts.vm++
    if (!same(offers.paired, offers.contrast)) counts.changedOffer++
    if (!same(offers.paired, offers.plain)) counts.defaultChanged++
    result.push({ id, set, ...info })
  }
  console.log(set, counts)
}
save(process.argv[2], jsonl(result))
// Role-only diagnostic, excluding two objectives needing operations beyond the typed plan.
// Labels written after unsealing and never used for grading the actual apps.
const keyed = { key: 'yes' }
const group = { ...keyed, group: 'yes' }
const annotations = [
  [{}, { reduce: 'mean' }],
  [{ reduce: 'high' }, { reduce: 'low' }],
  [
    { where: 'ge', reduce: 'count' },
    { where: 'gt', reduce: 'count' },
  ],
  [{ reduce: 'mean', window: 'last' }, { reduce: 'mean' }],
  [group, { ...group, reduce: 'high' }],
  [{ ...keyed, write: 'upsert' }, keyed],
  [
    { ...keyed, flag: 'yes', reduce: 'raw' },
    { ...keyed, flag: 'negative', reduce: 'raw' },
  ],
  [
    { ...keyed, flag: 'yes', reduce: 'raw' },
    { ...keyed, flag: 'yes', reduce: 'distinct' },
  ],
  [{ map: 'mul' }, { map: 'mul', reduce: 'high' }],
  [{ map: 'sub' }, { map: 'add' }],
  [{ where: 'gt' }, null],
  [{ ...group, reduce: 'high' }, null],
]
const details = []
const axes = Object.keys(plain.axes)
for (const { text, id } of lines(get('pairs/requests.jsonl'))) {
  const label = annotations[Number(id.slice(1, 3)) - 1][id.endsWith('a') ? 0 : 1]
  if (!label) continue
  const target = { ...Object.fromEntries(axes.map((k) => [k, plain.axes[k][0]])), ...label }
  const p = generator(text),
    r = readIntent(text)
  const entry = { id, target }
  for (const [name, plan] of Object.entries({
    plain: base(text).plan,
    paired: p.plan,
    review: r.plan,
    selected: arbitrate(p, r).selected,
  })) {
    entry[name] = { plan, errors: axes.filter((k) => target[k] !== plan[k]) }
  }
  details.push(entry)
}
for (const k of ['plain', 'paired', 'review', 'selected']) {
  console.log(
    k,
    details.filter((t) => !t[k].errors.length).length,
    'of',
    details.length,
    'exact;',
    details.reduce((s, t) => s + t[k].errors.length, 0),
    'role errors'
  )
}
save(process.argv[3], jsonl(details))
