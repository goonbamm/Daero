// 정답과 채점기를 읽지 않는 별도 작업 스레드. 설계기에는 전사 문자열만 전달한다.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { arch, cpus, platform } from 'node:os'
import { parentPort, workerData } from 'node:worker_threads'
import { createSession } from '../../../public/session.js'
import { createBook } from '../../../public/book.js'
import { withTransformer } from '../../relations/bridge.js'

export function planners(plan) {
  const release = createBook({})
  return {
    release,
    research: withTransformer(release),
    parallel: { planner: (text) => plan(text), guard: plan.guard },
  }
}

// 기존 plan-times.mjs와 같은 단위. [세션 초기화, 각 전사 변경, 최종 확정] 순서다.
export function measure(options, signal) {
  let start = performance.now()
  const turn = createSession(options).begin({ policy: 'guarded' })
  const elapsed = () => Math.round((performance.now() - start) * 1000)
  const us = [elapsed()]
  const history = []
  for (const [at, text] of signal.changes) {
    start = performance.now()
    const result = turn.preview(text)
    us.push(elapsed())
    if (result.changed) history.push([at, result.visible])
  }
  start = performance.now()
  const final = turn.commit(signal.last).visible
  us.push(elapsed())
  return { us, history, final }
}

export function capture(methods, streams, texts) {
  const names = Object.keys(methods)
  const order = ['full', 'auto'].flatMap((mode) => names.map((name) => [mode, name]))
  const rotate = (xs, i) => {
    const offset = (i + Math.floor(i / xs.length)) % xs.length
    return [...xs.slice(offset), ...xs.slice(0, offset)]
  }
  for (const method of Object.values(methods)) measure(method, streams[0].full.asr)
  const speech = streams.map((stream, i) => {
    const row = { id: stream.id, full: {}, auto: {} }
    for (const [mode, name] of rotate(order, i))
      row[mode][name] = measure(methods[name], stream[mode].asr)
    return row
  })
  // 음성 재생이 끝난 후에만 원문을 설계기에 넣는다.
  const clean = texts.map(({ id, text }, i) => {
    const row = { id, text: {} }
    for (const name of rotate(names, i))
      row.text[name] = measure(methods[name], { changes: [], last: text })
    return row
  })
  return [...speech, ...clean]
}

if (parentPort && workerData?.task === 'parallel-speech') {
  const { createParallel } = await import('../planner.mjs')
  const methods = planners(createParallel())
  const { streams, texts, sha256 } = workerData.inputs
  assert.equal(streams.length, 128)
  assert.equal(texts.length, 96)
  const digest = (file) =>
    createHash('sha256')
      .update(readFileSync(new URL(file, import.meta.url)))
      .digest('hex')
  const runtime = {
    node: process.version,
    platform: platform(),
    arch: arch(),
    cpu: cpus()[0]?.model,
    plannerSha256: digest('../planner.mjs'),
    modelSha256: digest('../model.json'),
    captureSha256: digest('./capture.mjs'),
  }
  const rows = capture(methods, streams, texts)
  parentPort.postMessage([{ runtime, sha256 }, ...rows])
}
