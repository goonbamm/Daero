// Replay only the first browser submission of each targeted goal in the bounded VM.
// These probes address the recorded controls. Review the screens again for a new build.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { createMachine } from '../../public/program.js'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const goals = JSON.parse(read('held.json'))
const predictions = JSON.parse(read('predictions.json'))
const novelty = JSON.parse(read('novelty.json'))
const [meta, ...runs] = read('held-runs.jsonl').trim().split('\n').map(JSON.parse)
assert.equal(meta.goals, createHash('sha256').update(read('held.json')).digest('hex'))
assert.deepEqual(meta.arms, ['baseline', 'pointer', 'graph'])
assert.equal(goals.length, 12)
assert.equal(runs.length, goals.length * 6)
for (const [i, row] of runs.entries()) {
  const n = Math.floor(i / 6)
  assert.equal(row.id, goals[n].id)
  assert.equal(row.j, i % 6)
  assert.equal(row.arm, (n + Math.min(row.j, 5 - row.j)) % 3)
}

const history = '입력 기록 · 누르면 삭제'
const toggle = '완료 전환'
function replay(row, reasons, trace) {
  const vm = createMachine(row.source)
  const field = (label) => vm.view.find((v) => v.label === label)
  const get = (label) => field(label)?.value ?? null
  const messages = () => vm.view.filter((v) => v.kind === 'alert' && v.enabled).map((v) => v.value)
  const check = (condition, reason) => {
    if (!condition && !reasons.includes(reason)) reasons.push(reason)
  }
  const same = (actual, expected, reason) => check(isDeepStrictEqual(actual, expected), reason)
  function set(inputs) {
    for (const [k, value] of Object.entries(inputs)) {
      if (!field(k)) throw Error('Missing input ' + k)
      assert(vm.set(k, value))
    }
  }
  function press(label, index = 0, expected = true) {
    if (!field(label)?.interactive) throw Error('Missing action ' + label)
    same(
      vm.press(label, index),
      expected,
      label + (expected ? ' blocked' : ' unexpectedly allowed')
    )
  }
  function add(inputs, expected) {
    set(inputs)
    press('추가', 0, expected)
  }

  switch (row.id) {
    case 'H01': {
      const all = [['양말'], ['충전기']]
      const key = field('준비물') ? '준비물' : field('이름') ? '이름' : '항목'
      const pending = field('누르면 완료') ? '누르면 완료' : '선택한 기록'
      for (const value of ['양말', '충전기']) add({ [key]: value })
      add({ [key]: '양말' }, false)
      function observe(expected) {
        const items = get(history) ?? [
          ...get(pending),
          ...get('완료 · 누르면 복원').map((r) => r.slice(1)),
        ]
        trace.push({ items, pending: get(pending), status: get(toggle) })
        same(items.slice().sort(), all.slice().sort(), 'Duplicate item or lost history')
        same(get(pending), expected, 'Pending list does not follow completion')
      }
      const crowded = get(pending)?.length === 3
      const roster = crowded ? [...all, all[0]] : all
      observe(roster)
      if (!field(pending)) throw Error('No completion control or pending list')
      press(field(toggle) ? toggle : pending)
      observe(roster.slice(1))
      press(field(toggle) ? toggle : '완료 · 누르면 복원')
      observe(roster)
      if (field(toggle)) {
        press(toggle, 1)
        add({ [key]: '충전기' }, false)
        observe([all[0]])
        press(toggle, 0)
        observe([])
      }
      break
    }
    case 'H02': {
      // Deterministically test both ends of the random choice range.
      const random = Math.random
      const explicit = !!field('중복 없이 추첨')
      const draw = explicit ? '중복 없이 추첨' : '추첨'
      const count = explicit ? '남은 후보' : '인원'
      try {
        const first = []
        for (const sample of [0, 0.999]) {
          Math.random = () => sample
          vm.reset()
          const names = ['민지', '지호', '수현']
          for (const name of names) add({ [explicit ? '항목' : '이름']: name })
          const pool = new Set(names)
          same(get(count), 3, 'Wrong starting count')
          for (let i = 0; i < names.length; i++) {
            press(draw)
            const winner = explicit ? get('추첨 결과') : [get('선정')]
            if (!i) first.push(winner)
            trace.push({ sample, winner, remaining: get(count) })
            check(
              Array.isArray(winner) && winner.length === 1 && pool.delete(winner[0]),
              'Invalid or repeated draw'
            )
            same(get(count), 2 - i, 'Wrong remaining count')
          }
          press(draw, 0, false)
          same(get(count), 0, 'Empty pool changed')
        }
        check(!isDeepStrictEqual(...first), 'Draw insensitive to randomness')
      } finally {
        Math.random = random
      }
      break
    }
    case 'H03': {
      const dated = field('기준일')
      const date = '2026-01-07'
      if (dated) set({ 기준일: date, 날짜: date })
      const log = (분류, 값) => add(dated ? { 종목_이름: 분류, 시간_분: 값 } : { 분류, 값 })
      const sums = () => get(dated ? '비교 순위 · 합계 시간 분 내림차순' : '분류별 집계')
      for (const [분류, 값] of [
        ['걷기', 45],
        ['걷기', 20],
        ['수영', 35],
      ])
        log(분류, 값)
      for (const [extra, total] of [
        [0, 30],
        [12, 42],
        [30, 72],
      ]) {
        if (extra) log('수영', extra)
        trace.push(sums())
        same(
          sums().slice().sort(),
          [
            ['걷기', 50],
            ['수영', total],
          ].sort(),
          'Group sums do not cap each entry at 30'
        )
      }
      break
    }
    case 'H04': {
      // The group input can name a product. Require each amount on its own
      // visible history row as well as the balance after each change.
      if (field('개당_가격')) {
        for (const 개당_가격 of [1500, 2500]) {
          set({ 예산_원: 20000, 개당_가격 })
          trace.push({ 개당_가격, maximum: get('최대_수량') })
        }
        throw Error('Maximum quantity only, no basket or remaining budget')
      }
      if (field('물건')) {
        for (const [물건, 가격] of [
          ['사과', 1500],
          ['우유', 2500],
        ]) {
          add({ 물건, 가격 })
          trace.push({ items: get(history), groups: get('그룹별 비교') })
        }
        throw Error('Counts entries by item, no quantity or budget input')
      }
      set({ 예산: 20000 })
      const expected = []
      for (const [분류, 값, 수량, amount, balance] of [
        ['사과', 1500, 4, 6000, 14000],
        ['우유', 2500, 2, 5000, 9000],
        ['쌀', 3000, 3, 9000, 0],
      ]) {
        add({ 분류, 값, 수량 })
        expected.push([값, 분류, 수량, amount])
        trace.push({ items: get(history), balance: get('잔액') })
        same(get(history), expected, 'Missing or wrong per-item amounts')
        same(get('잔액'), balance, 'Wrong remaining budget')
      }
      set({ 예산: 21000 })
      trace.push({ budget: 21000, balance: get('잔액') })
      same(get('잔액'), 1000, 'Budget edit ignored')
      break
    }
    case 'H05': {
      for (const 수량 of [40, 50, 60, 70]) {
        set({ 수량 })
        press('기록')
        trace.push({ value: 수량, mean: get('평균') })
      }
      if (!field('하한')) throw Error('Unfiltered mean only, no threshold input')
      for (const [하한, mean] of [
        [50, 60],
        [60, 65],
        [70, 70],
      ]) {
        set({ 하한 })
        trace.push({ threshold: 하한, mean: get('평균') })
        same(get('평균'), mean, 'Wrong inclusive mean')
      }
      break
    }
    case 'H06': {
      if (!field(toggle)) throw Error('No room input or task completion control')
      const tasks = [
        ['안방', '창틀 닦기'],
        ['안방', '바닥 쓸기'],
        ['거실', '먼지 털기'],
      ]
      for (const [분류, 항목] of tasks) add({ 분류, 항목 })
      for (const [index, done] of [
        [0, [1, 0]],
        [2, [1, 1]],
        [0, [0, 1]],
      ]) {
        press(toggle, index)
        const groups = get('분류별 집계')
        trace.push({ groups, headers: field('분류별 집계')?.headers, tasks: get(toggle) })
        const completed = [done[0], false, done[1]]
        const status = tasks.map(([room, task], i) => [completed[i] ? '✓' : '○', task, 0, room])
        same(get(toggle), status, 'Individual task states are wrong')
        same(
          groups,
          [
            ['안방', 2, done[0]],
            ['거실', 1, done[1]],
          ],
          'Missing or wrong completed counts by room'
        )
      }
      break
    }
    case 'H07': {
      if (!field('추가')) throw Error('Static formula, no counter or periodic notification')
      trace.push({ initialGoal: get('목표') })
      set({ 목표: 50 })
      for (let i = 1; i <= 50; i++) {
        press('추가')
        const alerts = messages()
        if (i % 10 >= 9 || i % 10 === 0 || alerts.length)
          trace.push({ count: get('현재 값'), remaining: get('목표까지'), alerts })
        same(get('현재 값'), i, 'Wrong count')
        same(get('목표까지'), 50 - i, 'Wrong remainder')
        same(alerts.length > 0, i % 10 === 0, 'No reliable notification every ten reps')
      }
      break
    }
    case 'H08': {
      function game(sequence, label) {
        vm.reset()
        let a = 0,
          b = 0
        const points = []
        const before = reasons.length
        for (const side of ['start', ...sequence]) {
          if (side !== 'start') press(side + ' 득점')
          if (side === '가') a++
          if (side === '나') b++
          const winner =
            Math.max(a, b) >= 11 && Math.abs(a - b) >= 2 ? (a > b ? '가' : '나') : '미정'
          const server = Math.floor((a + b) / 3) % 2 ? '나' : '가'
          const scores = [get('가 점수'), get('나 점수')]
          const turn = get('현재 차례')
          const observed = get('승자')
          same(scores, [a, b], 'Wrong score')
          same(observed, winner, 'Wrong win condition')
          if (winner === '미정')
            same(turn, server, 'At ' + a + '–' + b + ' expected server ' + server + ', got ' + turn)
          if ([0, 2, 3, 6].includes(a + b) || a + b >= 20 || winner !== '미정')
            points.push({ scores, turn, winner: observed, alerts: messages() })
        }
        trace.push({ label, pass: before === reasons.length, points })
      }
      const tie = '가가나가가나' + '나나' + '가나'.repeat(6)
      game(tie + '가가', 'stated')
      game(tie + '가나나나', 'continued past deuce')
      game('나'.repeat(11), 'other side wins at 11')
      break
    }
    case 'H09': {
      if (!field('입고')) throw Error('No stock-in, sale guard or stock balance')
      const expected = []
      for (const [action, 수량, total, allowed] of [
        ['입고', 8, 8, true],
        ['사용', 5, 3, true],
        ['사용', 4, 3, false],
        ['입고', 2, 5, true],
        ['사용', 5, 0, true],
        ['사용', 1, 0, false],
      ]) {
        set({ 품목: '비누', 수량 })
        press(action, 0, allowed)
        const inventory = get('비교 순위 · 합계 수량 오름차순')
        const log = get('입출고 기록')
        if (allowed) expected.push(['비누', action === '입고' ? 수량 : -수량])
        trace.push({ action, amount: 수량, inventory, log })
        same(inventory, [['비누', total]], 'Wrong inventory')
        same(log, expected, 'Wrong stock history')
      }
      break
    }
    case 'H10': {
      for (let i = 1; i <= 120; i++) {
        press('추가')
        if (![39, 40, 59, 60, 99, 100, 119, 120].includes(i)) continue
        const phase = get('현재 단계')
        trace.push({ seconds: i, phase, progress: get('진행률') })
        same(phase, i % 60 >= 40 ? '휴식' : '운동', 'Missing or wrong phase')
        same(get('진행률'), i / 300, 'Wrong five-minute progress')
      }
      break
    }
    case 'H11':
    case 'H12': {
      if (field('할인액_원')) {
        // The section mentions percentages, but inspecting the unit and
        // entering the two numbers reveals a fixed amount in won.
        for (const 할인액_원 of [25, 10]) {
          set({ 정가_원: 48000, 할인액_원, 인원: 3 })
          trace.push({ 할인액_원, share: get('한 명당 금액 · 원') })
        }
        throw Error('Fixed deduction only, no discount rate')
      }
      if (field('후보') || field('우리 추가'))
        throw Error('Votes or scores only, no ticket price or budget')
      const dinner = row.id === 'H11'
      const input = dinner ? '인원' : '예산'
      const result = dinner ? '한 사람당' : '최대 수량'
      if (field(input)) set({ [input]: dinner ? 3 : 105000 })
      for (const [rate, answer] of dinner
        ? [
            [25, 12000],
            [10, 14400],
          ]
        : [
            [10, 4],
            [5, 5],
          ]) {
        set(dinner ? { 가격: 48000, 할인율: rate } : { 가격: 20000, 가산율: rate })
        trace.push({ rate, amount: get('계산 금액'), result: get(result) })
        check(!!field(input), 'Missing input ' + input)
        same(get(result), answer, 'Missing or wrong ' + result)
        if (!dinner) same(get('계산 금액'), rate === 10 ? 22000 : 21000, 'Wrong ticket price')
      }
      break
    }
    default:
      throw Error('No probe')
  }
}

