// node research/edges/speech.mjs DEV NEW_OUT [--replay TIMINGS.jsonl[.gz]]
// Only the parent reads the targets, VM grader and archived control outputs.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync } from 'node:fs'
import { arch, cpus, platform } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parentPort, Worker, workerData } from 'node:worker_threads'
import { gunzipSync } from 'node:zlib'

process.env.DAERO_REFERENCE_DATE ||= new Date().toISOString().slice(0, 10)
const methods = ['guard', 'graph', 'edges']
const modes = ['full', 'auto']
const parse = (s) => s.trimEnd().split('\n').map(JSON.parse)
const round = (ms) => Math.round(ms * 1000) / 1000
const local = (file) => new URL(file, import.meta.url)
const timingsText = (buf) => (buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf) : buf).toString()

// Check every displayed proposal and final answer. Never use the old CPU times.
function checkControls(rows, sha256, sha) {
  const dir = '../graph/results/speech/'
  const frozen = timingsText(readFileSync(local(dir + 'timings.jsonl.gz')))
  const report = JSON.parse(readFileSync(local(dir + 'report.json')))
  assert.equal(sha(frozen), report.sha256['timings.jsonl'])
  const [meta, ...prior] = parse(frozen)
  assert.deepEqual(meta.sha256, sha256)
  assert.equal(rows.length, prior.length)
  for (const [i, row] of rows.entries()) {
    assert.equal(row.id, prior[i].id)
    for (const mode of prior[i].text ? ['text'] : modes) {
      assert(row[mode]?.edges, [row.id, mode, 'missing edges capture'].join(' '))
      for (const name of ['guard', 'graph']) {
        const old = prior[i][mode][name]
        const fresh = row[mode][name]
        assert.deepEqual(fresh.history, old.history, [name, row.id, mode, 'history'].join(' '))
        assert.deepEqual(fresh.final, old.final, [name, row.id, mode, 'final'].join(' '))
      }
    }
  }
}

// Accept raw JSONL or gzipped JSONL. Replaying requires no planner imports.
export async function replay(data, input) {
  const { lines, norm, sha } = await import('../intent-data/catalog.mjs')
  const { stats } = await import('../intent-data/speech/queue.mjs')
  const { evaluate, grader, summarize } = await import('../parallel/speech/metrics.mjs')
  const { inputs, request, targets, cases, limits } = data
  const { streams, texts, sha256 } = inputs
  const timings = timingsText(input)
  const [meta, ...rows] = parse(timings)
  assert.deepEqual(meta.sha256, sha256)
  assert.deepEqual(
    rows.map((r) => r.id),
    [...streams, ...texts].map((r) => r.id)
  )
  checkControls(rows, sha256, sha)

  const grades = new Map()
  for (const [id, { action, root, side }] of targets) {
    const offered = (specs) => (specs.length ? 'offered' : 'none')
    grades.set(id, action === 'build' ? grader(cases.get(root), side) : offered)
  }
  const assess = (plans, id, asr, ms) =>
    Object.fromEntries(methods.map((k) => [k, evaluate(plans[k], grades.get(id), asr, ms)]))
  const speech = streams.map((stream, i) => {
    const { id } = stream
    const [key, voice] = id.split('-')
    const { ms, stop, trigger } = limits.get(id)
    assert.equal(stream.auto.asr.stop, stop)
    assert.equal(stream.full.asr.stop, Math.ceil(ms / 80) * 80)
    const row = { id, key, voice, ms, trigger }
    for (const mode of modes) {
      const { asr } = stream[mode]
      row[mode] = {
        stop: asr.stop,
        exact: norm(asr.last) === norm(request.get(key).text),
        ...assess(rows[i][mode], key, asr, ms),
      }
    }
    return row
  })
  const all = texts.map(({ id }, i) => ({
    id,
    action: targets.get(id).action,
    text: assess(rows[streams.length + i].text, id),
  }))
  const clean = all.filter((r) => r.action === 'build')
  const summary = (set, mode) => {
    const result = Object.fromEntries(methods.map((k) => [k, summarize(set, mode, k)]))
    if (mode === 'textAll') return result
    for (const [baseline, names] of [
      ['guard', ['graph', 'edges']],
      ['graph', ['edges']],
    ]) {
      const comparisons = {}
      result[baseline === 'guard' ? 'vsGuard' : 'vsGraph'] = comparisons
      for (const name of names) {
        const pairs = { won: [], lost: [], both: [], neither: [] }
        const deltas = set.map((r) => {
          const a = r[mode][baseline]
          const b = r[mode][name]
          const key =
            a.last === 'hit'
              ? b.last === 'hit'
                ? 'both'
                : 'lost'
              : b.last === 'hit'
                ? 'won'
                : 'neither'
          pairs[key].push(r.id)
          return b.latencyMs - a.latencyMs
        })
        assert.equal(pairs.won.length - pairs.lost.length, result[name].hit - result[baseline].hit)
        comparisons[name] = {
          ...pairs,
          p95DeltaMs: round(result[name].latencyMs.p95 - result[baseline].latencyMs.p95),
          pairedLatencyDeltaMs: stats(deltas),
        }
      }
    }
    return result
  }
  const details = lines([...speech, ...all])
  const report = {
    dataset: 'intent-data/dev',
    timing: {
      text: 'CPU 실측. 빈 세션 생성부터 원문 확정까지.',
      speech: '저장된 80ms ASR 패킷별 실측과 이번 CPU 설계 실측을 직렬 대기열에서 합산한 추정치.',
      latencyMs: '종료 신호부터 확정까지. 수음, 전송, 화면 렌더링, 모델 로딩은 제외.',
      endAfterFileMsIfComplete: '파일 끝까지 수신한 발화만 무음 대기를 포함해 확정까지 계산.',
      p95DeltaMs:
        '각 방식의 p95에서 해당 기준 방식의 p95를 뺀 값. pairedLatencyDeltaMs는 개별 차이의 분포.',
    },
    text: { n: clean.length, ...summary(clean, 'text') },
    textAll: { n: all.length, ...summary(all, 'textAll') },
  }
  for (const mode of modes) {
    const complete = speech.filter((r) => r[mode].stop >= r.ms)
    report[mode] = {
      n: speech.length,
      exact: speech.filter((r) => r[mode].exact).length,
      changes: streams.reduce((n, r) => n + r[mode].asr.changes.length, 0),
      clipped: speech.length - complete.length,
      clippedIds: speech.filter((r) => r[mode].stop < r.ms).map((r) => r.id),
      waitMsIfComplete: stats(complete.map((r) => r[mode].stop - r.ms)),
      ...summary(speech, mode),
    }
  }
  report.runtime = meta.runtime
  report.asr = data.asr
  report.sha256 = { ...sha256, 'timings.jsonl': sha(timings), 'details.jsonl': sha(details) }
  return { report, details }
}

