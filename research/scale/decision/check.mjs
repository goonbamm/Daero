// Public, post-hoc regression probes. Only public input and view operations are
// used here. The expected values are literals, independent of the expressions.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFlow } from '../../../public/flow-compiler.js'
import { createMachine } from '../../../public/program.js'
import { dates, keys } from './probes.mjs'

const tests = {
  R03({ set, add, press, expect }) {
    set({ 오늘: '2026-05-10' })
    const plant = (화분, 마지막, 간격) => add('저장', { 화분, 마지막, 간격 })
    plant('바질', '2026-05-08', 2)
    plant('민트', '2026-05-06', 3)
    plant('로즈메리', '2026-05-09', 5)
    expect('물 주기', ['바질', '민트'])
    press('물 주기', 1)
    expect('물 주기', ['바질'])
    expect('예정', [
      ['바질', '2026-05-10'],
      ['민트', '2026-05-13'],
      ['로즈메리', '2026-05-14'],
    ])
    set({ 오늘: '2026-05-12' })
    expect('물 주기', ['바질'])
    set({ 오늘: '2026-05-13' })
    press('물 주기', 0)
    expect('물 주기', ['민트'])
    press('물 주기', 0)
    expect('물 주기', [])
  },
  R04({ set, expect }) {
    set({ 오늘: '2026-06-05', 마감: '2026-06-09', 총쪽수: 200, 읽음: 91 })
    expect('평일', 3)
    expect('하루', 37)
    set({ 읽음: 110 })
    expect('하루', 30)
    set({ 오늘: '2026-06-06', 마감: '2026-06-07' })
    expect('평일', 0)
    expect('하루', '평일 없음')
    set({ 오늘: '2028-02-28', 마감: '2028-03-01' })
    expect('평일', 3)
  },
  R10({ set, add, expect }) {
    set({ 시급: 12000 })
    add('저장', { 출근: '22:00', 퇴근: '02:00', 휴게: 30 })
    expect('총분', 210)
    expect('수당', 42000)
    add('저장', { 출근: '18:00', 퇴근: '21:00', 휴게: 0 })
    expect('총분', 390)
    expect('수당', 78000)
    set({ 시급: 6000 })
    expect('수당', 39000)
  },
  R12({ set, expect }) {
    set({ 출발일: '2026-03-01', 출발: '00:30', 이동: 35, 여유: 15 })
    expect('나갈 날', '2026-02-28')
    expect('나갈 시각', '23:40')
    set({ 이동: 10 })
    expect('나갈 날', '2026-03-01')
    expect('나갈 시각', '00:05')
    set({ 출발일: '2028-03-01', 이동: 16 })
    expect('나갈 날', '2028-02-29')
    expect('나갈 시각', '23:59')
  },
  S02({ add, press, expect }) {
    const one = ['2026-05-02', '22:40', '06:10'],
      two = ['2026-05-04', '17:00', '21:20']
    add('저장', { 근무일: one[0], 출근: one[1], 퇴근: one[2], 휴게: 40 })
    add('저장', { 근무일: two[0], 출근: two[1], 퇴근: two[2], 휴게: 15 })
    expect('근무별', [
      [...one, 40, 410],
      [...two, 15, 245],
    ])
    expect('총분', 655)
    press('수정', 0)
    add('저장', { 휴게: 25 })
    expect('근무별', [
      [...one, 25, 425],
      [...two, 15, 245],
    ])
    expect('총분', 670)
  },
  S05({ set, expect }) {
    set({ 첫차: '07:10', 막차: '09:10', 간격: 15, 도착: '08:25' })
    expect('다음 편', [
      ['08:25', 0],
      ['08:40', 15],
      ['08:55', 30],
    ])
    set({ 도착: '08:54' })
    expect('다음 편', [
      ['08:55', 1],
      ['09:10', 16],
    ])
    set({ 도착: '09:11' })
    expect('다음 편', [])
    set({ 도착: '06:59' })
    expect('다음 편', [
      ['07:10', 11],
      ['07:25', 26],
      ['07:40', 41],
    ])
  },
  S06({ set, add, press, expect }) {
    set({ 오늘: '2026-02-28' })
    for (const [식품, 기한] of [
      ['두부', '2026-02-27'],
      ['우유', '2026-02-28'],
      ['달걀', '2026-03-02'],
      ['치즈', '2026-03-03'],
    ])
      add('추가', { 식품, 기한 })
    expect('지남', ['두부'])
    expect('임박', ['우유', '달걀'])
    press('다 먹음', 1)
    expect('지남', ['두부'])
    expect('임박', ['달걀'])
    set({ 오늘: '2026-03-01' })
    expect('임박', ['달걀', '치즈'])
  },
  S13({ set, add, expect }) {
    set({ 오늘: '2026-06-10' })
    for (const 공구 of ['망치', '드릴', '톱']) add('등록', { 공구 })
    add('대여', { 공구: '드릴', 대여자: '은호', 기한: '2026-06-09' })
    add('대여', { 공구: '톱', 대여자: '소라', 기한: '2026-06-10' })
    expect('가능', ['망치'])
    expect('연체', [['드릴', '은호']])
    add('반납', { 공구: '드릴' })
    expect('가능', ['망치', '드릴'])
    expect('연체', [])
    expect('대여 중', [['톱', '소라', '2026-06-10']])
    add('대여', { 공구: '드릴', 대여자: '우주', 기한: '2026-07-20' })
    expect('가능', ['망치'])
  },
  R02({ set, add, expect }) {
    set({ 결제자: '민지', 식비: 45000, 술값: 18000 })
    for (const [참가자, 마심] of [
      ['민지', false],
      ['수진', true],
      ['지호', true],
    ])
      add('등록', { 참가자, 마심 })
    expect('송금', [
      ['수진', '민지', 24000],
      ['지호', '민지', 24000],
    ])
    add('등록', { 참가자: '민지', 마심: true })
    expect('송금', [
      ['수진', '민지', 21000],
      ['지호', '민지', 21000],
    ])
    set({ 결제자: '수진' })
    expect('송금', [
      ['민지', '수진', 21000],
      ['지호', '수진', 21000],
    ])
  },
  R09({ add, press, expect }) {
    const game = (가, 나, 득점가, 득점나) => add('저장', { 가, 나, 득점가, 득점나 })
    game('솔', '달', 2, 0)
    game('달', '별', 1, 0)
    game('별', '솔', 1, 0)
    expect('순위', [
      ['솔', 3, 1, 1],
      ['별', 3, 0, 2],
      ['달', 3, -1, 3],
    ])
    press('수정', 0)
    add('저장', { 득점가: 1 })
    expect('순위', [
      ['솔', 3, 0, 1],
      ['달', 3, 0, 1],
      ['별', 3, 0, 1],
    ])
    game('솔', '달', 1, 1)
    expect('순위', [
      ['솔', 4, 0, 1],
      ['달', 4, 0, 1],
      ['별', 3, 0, 3],
    ])
  },
  R11({ add, press, expect }) {
    for (const [사람, 사진] of [
      ['엄마', '봄'],
      ['아빠', '봄'],
      ['나', '여름'],
      ['동생', '여름'],
    ])
      add('투표', { 사람, 사진 })
    expect('표수', [
      ['봄', 2],
      ['여름', 2],
    ])
    expect('공동 선두', ['봄', '여름'])
    add('투표', { 사람: '아빠', 사진: '여름' })
    expect('표수', [
      ['봄', 1],
      ['여름', 3],
    ])
    expect('공동 선두', ['여름'])
    press('투표')
    expect('표수', [
      ['봄', 1],
      ['여름', 3],
    ])
  },
  R15({ add, expect }) {
    add('설정', { 항목: '식비', 초기액: 50000 })
    add('설정', { 항목: '교통비', 초기액: 30000 })
    add('추가', { 항목: '식비', 지출: 32000 })
    add('추가', { 항목: '교통비', 지출: 12000 })
    expect('현황', [
      ['식비', 32000, 18000, '남음'],
      ['교통비', 12000, 18000, '남음'],
    ])
    expect('전체', 36000)
    add('추가', { 항목: '식비', 지출: 23000 })
    expect('현황', [
      ['식비', 55000, -5000, '초과'],
      ['교통비', 12000, 18000, '남음'],
    ])
    expect('전체', 13000)
  },
  S04({ add, expect }) {
    for (const [사람, 가능일] of [
      ['민지', '4,5'],
      ['수호', '4,6'],
      ['가람', '5,6'],
      ['유나', '4,5'],
    ])
      add('저장', { 사람, 가능일 })
    expect('최다 참석일', [
      ['4', 3, '가람'],
      ['5', 3, '수호'],
    ])
    add('저장', { 사람: '유나', 가능일: '5' })
    expect('최다 참석일', [['5', 3, '수호']])
    add('저장', { 사람: '유나', 가능일: '5, 5' })
    expect('최다 참석일', [['5', 3, '수호']])
  },
  S08({ add, expect, set }) {
    set({ 조회일: '2026-03-10' })
    add('설정', { 고양이: '나비', 목표: 55 })
    add('설정', { 고양이: '호두', 목표: 65 })
    add('추가', { 고양이: '나비', 급여: 22 })
    add('추가', { 고양이: '나비', 급여: 18 })
    add('추가', { 고양이: '호두', 급여: 30 })
    expect('현황', [
      ['나비', 40, -15, '부족'],
      ['호두', 30, -35, '부족'],
    ])
    add('추가', { 고양이: '나비', 급여: 19 })
    const final = [
      ['나비', 59, 4, '초과'],
      ['호두', 30, -35, '부족'],
    ]
    expect('현황', final)
    set({ 조회일: '2026-03-11' })
    expect('현황', [
      ['나비', 0, -55, '부족'],
      ['호두', 0, -65, '부족'],
    ])
    set({ 조회일: '2026-03-10' })
    expect('현황', final)
  },
  S11({ add, expect }) {
    add('설정', { 항목: '식비', 초기액: 80000 })
    add('설정', { 항목: '교통비', 초기액: 30000 })
    add('추가', { 항목: '식비', 지출: 12500 })
    add('추가', { 항목: '식비', 지출: 6300 })
    add('추가', { 항목: '교통비', 지출: 1500 })
    expect('현황', [
      ['식비', 18800, 61200, '남음'],
      ['교통비', 1500, 28500, '남음'],
    ])
    expect('전체', 89700)
    add('이체', { 항목: '식비', 받을항목: '교통비', 이체액: 10000 })
    expect('현황', [
      ['식비', 28800, 51200, '남음'],
      ['교통비', -8500, 38500, '남음'],
    ])
    expect('전체', 89700)
  },
  S14({ add, press, expect }) {
    const game = (가, 나, 득점가, 득점나) => add('저장', { 가, 나, 득점가, 득점나 })
    game('가영', '보라', 11, 4)
    game('보라', '다솜', 11, 8)
    game('다솜', '가영', 11, 9)
    expect('순위', [
      ['가영', 1, 5, 1],
      ['다솜', 1, -1, 2],
      ['보라', 1, -4, 3],
    ])
    press('수정', 0)
    add('저장', { 득점가: 8, 득점나: 11 })
    expect('순위', [
      ['보라', 2, 6, 1],
      ['다솜', 1, -1, 2],
      ['가영', 0, -5, 3],
    ])
  },
}

