import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { capture, planners } from './capture.mjs'
import { fixtures, score } from './compare.mjs'
import { evaluate, grader, summarize } from './metrics.mjs'

test('공개판과 연구판은 실제 인식 기록의 동결된 제안을 재현한다', () => {
  const first = (name) => {
    const url = new URL('../../intent-data/results/' + name + '.jsonl.gz', import.meta.url)
    return JSON.parse(gunzipSync(readFileSync(url)).toString().split('\n', 1)[0])
  }
  const stream = first('timed')
  const frozen = first('plan-times')
  const seen = []
  const methods = planners((...args) => {
    assert.equal(args.length, 1)
    seen.push(args[0])
    return []
  })
  const [speech, clean] = capture(methods, [stream], [{ id: 'test', text: '원문' }])
  for (const mode of ['full', 'auto']) {
    for (const name of ['release', 'research']) {
      assert.deepEqual(speech[mode][name].history, frozen[mode][name].history)
      assert.deepEqual(speech[mode][name].final, frozen[mode][name].final)
    }
    assert.equal(speech[mode].parallel.us.length, stream[mode].asr.changes.length + 2)
  }
  const heard = (s) => [...s.changes.map(([, t]) => t), s.last]
  const full = heard(stream.full.asr)
  assert.deepEqual(seen, [...full, ...full, ...heard(stream.auto.asr), '원문'])
  assert.deepEqual(clean.text.parallel.final, [])
})

test('패킷 지연과 잘못된 미리보기를 분리하고 마지막 연속 성공부터 센다', () => {
  const signal = {
    stop: 320,
    changes: [
      [80, '가'],
      [160, '나'],
      [240, '다'],
      [320, '라'],
    ],
    us: [0, 1000, 2000, 3000, 4000, 5000],
  }
  const plan = {
    history: [
      [80, 'hit'],
      [160, 'miss'],
      [240, 'hit'],
      [320, 'miss'],
    ],
    us: [0, 1000, 2000, 3000, 4000, 6000],
    final: 'hit',
  }
  const grade = (x) => x
  const result = evaluate(plan, grade, signal, 310)
  assert.equal(result.wrongPreview, true)
  assert.equal(result.leadMs, 64)
  assert.equal(result.latencyMs, 19)
  assert.equal(result.lastPacketLagMs, 8)
  assert.equal(result.endAfterFileMs, 29)
  const delayed = { ...plan, us: [0, 300000, 0, 0, 0, 0] }
  const clipped = evaluate(delayed, grade, signal, 600)
  assert.equal(clipped.wrongPreview, false)
  assert.equal(clipped.leadMs, null)
  assert.equal(clipped.latencyMs, 75)
  assert.equal(evaluate({ ...plan, final: 'none' }, grade, signal, 310).leadMs, null)
  assert.throws(() => evaluate({ ...plan, us: [0, 0] }, grade, signal, 310))
})

test('원문 지연에 세션 초기화와 보류도 포함한다', () => {
  const rows = Array.from({ length: 20 }, (_, i) => {
    const plan = { us: [1000, i * 1000], final: i ? 'none' : 'hit', history: [] }
    return { text: { parallel: evaluate(plan, (x) => x) } }
  })
  const summary = summarize(rows, 'text', 'parallel')
  assert.equal(summary.hit, 1)
  assert.equal(summary.offered, 1)
  assert.equal(summary.latencyMs.p50, 10)
  assert.equal(summary.latencyMs.p95, 19)
  assert.equal(summary.commitMs.p95, 18)
})

const dev = process.env.DAERO_INTENT_DEV
test('저장된 시간과 대역으로 원문 96개 및 음성 두 조건의 전체 집계 검증', { skip: !dev }, () => {
  const data = fixtures(dev)
  const { streams, texts } = data.inputs
  const sample = data.cases.values().next().value
  const testVM = grader(sample, 0)
  const program = (side) => [{ type: 'program', source: sample.solutions[side].source }]
  assert.equal(testVM(program(0)), 'hit')
  assert.equal(testVM(program(1)), 'miss')
  assert.equal(testVM(program(0).concat(program(0))), 'other')
  // 병렬 설계기는 실행하지 않는다. 공개판의 기록을 대역으로 쓴다.
  const speech = streams.map(({ id }) => {
    const { full, auto } = data.oldSpeech.get(id)
    return {
      id,
      full: { ...full, parallel: full.release },
      auto: { ...auto, parallel: auto.release },
    }
  })
  const text = texts.map(({ id }) => {
    const fixed = (final) => ({ history: [], final, us: [100, 1000] })
    const { release, research } = data.oldText.get(id)
    return {
      id,
      text: { release: fixed(release), research: fixed(research), parallel: fixed(release) },
    }
  })
  const { report } = score(data, [...speech, ...text])
  assert.equal(report.text.n, 64)
  assert.equal(report.textAll.n, 96)
  assert.equal(report.textAll.parallel.askOffered, 14)
  assert.equal(report.textAll.parallel.limitOffered, 11)
  assert.equal(report.textAll.parallel.hit, undefined)
  for (const mode of ['full', 'auto']) {
    assert.equal(report[mode].n, 128)
    assert.deepEqual(report[mode].parallel, report[mode].release)
  }
  assert.equal(report.full.research.early, 5)
  assert.equal(report.auto.research.wrongPreview, 99)
  assert.equal(report.full.release.latencyMs.p95, 94.585)
  assert.equal(report.auto.clipped, 13)
})