if (parentPort && workerData?.task === 'edges-speech') {
  const { capture } = await import('../parallel/speech/capture.mjs')
  const { createGuard } = await import('../guard/planner.mjs')
  const { createGraph } = await import('../graph/planner.mjs')
  const { createEdges } = await import('./planner.mjs')
  // Match the archived session adapter. Each planner receives only the current transcript.
  const options = (plan) => ({ planner: (text) => plan(text), guard: plan.guard })
  const graph = createGraph()
  const edges = createEdges()
  let rows
  try {
    const plans = {
      guard: options(createGuard()),
      graph: options(graph),
      edges: options(edges),
    }
    rows = capture(plans, workerData.streams, workerData.texts)
  } finally {
    await graph.close?.()
    await edges.close?.()
  }
  parentPort.postMessage(rows)
} else if (
  !parentPort &&
  process.argv[1] &&
  fileURLToPath(import.meta.url) === resolve(process.argv[1])
) {
  const args = process.argv.slice(2)
  const [dev, out, option, path] = args
  assert(
    dev && out && (args.length === 2 || (args.length === 4 && option === '--replay' && path)),
    'node research/edges/speech.mjs DEV NEW_OUT [--replay TIMINGS.jsonl[.gz]]'
  )
  const { fixtures } = await import('../parallel/speech/compare.mjs')
  const { lines, save, sha } = await import('../intent-data/catalog.mjs')
  const data = fixtures(dev)
  const { streams, texts, sha256 } = data.inputs
  mkdirSync(out)
  let timings
  if (option) timings = timingsText(readFileSync(path))
  else {
    const files = [
      './speech.mjs',
      './planner.mjs',
      './network.mjs',
      './model.json',
      '../graph/planner.mjs',
      '../graph/dag.mjs',
      '../contrast/planner.mjs',
      '../contrast/reader.mjs',
      '../contrast/paired.json',
      '../contrast/review.json',
      '../probe/network.mjs',
      '../probe/planner.mjs',
      '../probe/family.json',
      '../probe/contract.mjs',
      '../probe/ground.mjs',
      '../probe/compile.mjs',
      '../probe/verify.mjs',
      '../compose/planner.mjs',
      '../compose/interactive.mjs',
      '../compose/evidence.mjs',
      '../compose/tag.mjs',
      '../compose/network.json',
      '../../public/program.js',
      '../guard/planner.mjs',
      '../guard/requirements.mjs',
      '../guard/verify.mjs',
      '../parallel/planner.mjs',
      '../parallel/model.json',
      '../execute/interactive.mjs',
      '../execute/compile.mjs',
      '../execute/signals.mjs',
      '../execute/planner.mjs',
      '../execute/weights.json',
      '../parallel/speech/capture.mjs',
      '../parallel/speech/compare.mjs',
      '../parallel/speech/metrics.mjs',
      '../intent-data/speech/queue.mjs',
      '../intent-data/grade.mjs',
      '../../public/session.js',
    ]
    const runtime = {
      referenceDate: process.env.DAERO_REFERENCE_DATE,
      node: process.version,
      platform: platform(),
      arch: arch(),
      cpu: cpus()[0]?.model,
      sourceSha256: Object.fromEntries(files.map((file) => [file, sha(readFileSync(local(file)))])),
    }
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { task: 'edges-speech', streams, texts },
    })
    const [rows] = await once(worker, 'message')
    timings = lines([{ runtime, sha256 }, ...rows])
  }
  save(out, 'timings.jsonl', timings)
  const { report, details } = await replay(data, timings)
  save(out, 'details.jsonl', details)
  save(out, 'report.json', JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report, null, 2))
}