const goals = JSON.parse(readFileSync(new URL('../../flow/open.json', import.meta.url)))
const groups = { dates: '날짜·시각', keys: '키와 집계' }
const prior = readFileSync(new URL('../../flow/gaps.ko.md', import.meta.url), 'utf8')
const archive = JSON.parse(readFileSync(new URL('../../flow/results.json', import.meta.url))).open

function run(id, source) {
  const vm = createMachine(source)
  let checks = 0,
    undos = 0
  function act(fn) {
    const before = vm.view
    assert.equal(fn(), true, id)
    const after = vm.view
    assert(vm.undo(), id)
    assert.deepEqual(vm.view, before, id)
    assert.equal(fn(), true, id)
    assert.deepEqual(vm.view, after, id)
    undos++
  }
  function set(values) {
    for (const [name, value] of Object.entries(values)) {
      const field = vm.view.find((x) => x.label === name)
      assert(field, name)
      if (field.value !== value) act(() => vm.set(name, value))
    }
  }
  const press = (name, index = 0) => act(() => vm.press(name, index))
  function expect(name, expected) {
    const matches = vm.view.filter((x) => x.label === name)
    assert.equal(matches.length, 1, name)
    assert.deepEqual(matches[0].value, expected, 'value ' + id + ' ' + name)
    checks++
  }
  tests[id]({
    set,
    press,
    expect,
    add: (name, values) => {
      set(values)
      press(name)
    },
  })
  assert(checks >= 2 && undos > 0)
  return { checks, undos }
}
// Break one semantic connection at a time. Require a compiled, runnable
// counterexample caught by a displayed-value check, never a parser rejection.
const changes = {
  R03: ['it[1]<=', 'it[1]<'],
  R04: ['ceil(', 'floor('],
  R10: ['누적*시급', '유급*시급'],
  R12: ['floor((분/1440))', '0'],
  S02: ['-휴게', '-0'],
  S05: ['it<=minuteNumber(막차)', 'it<minuteNumber(막차)'],
  S06: ['기준+2', '기준+1'],
  S13: ['it[2]<', 'it[2]<='],
  R02: ['술값/음주', '술값/3'],
  R09: ['?acc[-1][3]', '?(i+1)'],
  R11: ['find(표,(it[0]==사람))<0', 'true'],
  R15: ['sum(map(누계,it[2]))', '지출'],
  S04: ['find(응답,(it[0]==사람))<0', 'true'],
  S08: ['it[2]==조회일', 'true'],
  S11: ['(-이체액)', '이체액'],
  S14: ['누계,2,true', '누계,2,false'],
}
const observations = []
for (const [group, graphs] of Object.entries({ dates, keys })) {
  const ids = prior
    .split('\n')
    .filter((x) => x.includes('| ' + groups[group] + ' |'))
    .map((x) => x.split('|')[1].trim())
  assert.equal(ids.length, 8)
  assert.deepEqual(Object.keys(graphs).sort(), ids.sort())
  for (const [id, graph] of Object.entries(graphs)) {
    assert.equal(goals.filter((x) => x.id === id).length, 1)
    const rows = archive.rows.filter((x) => x.id === id && x.name === 'flow')
    assert.equal(rows.length, 1)
    assert.equal(rows[0].pass, false)
    const source = compileFlow(JSON.parse(JSON.stringify(graph)))
    assert(source, id)
    const counts = run(id, source)
    const [before, after] = changes[id]
    assert.equal(source.split(before).length, 2, id)
    const wrong = source.replace(before, after)
    createMachine(wrong)
    assert.throws(
      () => run(id, wrong),
      (e) => e instanceof assert.AssertionError && e.message.startsWith('value ' + id + ' '),
      id
    )
    observations.push({ id, group, original: rows[0].route, nodes: graph.nodes.length, ...counts })
  }
}
assert.deepEqual(observations.map((x) => x.id).sort(), Object.keys(tests).sort())
assert.deepEqual(Object.keys(tests).sort(), Object.keys(changes).sort())
console.table(observations)
console.log('Rejected semantic mutations:', observations.length)
console.log(
  'View checks:',
  observations.reduce((n, x) => n + x.checks, 0),
  'undo and replays:',
  observations.reduce((n, x) => n + x.undos, 0)
)
