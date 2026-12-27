// Recompute every saved terminal program against the same public-interface
// checks. Only live runs can remeasure timings or see dropped interim work.
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { jsonl, hash } from '../generation/score.js'
import { programStream } from '../../program-model.js'
import { createMachine, plan, designGoal } from '../../public/index.js'
import { preferWords } from '../../public/question-review.js'
import { verify, fromVM } from './probe.js'
import { observeVM } from './entry.js'
import { distribution, spoken, entries, end, entryTime } from '../goals/statistics.js'
import { replayFrames, timeline } from '../goals/timeline.js'

const file = (p) => new URL(p, import.meta.url)
const input = (p) => readFile(file(p), 'utf8')
const data = (name) => '../results/questions/' + name
const digest = async (name) => hash(await input(name))
const pilot = await jsonl(file('pilot.jsonl'))
const challenge = await jsonl(file('challenge.jsonl'))
const more = await jsonl(file('more.jsonl'))
const order = await jsonl(file('order.jsonl'))
const ending = await jsonl(file('ending.jsonl'))
const oldPlanner = '3422dd1c94727d5051cf669826c4ad5b71dbb82a611c9caaacb29c0358e2237c'
const entryPlanner = '27f03928a70a4d40a56c3e31bbb2b298f8f1fd13b3722bfcfa5891e05deb384d'
// Recorded before the final-syllable check and formatting (5886cb4).
const wordsPlanner = 'ddd184330bee06232cb972f490e253a0502c381bd32dad4243bf185137df2f97'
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
    // These captures are pinned to the compiler at 67792a0. Later
    // experiments can stage both sort directions before the last adjective.
    assert.equal(planner, oldPlanner)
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

// Recompute the earliest uninterrupted window from the timestamped browser
// actions. Separately check the projections in the VM. The VM has no clock.
function checkOrder(task, row, frames) {
  let entry = null,
    finished = null,
    lost = 0,
    last = -1
  for (const [index, time, observed, wrote, ranked] of row.actions) {
    assert.ok(index > last && time >= row.events[index][0] && time <= row.checked)
    assert.ok((!ranked && !wrote) || observed)
    last = index
    if (entry != null && (!observed || wrote)) lost++
    if (wrote || !observed) {
      entry = observed ? time : null
      finished = null
    }
    if (!ranked) finished = null
    else finished ??= time
    if (observed || index === frames.length - 1) {
      const program = frames[index].specs[0]?.source
      const check = observeVM(task, program && createMachine(program))
      assert.equal(check.observed, observed, task.id + ' ' + index)
      assert.equal(check.ranked, ranked, task.id + ' ' + index)
    }
  }
  assert.equal(last, frames.length - 1)
  assert.equal(row.entry ?? null, entry)
  assert.equal(row.finished, finished)
  assert.equal(row.lost, lost)
  assert.equal(row.passed, finished != null)
  assert.equal(row.source, frames.at(-1).specs[0]?.source ?? null)
}

// Holding recognition fixed shows when the right fields would have been
// available in principle. No playback, painting or input time is included.
function opportunity(task, row, frames) {
  let at = null
  for (const step of frames) {
    const src = step.specs[0]?.source
    const outcome = observeVM(task, src && createMachine(src))
    if (!outcome.observed) at = null
    else at ??= step.time
  }
  return at != null && at <= end(row)
}

const paired = []
const orderRuns = [
  ['before-', 'order'],
  ['', 'order'],
  ['tail-', 'order'],
  ['', 'ending'],
  ['tail-', 'ending'],
  ['words-tail-', 'ending'],
  ['words-tail-', 'order'],
]
for (const [prefix, cohort] of orderRuns) {
  const tasks = cohort === 'order' ? order : ending
  const before = prefix === 'before-'
  const name = prefix + voice.replace('challenge', cohort)
  const raw = await input(data(name + '.json'))
  const { suite, questions, slots, planner, logs } = JSON.parse(raw)
  assert.equal(suite, name)
  assert.equal(questions, cohort)
  assert.equal(slots, await digest('../../public/slot-weights.js'))
  const words = prefix.startsWith('words-')
  assert.equal(planner, before ? oldPlanner : words ? wordsPlanner : entryPlanner)
  let stillAccepted = 0
  const frozen = JSON.parse(await input(data(name + '-frames.json')))
  assert.equal(frozen.input, hash(raw))
  assert.deepEqual(
    logs.map((r) => [r.id, r.speaker]),
    tasks.map((r) => [r.id, r.speaker])
  )
  let archived = 0,
    current = 0
  for (const [i, r] of logs.entries()) {
    const frames = replayFrames(r, i, frozen)
    assert.ok(r.ended > 0 && r.duration > 0 && r.final === r.events.at(-1)[0])
    assert.equal(frames.length, r.events.length)
    checkOrder(tasks[i], r, frames)
    if (opportunity(tasks[i], r, frames)) archived++
    if (opportunity(tasks[i], r, timeline(r))) current++
    if (r.tails != null) {
      assert.ok(prefix.endsWith('tail-'))
      assert.ok(Number.isInteger(r.tails) && r.tails >= 1 && r.tails <= 32)
    }
    if (r.wordChoice) assert.ok(words && r.review)
    if (r.wordChanged) {
      assert.ok(r.wordChoice && r.review[3])
      assert.equal(r.review[2], r.events.at(-1)[1])
      const [, first, second] = r.review
      const accepted = preferWords(first, second, designGoal(first), designGoal(second))
      if (accepted) stillAccepted++
      // Re-evaluate the outcome only. The archival browser timings stay fixed.
      const source = plan(accepted ? second : first)?.[0]?.source
      assert.equal(observeVM(tasks[i], source && createMachine(source)).ranked, r.passed)
    }
  }
  const passed = logs.filter((r) => r.passed)
  const event = (r) => r.events[r.actions.find(([, time]) => time === r.finished)[0]][0]
  const lead = distribution(passed.map((r) => event(r) - end(r)))
  const apply = distribution(passed.map((r) => r.finished - event(r)))
  console.log(
    name,
    JSON.stringify({
      entry: entries(logs),
      rank: spoken(logs),
      ...(cohort === 'order'
        ? {
            cafe: entries(logs.slice(0, 4)),
            other: entries(logs.slice(4)),
          }
        : {}),
      proposed: logs.filter((r) => r.tails).length,
      wordHints: logs.filter((r) => r.wordChoice).length,
      wordChanges: logs.filter((r) => r.wordChanged).length,
      stillAccepted,
      opportunities: { archived, current },
      rankEvent: lead,
      afterEvent: apply,
    })
  )
  paired.push(logs)
}
const diffs = []
for (const [index, a] of paired[0].entries()) {
  const b = paired[1][index]
  assert.equal(a.duration, b.duration)
  if (a.passed && b.passed && a.entry != null && b.entry != null)
    diffs.push(entryTime(a) - entryTime(b))
}
console.log('entry gain on paired rank passes', JSON.stringify(distribution(diffs)))
for (const [index, tasks] of [
  [1, order],
  [3, ending],
]) {
  const matched = []
  let text = 0
  for (const [i, task] of tasks.entries()) {
    const a = paired[index][i]
    const b = paired[index + 1][i]
    assert.equal(a.duration, b.duration)
    if (a.passed && b.passed) matched.push(a.finished - end(a) - (b.finished - end(b)))
    const source = plan(task.request)?.[0]?.source
    if (observeVM(task, source && createMachine(source)).ranked) text++
  }
  console.log(
    orderRuns[index][1],
    'text passes with current planner',
    text,
    'paired rank gain',
    JSON.stringify(distribution(matched))
  )
}
