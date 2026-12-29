// Join stored screen observations with code timings only after capture.
import assert from 'node:assert/strict'
import { byID, lines, read, save, sha } from '../catalog.mjs'
import { jsonl } from '../export.mjs'
import { stats } from './queue.mjs'
import { jobs, modes, routes, sizes } from './surface-cases.mjs'

const dir = process.argv[2]
if (!dir) throw Error('Usage: node speech/surface-report.mjs DEV [CAPTURE]')
const cap = process.argv[3] || dir
const work = jobs(dir)
const results = jsonl(cap, 'surface.jsonl')
const meta = JSON.parse(read(cap, 'surface-env.json'))
assert.deepEqual(meta.sizes, sizes)
assert.equal(results.length, work.length * sizes.length)
const source = byID(jsonl(dir, 'latency.jsonl'))
const round = (x) => Math.round(x * 1000) / 1000
const rows = results.map((o, k) => {
  const { id, width, mode, route, key, edit, widgets, domMs, frameMs } = o
  const expected = work[k % work.length]
  assert.equal(width, sizes[Math.floor(k / work.length)][0])
  for (const field of ['id', 'mode', 'route', 'key', 'widgets'])
    assert.deepEqual(o[field], expected[field])
  assert.equal(key.length, 64)
  assert(Number.isFinite(domMs) && domMs >= 0 && Number.isFinite(frameMs) && frameMs >= domMs)
  if (edit) {
    assert(Object.hasOwn(expected.input.eligible, edit.at))
    assert(!edit.kept || edit.present)
    assert(!edit.sameSource || edit.sameWrite)
  }
  const record = source.get(id)
  const base = record[mode][route]
  assert.equal(widgets > 0, base.last !== 'none')
  return {
    id,
    width,
    mode,
    route,
    status: base.last,
    opportunity: Object.keys(expected.input.eligible).length > 0,
    modified: edit ? expected.input.eligible[edit.at] : null,
    edit,
    overflow: o.widths,
    domMs,
    frameMs,
    stopToFrameMs: round(base.latency + frameMs),
    fileToFrameMs:
      mode === 'auto' && record.delta >= 0 ? round(base.endAfterFileMs + frameMs) : null,
  }
})
const digest = (file) => sha(read(cap, file))
const report = {
  browser: meta.browser,
  rows: rows.length,
  measurements: digest('surface.jsonl'),
  environment: digest('surface-env.json'),
  joined: sha(lines(rows)),
  viewports: [],
}
function summary(xs) {
  assert.equal(xs.length, 128)
  const count = (f) => xs.filter(f).length
  const distribution = (field, subset = xs) =>
    subset.length ? stats(subset.map((x) => x[field])) : null
  const shown = xs.filter((x) => x.status !== 'none')
  return {
    n: xs.length,
    displayed: shown.length,
    vmHit: count((x) => x.status === 'hit'),
    overflow: { preview: count((x) => x.overflow.preview), final: count((x) => x.overflow.final) },
    editing: {
      opportunity: count((x) => x.opportunity),
      attempted: count((x) => x.edit),
      matchingField: count((x) => x.edit?.present),
      kept: count((x) => x.edit?.kept),
      absentField: count((x) => x.edit && !x.edit.present),
      lostSameField: count((x) => x.edit?.present && !x.edit.kept),
      sameWrite: count((x) => x.edit?.sameWrite),
      sameWriteKept: count((x) => x.edit?.sameWrite && x.edit.kept),
      differentWriteKept: count((x) => x.edit?.kept && !x.edit.sameWrite),
      identical: count((x) => x.edit?.sameSource),
      identicalKept: count((x) => x.edit?.sameSource && x.edit.kept),
      vmHitWithEdit: count((x) => x.edit && x.status === 'hit'),
      vmHitAndKept: count((x) => x.edit?.kept && x.status === 'hit'),
    },
    layout: distribution('domMs'),
    codeToSecondFrame: distribution('frameMs'),
    stopToSecondFrame: distribution('stopToFrameMs'),
    stopToSecondFrameIfShown: distribution('stopToFrameMs', shown),
    fileToSecondFrameIfComplete: distribution(
      'fileToFrameMs',
      xs.filter((x) => x.fileToFrameMs !== null)
    ),
  }
}
for (const [width, height] of sizes) {
  const group = { width, height }
  for (const mode of modes) {
    group[mode] = {}
    for (const route of routes)
      group[mode][route] = summary(
        rows.filter((x) => x.width === width && x.mode === mode && x.route === route)
      )
  }
  report.viewports.push(group)
}
save(cap, 'surface-joined.jsonl', lines(rows))
save(cap, 'surface-report.json', JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
