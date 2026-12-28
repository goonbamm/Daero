// Supplementary developer controls only. Replay the program captured by bench.mjs,
// never re-plan a request or fall back to the separately decoded network output.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createMachine } from '../../public/program.js'
import { readable } from '../../public/program-view.js'

const [runsFile, goalsFile] = process.argv.slice(2)
if (!runsFile) throw Error('Usage: node paired-control.mjs control-runs.jsonl [control-goals.json]')
const controls = JSON.parse(readFileSync(new URL('controlled.json', import.meta.url), 'utf8'))
const [meta, ...runs] = readFileSync(runsFile, 'utf8').trim().split('\n').map(JSON.parse)
const { arms, count } = meta
assert.deepEqual(arms, ['baseline', 'GRU', 'Transformer'])
assert.equal(count, 12)
assert.equal(controls.length, count)
assert.equal(runs.length, count * 6)
if (goalsFile) {
  const raw = readFileSync(goalsFile)
  assert.equal(createHash('sha256').update(raw).digest('hex'), meta.goals)
  assert.deepEqual(
    JSON.parse(raw),
    controls.map(({ id, text }) => ({ id, text }))
  )
}

const compact = (label) => readable(label).replaceAll(' ', '')
const aliases = {
  강수량: /^(강수량|강우량)$/,
  어획량: /^(항구별로?)?어획량$/,
  심부름: /^(심부름|할일)$/,
  별명: /^(별명|닉네임)$/,
  시급: /^시급(원)?$/,
  근무량: /^(근무량|근무시간)$/,
}

// A single measurement can have a generic input if its title supplies the
// subject. Also exercise a mistitled field when its type is unambiguous,
// recording its effects separately and withholding credit for the bad label.
function bind(vm, fields, issues) {
  const candidates = fields.map(({ kind, name }) => {
    const typed = vm.view.filter((v) => (v.format ?? v.kind) === kind)
    const matches = typed.filter(({ label }) => {
      const key = compact(label)
      return (
        key === name ||
        aliases[name]?.test(key) ||
        (fields.length === 1 &&
          typed.length === 1 &&
          compact(vm.title).includes(name) &&
          /^(측정값|수치|값|이름|항목)$/.test(key))
      )
    })
    assert(matches.length <= 1, 'Ambiguous input for ' + name)
    return { name, typed, match: matches[0] }
  })
  const taken = new Set(candidates.map((c) => c.match).filter(Boolean))
  return candidates.map(({ name, typed, match }) => {
    if (match) return match.label
    const rest = typed.filter((v) => !taken.has(v) && !/하한|상한|목표/.test(v.label))
    assert.equal(rest.length, 1, 'No unambiguous input for ' + name)
    issues.push({ expected: name, actual: rest[0].label })
    taken.add(rest[0])
    return rest[0].label
  })
}

