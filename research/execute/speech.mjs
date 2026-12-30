// Replay the frozen Zipformer dev streams. Only the parent loads the grader and references.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync } from 'node:fs'
import { arch, cpus, platform } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parentPort, Worker, workerData } from 'node:worker_threads'

const parse = (text) => text.trimEnd().split('\n').map(JSON.parse)

// The frozen scorer expects the third planner in its "parallel" slot. Only change
// method keys, never user text, app source, or the names of the two controls.
function rename(row, from, to) {
  for (const mode of ['full', 'auto', 'text', 'textAll']) {
    const group = row[mode]
    if (!group) continue
    assert(Object.hasOwn(group, from) && !Object.hasOwn(group, to))
    group[to] = group[from]
    delete group[from]
  }
  return row
}

const selected = (row) => rename(row, 'parallel', 'selected')

// Recompute the entire report from saved timings without loading the selected model.
export async function replay(data, timings) {
  const { score } = await import('../parallel/speech/compare.mjs')
  const { lines, sha } = await import('../intent-data/catalog.mjs')
  const [meta, ...rows] = parse(timings)
  assert.deepEqual(meta.sha256, data.inputs.sha256)
  const result = score(
    data,
    rows.map((row) => rename(row, 'selected', 'parallel'))
  )
  const report = selected(result.report)
  const details = lines(parse(result.details).map(selected))
  report.runtime = meta.runtime
  report.asr = data.asr
  report.sha256 = {
    ...meta.sha256,
    'timings.jsonl': sha(timings),
    'details.jsonl': sha(details),
  }
  return { report, details }
}

if (parentPort && workerData?.task === 'execute-speech') {
  const { capture, planners } = await import('../parallel/speech/capture.mjs')
  const { createSelected } = await import('./selected.mjs')
  const { streams, texts } = workerData
  const rows = capture(planners(createSelected()), streams, texts)
  parentPort.postMessage(rows.map(selected))
} else if (
  !parentPort &&
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  const [dev, out, ...extra] = process.argv.slice(2)
  assert(dev && out && !extra.length, 'node research/execute/speech.mjs DEV NEW_OUT')
  const { fixtures } = await import('../parallel/speech/compare.mjs')
  const { lines, save, sha } = await import('../intent-data/catalog.mjs')
  const data = fixtures(dev)
  const { streams, texts, sha256 } = data.inputs
  const digest = (file) => sha(readFileSync(new URL(file, import.meta.url)))
  const runtime = {
    node: process.version,
    platform: platform(),
    arch: arch(),
    cpu: cpus()[0]?.model,
    plannerSha256: digest('./selected.mjs'),
    modelSha256: digest('./weights.json'),
    captureSha256: digest('../parallel/speech/capture.mjs'),
    compareSha256: digest('../parallel/speech/compare.mjs'),
    driverSha256: digest('./speech.mjs'),
  }
  mkdirSync(out)
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { task: 'execute-speech', streams, texts },
  })
  const [rows] = await once(worker, 'message')
  const timings = lines([{ runtime, sha256 }, ...rows])
  save(out, 'timings.jsonl', timings)
  const { report, details } = await replay(data, timings)
  save(out, 'details.jsonl', details)
  save(out, 'report.json', JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report, null, 2))
}
