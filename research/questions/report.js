// Recompute every saved terminal program against the same public-interface
// checks. Only live runs can remeasure timings or see dropped interim work.
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { jsonl, hash } from '../generation/score.js'
import { programStream } from '../../program-model.js'
import { createMachine } from '../../public/index.js'
import { verify, fromVM } from './probe.js'
import { distribution, spoken } from '../goals/statistics.js'
import { replayFrames } from '../goals/timeline.js'

const file = (p) => new URL(p, import.meta.url)
const input = (p) => readFile(file(p), 'utf8')
const data = (name) => '../results/questions/' + name
const digest = async (name) => hash(await input(name))
const pilot = await jsonl(file('pilot.jsonl'))
const challenge = await jsonl(file('challenge.jsonl'))
const more = await jsonl(file('more.jsonl'))
const check = (task, source) => !!source && verify(task, fromVM(createMachine(source)))
const [meta, ...full] = await jsonl(file(data('pilot-model.jsonl')))
assert.equal(meta.instructions, await digest('../../examples/model/designer.txt'))
assert.equal(meta.grammar, await digest('../../examples/model/program.gbnf'))
assert.deepEqual(
  full.map((r) => r.id),
  pilot.map((r) => r.id)
)
for (const r of full) {
  let result = null
  try {
    for await (const part of programStream([r.output], { assist: true })) result = part.source
  } catch {
    result = null
  }
  assert.equal(r.source, result)
  assert.equal(!r.source, !!r.failed)
  assert.ok(r.done >= r.firstToken)
}
console.log(
  'questions program',
  JSON.stringify({
    n: full.length,
    valid: full.filter((r) => r.source).length,
    passed: full.filter((r, i) => check(pilot[i], r.source)).length,
    done: distribution(full.map((r) => r.done)),
  })
)

const voice = 'questions-challenge-zipformer-ko-review-early-refine'
const sets = [
  'questions-pilot-text',
  'questions-challenge-text',
  voice,
  'retest-questions-challenge-text',
  'retest-' + voice,
  'guarded-' + voice,
  'questions-more-text',
  voice.replace('challenge', 'more'),
]
for (const name of sets) {
  const raw = await input(data(name + '.json'))
  const { suite, synthetic, logs, questions, slots, planner } = JSON.parse(raw)
  assert.equal(suite, name)
  const source = questions === 'pilot' ? pilot : questions === 'more' ? more : challenge
  assert.equal(name.includes('-' + questions + '-'), true)
  if (questions === 'more' || name.startsWith('guarded-')) {
    assert.equal(slots, await digest('../../public/slot-weights.js'))
    assert.equal(planner, await digest('../../public/questions.js'))
  }
  const tasks = synthetic ? source.filter((t) => t.id.startsWith('ko-')) : source
  assert.deepEqual(
    logs.map((r) => r.id),
    tasks.map((t) => t.id)
  )
  assert.match(slots, /^[a-f0-9]{64}$/)
  assert.match(planner, /^[a-f0-9]{64}$/)
  const frozen = synthetic && JSON.parse(await input(data(name + '-frames.json')))
  if (frozen) assert.equal(hash(raw), frozen.input)
  for (const [i, r] of logs.entries()) {
    const task = tasks[i]
    if (!synthetic)
      assert.deepEqual(
        r.events.map((e) => e[1]),
        [task.request]
      )
    assert.equal(r.passed, check(task, r.source), suite + ' ' + task.id)
    assert.ok(r.checked >= r.final && r.events.at(-1)[0] === r.final)
    assert.ok(r.events.every(([at], i) => at >= (i ? r.events[i - 1][0] : 0)))
    if (r.passed)
      assert.ok(r.finished >= r.ready && r.ready >= r.events[0][0] && r.checked >= r.finished)
    else assert.equal(r.finished, null)
    if (frozen) {
      const frames = replayFrames(r, i, frozen)
      assert.equal(frames.length, r.events.length)
      assert.equal(r.source, frames.at(-1).specs[0]?.source ?? null)
      assert.ok(r.ended > 0 && r.duration > 0)
    }
  }
  const passed = logs.filter((r) => r.passed)
  const stats = synthetic
    ? spoken(logs)
    : {
        n: logs.length,
        passed: passed.length,
        within100: passed.filter((r) => r.finished <= 100).length,
        within250: passed.filter((r) => r.finished <= 250).length,
        observed: distribution(passed.map((r) => r.ready)),
        verified: distribution(passed.map((r) => r.finished)),
        end: distribution(logs.map((r) => r.checked)),
      }
  console.log(suite, JSON.stringify(stats))
}
