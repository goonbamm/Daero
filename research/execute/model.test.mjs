import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { core, grades } from './traces.mjs'
import { render, labels } from './compile.mjs'
import { createControl, createSelected } from './selected.mjs'
import { createSession } from '../../public/session.js'
import { createMachine } from '../../public/program.js'
const raw = (file) => readFileSync(new URL(file, import.meta.url))
const read = (file) => JSON.parse(raw(file))
const dev = raw('dev.jsonl').toString().trim().split('\n').map(JSON.parse)
test('freeze the winner and all reference programs with distinct training dependencies', () => {
  const training = read('results/training.json')
  const { selected } = read('results/selection.json')
  const weight = training.models.find((row) => row.variant === selected)
  assert.equal(createHash('sha256').update(raw('weights.json')).digest('hex'), weight.sha256)
  const known = new Set(read('results/cores.json'))
  for (const r of dev) {
    const { source, packet } = render(labels(r), r.plan.limit)
    assert(!known.has(core(packet).core))
    assert(grades(source, r).hit)
  }
})
test('guarded first commits match stored rule and learned results', () => {
  const { selected, scores } = read('results/selection.json')
  for (const [key, planner] of [
    ['grammar', createControl()],
    [selected, createSelected()],
  ]) {
    let hit = 0
    for (const row of dev) {
      const turn = createSession({ planner, guard: planner.guard }).begin()
      turn.preview(row.text.slice(0, 10))
      const app = turn.commit(row.text).visible
      if (app.length === 1 && app[0].source && grades(app[0].source, row).hit) hit++
    }
    assert.equal(hit, scores[key].hit)
  }
})
test('blank and unsupported requests do not produce side effects', () => {
  for (const planner of [createSelected(), createControl()]) {
    for (const text of [
      '',
      '카메라로 물건을 매번 기록해 줘',
      '알림을 매일 보내 줘',
      '이'.repeat(513),
    ])
      assert.equal(planner(text), null)
    for (const prompt of ['건당 3.5를 넘는 무게 합계를 기록해 줘', '각 팀의 점수 평균을 구해 줘']) {
      const specs = planner(prompt)
      assert(specs?.[0]?.source)
      createMachine(specs[0].source)
    }
  }
})