// Exercise the same changes as combinations.mjs. Match labeled effects instead
// of source, operator order, output position or the absence of extra metrics.
function exercise(control, source, issues, trace) {
  const vm = createMachine(source)
  const inputs = bind(vm, control.expected.fields, issues)
  const find = (kind, pattern) => {
    const hits = vm.view.filter((v) => v.kind === kind && pattern.test(compact(v.label)))
    assert.equal(hits.length, 1, 'Expected one ' + kind + ' matching ' + pattern)
    return hits[0]
  }
  function set(label, value) {
    trace.push({ set: label, value })
    assert(vm.set(label, value))
  }
  function changeBound(pattern, initial, next) {
    const bound = find('num', pattern)
    assert.equal(bound.value, initial, 'Wrong initial threshold')
    set(bound.label, next)
  }
  function fill(...values) {
    assert.equal(values.length, inputs.length)
    inputs.forEach((label, i) => set(label, values[i]))
  }
  function press(view, index) {
    const accepted = vm.press(view.id, index)
    trace.push({ press: view.label, index, accepted })
    return accepted
  }
  function add(...values) {
    fill(...values)
    assert(press(find('button', /^(추가|기록|저장)$/)), 'Record rejected')
  }
  function duplicate(...values) {
    fill(...values)
    // Both disabled actions and idempotent insertions may preserve uniqueness.
    press(find('button', /^(추가|기록|저장)$/))
  }
  function read(view) {
    trace.push({ read: view.label, headers: view.headers, value: view.value })
    return view.value
  }
  const show = (label, expected) => assert.equal(read(find('show', label)), expected)
  const total = /합계|총합/
  const mean = /평균/
  const min = /최소|최솟/
  const max = /최대|최댓/
  const number = /개수|갯수|항목수|기록수|건수|횟수/
  function series(a, b, before, after) {
    add(6)
    add(2)
    show(a, before[0])
    show(b, before[1])
    add(7)
    show(a, after[0])
    show(b, after[1])
  }
  function table(a, b, expected, sorted = false) {
    const hits = vm.view.filter(
      (v) => v.kind === 'table' && [a, b].every((p) => v.headers.some((h) => p.test(compact(h))))
    )
    assert.equal(hits.length, 1, 'Missing or ambiguous table for ' + a + ', ' + b)
    const t = hits[0]
    const cols = [a, b].map((p) => t.headers.findIndex((h) => p.test(compact(h))))
    const rows = read(t).map((row) => cols.map((i) => row[i]))
    const byName = (x, y) => x[0].localeCompare(y[0], 'ko')
    assert.deepEqual(sorted ? rows : rows.sort(byName), sorted ? expected : expected.sort(byName))
  }
  function toggle(rows, index) {
    const list = () => find('list', /완료|체크/)
    const expected = (done) => rows.map((row, i) => [i === done ? '✓' : '○', ...row])
    assert.deepEqual(read(list()), expected(-1))
    assert(press(list(), index))
    assert.deepEqual(read(list()), expected(index))
    assert(press(list(), index))
    assert.deepEqual(read(list()), expected(-1))
  }
  const early = ['나', '2028-02-09'],
    late = ['가', '2028-03-15'],
    middle = ['다', '2028-03-02']
  switch (control.pair.join('+')) {
    case 'SUM+MAX':
      return series(total, max, [8, 6], [15, 7])
    case 'MEAN+MIN':
      return series(mean, min, [4, 2], [5, 2])
    case 'DELTA+MEAN':
      return series(mean, /직전|이전|증감|차이/, [4, -4], [5, 5])
    case 'COUNT+MIN':
      return series(min, number, [2, 2], [2, 3])
    case 'GROUP+GE':
      add('동', 17)
      add('동', 4)
      add('서', 25)
      table(/^항구$/, total, [
        ['동', 17],
        ['서', 25],
      ])
      changeBound(/하한|이상|최소|기준/, 17, 4)
      return table(/^항구$/, total, [
        ['동', 21],
        ['서', 25],
      ])
    case 'UNIQUE+DONE':
      add('가')
      add('나')
      duplicate('가')
      return toggle([['가'], ['나']], 1)
    case 'DISTINCT+PICK': {
      const draw = () => find('button', /추첨|뽑기|무작위/)
      assert.equal(press(draw()), false)
      add('수')
      duplicate('수')
      const random = Math.random
      function winner(sample) {
        // Probe both ends of the distribution without flaky random draws.
        Math.random = () => sample
        try {
          trace.push({ random: sample })
          assert(press(draw()))
          const result = read(find('show', /추첨|선정|당첨/))
          if (Array.isArray(result)) assert.equal(result.length, 1)
          return Array.isArray(result) ? result[0] : result
        } finally {
          Math.random = random
        }
      }
      assert.equal(winner(0), '수')
      show(number, 1)
      add('진')
      assert.deepEqual(new Set([winner(0), winner(0.999)]), new Set(['수', '진']))
      return show(number, 2)
    }
    case 'ASC+UNIQUE':
      add(...late)
      add(...early)
      duplicate('가', '2028-01-02')
      add(...middle)
      return table(/강좌/, /개강일/, [early, middle, late], true)
    case 'TARGET+MEAN':
      add(3)
      add(9)
      show(mean, 6)
      show(/목표까지|남은|잔여/, 18)
      assert.equal(read(find('meter', /달성|진행/)), 0.4)
      add(12)
      show(mean, 8)
      show(/목표까지|남은|잔여/, 6)
      return assert.equal(read(find('meter', /달성|진행/)), 0.8)
    case 'DESC+DONE':
      add(...early)
      add(...late)
      add(...middle)
      return toggle([late, middle, early], 0)
    case 'LE+MAX':
      add(14)
      add(23)
      add(42)
      show(max, 23)
      changeBound(/상한|이하|최대|기준/, 23, 20)
      return show(max, 14)
    case 'MUL+CEIL':
      fill(11, 1.2)
      show(/결과|급여|임금/, 14)
      fill(17, 2.25)
      show(/결과|급여|임금/, 39)
      fill(17, 2)
      return show(/결과|급여|임금/, 34)
    default:
      throw Error('Unknown probe')
  }
}

function score(control, row) {
  const { id, arm, j, route, source, tools, declined, errors } = row
  const issues = [],
    trace = []
  let failure = null
  try {
    assert(!declined, 'Declined')
    assert(!errors.length, 'Browser errors')
    assert(source && !tools, 'Unverified widget or missing program')
    exercise(control, source, issues, trace)
  } catch (error) {
    failure = error.message
  }
  return {
    id,
    pair: control.pair,
    arm: arms[arm],
    j,
    route,
    passed: failure === null && !issues.length,
    failure,
    labelIssues: issues,
    trace,
  }
}

const results = []
for (const [i, control] of controls.entries()) {
  const group = runs.slice(i * 6, i * 6 + 6)
  for (const [j, row] of group.entries()) {
    assert.equal(row.id, control.id)
    assert.equal(row.i, i + 1)
    assert.equal(row.j, j)
    assert.equal(row.arm, (i + Math.min(j, 5 - j)) % 3)
  }
  for (let arm = 0; arm < 3; arm++)
    results.push(
      score(
        control,
        group.find((r) => r.arm === arm)
      )
    )
}
const summary = arms.map((arm) => {
  const rows = results.filter((r) => r.arm === arm)
  const passed = rows.filter((r) => r.passed)
  return {
    arm,
    n: rows.length,
    passed: passed.length,
    ids: passed.map((r) => r.id),
    transformerPasses: passed.filter((r) => /transformer/i.test(r.route)).map((r) => r.id),
    gruPasses: passed.filter((r) => r.route.includes('실험 모델')).map((r) => r.id),
  }
})
console.log(
  JSON.stringify(
    {
      scope:
        'Supplementary developer-authored controls, not blind. First browser programs replayed in VM. Label issues and unverified effects fail.',
      goals: meta.goals,
      goalsFileVerified: Boolean(goalsFile),
      html: meta.html,
      summary,
      results,
    },
    null,
    2
  )
)
