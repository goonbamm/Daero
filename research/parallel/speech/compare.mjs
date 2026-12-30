import assert from 'node:assert/strict'
import { once } from 'node:events'
import { Worker } from 'node:worker_threads'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { byID, lines, norm, read, save, sha } from '../../intent-data/catalog.mjs'
import corpus from '../../intent-data/results/dev-manifest.json' with { type: 'json' }
import textReport from '../../intent-data/results/dev-report.json' with { type: 'json' }
import latency from '../../intent-data/results/latency-report.json' with { type: 'json' }
import { stats } from '../../intent-data/speech/queue.mjs'
import { evaluate, grader, summarize } from './metrics.mjs'

const methods = ['release', 'research', 'parallel']
const modes = ['full', 'auto']
const parse = (data) => data.trimEnd().split('\n').map(JSON.parse)
const sha256 = {
  ...corpus.sha256,
  'observations.jsonl': textReport.observations,
  ...Object.fromEntries(
    ['timed.jsonl', 'limits.jsonl', 'plan-times.jsonl', 'timed-env.json'].map((file) => [
      file,
      latency.sha256[file],
    ])
  ),
}

export function fixtures(dir) {
  const get = (file) => {
    const raw = read(dir, file)
    assert.equal(sha(raw), sha256[file], file)
    return file.endsWith('.jsonl') ? parse(raw) : JSON.parse(raw)
  }
  const streams = get('timed.jsonl').map(({ id, full, auto }) => ({
    id,
    full: { asr: full.asr },
    auto: { asr: auto.asr },
  }))
  const texts = get('requests.jsonl')
  const request = byID(texts)
  const targets = byID(get('targets.jsonl'))
  const builds = texts.filter(({ id }) => targets.get(id).action === 'build')
  assert.equal(streams.length, 128)
  assert.equal(texts.length, 96)
  assert.equal(builds.length, 64)
  assert.deepEqual(
    streams.map((r) => r.id),
    builds.flatMap(({ id }) => [id + '-F5', id + '-M5'])
  )
  return {
    inputs: { streams, texts, sha256 },
    request,
    targets,
    cases: new Map(get('cases.jsonl').map((c) => [c.scene.id, c])),
    limits: byID(get('limits.jsonl')),
    oldSpeech: byID(get('plan-times.jsonl')),
    oldText: byID(get('observations.jsonl')),
    asr: get('timed-env.json'),
  }
}

export function score(data, rows) {
  const { inputs, request, targets, cases, limits, oldSpeech, oldText } = data
  const { streams, texts } = inputs
  const plans = byID(rows)
  assert.equal(rows.length, streams.length + texts.length)
  assert.equal(plans.size, rows.length)
  const grade = (key) => {
    const { root, side } = targets.get(key)
    return grader(cases.get(root), side)
  }
  const all = texts.map(({ id }) => {
    const { action } = targets.get(id)
    const test = action === 'build' ? grade(id) : (specs) => (specs.length ? 'offered' : 'none')
    const text = {}
    for (const name of methods) {
      const plan = plans.get(id).text[name]
      if (name !== 'parallel') assert.deepEqual(plan.final, oldText.get(id)[name])
      text[name] = evaluate(plan, test)
    }
    return { id, action, text }
  })
  const clean = all.filter((r) => r.action === 'build')
  const speech = streams.map((stream) => {
    const { id } = stream
    const [key, voice] = id.split('-')
    const { ms, stop, trigger } = limits.get(id)
    assert.equal(stream.auto.asr.stop, stop)
    assert.equal(stream.full.asr.stop, Math.ceil(ms / 80) * 80)
    const test = grade(key)
    const row = { id, key, voice, ms, trigger }
    for (const mode of modes) {
      const { asr } = stream[mode]
      row[mode] = { stop: asr.stop, exact: norm(asr.last) === norm(request.get(key).text) }
      for (const name of methods) {
        const plan = plans.get(id)[mode][name]
        if (name !== 'parallel') {
          const frozen = oldSpeech.get(id)[mode][name]
          assert.deepEqual(plan.history, frozen.history, [id, mode, name].join(' '))
          assert.deepEqual(plan.final, frozen.final, [id, mode, name].join(' '))
        }
        row[mode][name] = evaluate(plan, test, asr, ms)
      }
    }
    return row
  })

  const summary = (set, mode) =>
    Object.fromEntries(methods.map((name) => [name, summarize(set, mode, name)]))
  const report = {
    dataset: 'intent-data/dev',
    timing: {
      text: 'CPU 실측. 빈 세션 생성부터 원문 확정까지.',
      speech: '혼합 추정. 저장된 80ms ASR 패킷별 실측과 이번 CPU 설계 실측을 직렬 대기열에서 합산.',
      latencyMs: '음성은 종료 신호부터 확정까지. 기기 수음, 전송, 화면 렌더링, 모델 로딩은 제외.',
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
      waitMsIfComplete: stats(complete.map((r) => r[mode].stop - r.ms)),
      ...summary(speech, mode),
    }
  }
  for (const name of ['release', 'research']) {
    assert.equal(report.text[name].hit, textReport.build[name].strict)
    assert.equal(report.textAll[name].askOffered, textReport.ask[name].offered)
    assert.equal(report.textAll[name].limitOffered, textReport.limit[name].offered)
    for (const mode of modes) assert.equal(report[mode][name].hit, latency[mode][name].hit)
  }
  return { report, details: lines([...speech, ...all]) }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [dir, out, option, path, ...rest] = process.argv.slice(2)
  assert(
    dir && out && (!option || (option === '--replay' && path && !rest.length)),
    'node research/parallel/speech/compare.mjs DEV NEW_OUT [--replay TIMINGS.jsonl]'
  )
  const data = fixtures(dir)
  mkdirSync(out)
  let timings
  if (option) timings = readFileSync(path, 'utf8')
  else {
    const worker = new Worker(new URL('./capture.mjs', import.meta.url), {
      workerData: { task: 'parallel-speech', inputs: data.inputs },
    })
    const [records] = await once(worker, 'message')
    timings = lines(records)
  }
  const [meta, ...rows] = parse(timings)
  assert.deepEqual(meta.sha256, sha256)
  save(out, 'timings.jsonl', timings)
  const { report, details } = score(data, rows)
  report.runtime = meta.runtime
  report.asr = data.asr
  report.sha256 = { ...sha256, 'timings.jsonl': sha(timings), 'details.jsonl': sha(details) }
  save(out, 'details.jsonl', details)
  save(out, 'report.json', JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report, null, 2))
}
