// A ground-truth generator independent of the language implementation.
// The app gets only a sequence of states. Interventions are deliberately
// outside the supplied path. Keep rank-deficient tasks in the denominator.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createMachine, plan, answerExample, synthesize } from '../../public/index.js'

const digest = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16)

export const seed = 1807455226
export function challenges(initialSeed = seed) {
  let state = initialSeed >>> 0
  const pick = (min, max) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return min + Math.floor(((max - min + 1) * state) / 4294967296)
  }
  return Array.from({ length: 120 }, (_, id) => {
    const size = 2 + (id % 2)
    const fields = Array.from({ length: size }, (_, j) => 'v' + id + '_' + j)
    const action = 'Step' + id
    const ko = id % 4 < 2
    const weights = fields.map(() => fields.map(() => pick(-2, 2)))
    const bias = fields.map(() => pick(-4, 4))
    const step = (row) =>
      weights.map((eq, j) => eq.reduce((total, w, i) => total + w * row[i], bias[j]))
    const frames = [fields.map(() => pick(-5, 5))]
    for (let i = 0; i < size + 2; i++) frames.push(step(frames.at(-1)))
    // Independent rank check via an integer determinant of the first
    // differences. For an affine system, successive differences also form
    // a linear recurrence. A dependent prefix cannot later gain rank.
    const differences = frames
      .slice(1, size + 1)
      .map((row, i) => row.map((x, j) => x - frames[i][j]))
    const [[a, b, c], [d, e, f], [g, h, i] = []] = differences
    const det =
      size === 2 ? a * e - b * d : a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
    const unique = new Set(frames.slice(0, -1).map((x) => x.join())).size
    const sufficient = det !== 0 && unique >= size + 2
    const text = ko
      ? action +
        ' 버튼을 누르면 ' +
        fields.join('와 ') +
        '가 ' +
        frames.map((row) => row.join('와 ')).join(' 다음 ') +
        '로 바뀌어.'
      : 'Press ' +
        action +
        ' to change ' +
        fields.join(' and ') +
        ' from ' +
        frames.map((row) => row.join(' and ')).join(' to ')
    const next = () => {
      let v
      do v = fields.map(() => pick(-100, 100))
      while (frames.some((r) => r.every((value, k) => value === v[k])))
      return v
    }
    const interventions = [next(), next()]
    const expected = interventions.map((start) => [step(start), step(step(start))])
    return {
      id,
      fields,
      action,
      text,
      hash: digest(text),
      sufficient,
      interventions,
      expected,
      step,
    }
  })
}

export function auditDynamics(record) {
  const tasks = challenges(record.seed)
  assert.equal(record.trials.length, tasks.length)
  const samples = [],
    totals = []
  const questions = []
  for (const [i, row] of record.trials.entries()) {
    const task = tasks[i]
    assert.equal(row.id, i)
    assert.equal(row.hash, task.hash)
    const result = plan(task.text)
    assert.equal(Boolean(row.actual), Boolean(result), task.text)
    if (!result) {
      // Simulated user. The unknown transition is available to this
      // scorer only. Do not include these extra turns in browser timing.
      let text = task.text
      let count = 0
      while (count < 4) {
        const q = synthesize(text)?.question
        if (!q) break
        assert.deepEqual(q.names, task.fields)
        const updated = answerExample(text, q, task.step(q.values).join(' '))
        assert.ok(updated)
        text = updated
        count++
      }
      const recovered = plan(text)
      if (recovered) {
        const m = createMachine(recovered[0].source)
        for (const [k, start] of task.interventions.entries()) {
          task.fields.forEach((n, j) => m.set(n, start[j]))
          for (const values of task.expected[k]) {
            m.press(task.action)
            assert.deepEqual(
              task.fields.map((n) => m.read(n)),
              values
            )
          }
        }
        questions.push(count)
      }
      continue
    }
    assert.equal(result[0].type, 'program')
    assert.ok(row.ready >= 0 && row.frame >= row.ready)
    const m = createMachine(result[0].source)
    const actual = task.interventions.map((v) => {
      task.fields.forEach((name, j) => m.set(name, v[j]))
      return [1, 2].map(() => {
        m.press(task.action)
        return task.fields.map((name) => m.read(name))
      })
    })
    assert.deepEqual(row.actual, actual)
    samples.push(row)
    if (JSON.stringify(actual) === JSON.stringify(task.expected)) totals.push(row)
  }
  const q = (key, p) =>
    samples.map((s) => s[key]).sort((a, b) => a - b)[Math.ceil(samples.length * p) - 1]
  const sufficient = tasks.filter((t) => t.sufficient).length
  return {
    attempts: tasks.length,
    sufficient,
    accepted: samples.length,
    passed: totals.length,
    missedWithEvidence: tasks.filter((t) => t.sufficient && !record.trials[t.id].actual).length,
    guessedWithoutEvidence: samples.filter((row) => !tasks[row.id].sufficient).length,
    wrong: samples.length - totals.length,
    medianReady: q('ready', 0.5),
    p95Ready: q('ready', 0.95),
    medianFrame: q('frame', 0.5),
    recoveredWithOracle: questions.length,
    oneAnswer: questions.filter((n) => n === 1).length,
    twoAnswers: questions.filter((n) => n === 2).length,
    oracleAnswers: questions.reduce((a, b) => a + b, 0),
  }
}