function score(row) {
  const { id, arm, route } = row
  const reasons = [],
    trace = []
  if (row.declined) reasons.push('Request declined')
  else if (!row.source && row.id === 'H10' && row.tools) {
    trace.push(JSON.parse(row.tools))
    // public/widgets.js stops this manual two-mode timer at zero.
    reasons.push('Manual timer has no automatic cycling, five-minute target or percentage display')
  } else if (!row.source) reasons.push('No verified executable program')
  else {
    try {
      replay(row, reasons, trace)
    } catch (e) {
      reasons.push(e.message)
    }
  }
  const prediction = predictions.find((p) => p.id === id)
  assert.equal(prediction.text, goals.find((g) => g.id === id).text)
  const graph =
    arm === 2 &&
    /^Graph Transformer/.test(route) &&
    !!row.source &&
    row.source === prediction.source
  const novel = graph && novelty.find((p) => p.id === id).novel
  return { id, arm: meta.arms[arm], route, pass: !reasons.length, graph, novel, reasons, trace }
}

const results = runs.filter((r) => r.j < 3).map(score)
const summary = meta.arms.map((arm) => {
  const rows = results.filter((r) => r.arm === arm)
  const passed = rows.filter((r) => r.pass)
  return {
    arm,
    total: rows.length,
    passed: passed.map((r) => r.id),
    novelGraphPasses: passed.filter((r) => r.novel).map((r) => r.id),
  }
})
console.log(JSON.stringify({ summary, results }, null, 2))
