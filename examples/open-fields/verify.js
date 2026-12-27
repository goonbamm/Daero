import { generate } from './designer.js'
import { createMachine } from '../../public/program.js'
import { createJournal } from './journal.js'

function check(ok, message = 'assertion failed') {
  if (!ok) throw new Error(message)
}
function equal(a, b) {
  check(JSON.stringify(a) === JSON.stringify(b), JSON.stringify({ actual: a, expected: b }))
}
function trial(goal) {
  const result = generate(goal)
  check(result, goal)
  const machine = createMachine(result.program.source)
  const view = (kind, index = 0) => machine.view.filter((v) => v.kind === kind)[index]
  const fill = (values) => {
    for (const [name, v] of Object.entries(values)) check(machine.set(name, v), name)
  }
  const enter = (values, button = '추가') => {
    fill(values)
    check(machine.press(button), goal)
  }
  return { machine, view, fill, enter }
}

function trip() {
  const { machine, view, enter, fill } = trial('여럿이 여행하는데 누가 얼마를 냈는지 헷갈려')
  enter({ 이름: '민' }, '참여자 추가')
  for (const n of [-1, 0, 0.1, 1e9 + 1]) {
    fill({ 결제액_원: n })
    check(!machine.press('결제 기록'))
  }
  enter({ 이름: '진', 결제액_원: 138000 }, '결제 기록')
  enter({ 이름: '하', 결제액_원: 72000 }, '결제 기록')
  enter({ 이름: '진', 결제액_원: 15000 }, '결제 기록')
  equal(view('table').value, [
    ['민', 0, 75000, -75000],
    ['진', 153000, 75000, 78000],
    ['하', 72000, 75000, -3000],
  ])
  enter({ 이름: '하', 결제액_원: 101 }, '결제 기록')
  const balances = view('table').value
  equal(
    balances.map((row) => row[2]),
    [75034, 75034, 75033]
  )
  equal(
    balances.reduce((sum, row) => sum + row[3], 0),
    0
  )
  check(machine.press(view('list', 1).id, 3))
  equal(view('show').value, 225000)
  check(machine.undo())
  equal(view('show').value, 225101)
}
const fridgeGoal = '냉장고에 둔 채소가 자꾸 상해서 버리게 돼'
function queue() {
  const { machine, view, enter, fill } = trial(fridgeGoal)
  for (const date of [20230229, 19000229, 20241032, 20240631, 20241200, 20241309, 20241212.1]) {
    fill({ 식재료: '과일', 소비기한: date })
    check(!machine.press('추가'), String(date))
  }
  enter({ 식재료: '배추', 소비기한: 20241002 })
  enter({ 식재료: '두부', 소비기한: 20240229 })
  enter({ 식재료: '양파', 소비기한: 20240701 })
  const all = [
    ['두부', 20240229],
    ['양파', 20240701],
    ['배추', 20241002],
  ]
  equal(view('list').value, all)
  check(machine.press(view('list').id, 1))
  equal(view('list').value, [all[0], all[2]])
  equal(view('list', 1).value, [all[1]])
  check(machine.press(view('list', 1).id, 0))
  equal(view('list').value, all)
  check(machine.undo())
  equal(view('list', 1).value, [all[1]])
}
function key() {
  const { machine, view, enter, fill } = trial('가족끼리 우리 고양이가 약을 먹었는지 헷갈려')
  const entry = { 대상: '별이', 약품: 'A', 날짜: 20261125, 회차: '아침', 담당자: '현' }
  enter(entry)
  fill({ 대상: ' 별이 ', 담당자: '하' })
  check(!machine.press('추가'))
  check(view('alert').enabled)
  for (const diff of [{ 대상: '달이' }, { 약품: 'B' }, { 날짜: 20261126 }, { 회차: '저녁' }])
    enter({ ...entry, ...diff })
  equal(view('list').value.length, 5)
}
function observations() {
  const first = trial('호실별 장비별 처음 검사한 날짜를 정리하고 싶어')
  first.enter({ 호실: 'N', 장비: '1/A', 날짜: 20251015 })
  first.enter({ 호실: 'N/1', 장비: 'A', 날짜: 20241105 })
  first.enter({ 호실: 'N', 장비: '1/A', 날짜: 20250215 })
  equal(first.view('table').value, [
    ['N', '1/A', 20250215],
    ['N/1', 'A', 20241105],
  ])
  const latest = trial('실험실마다 가장 최근에 언제 점검했는지 궁금해')
  for (const date of [20240801, 20250619, 20240112]) latest.enter({ 실험실: 'A', 날짜: date })
  equal(latest.view('table').value, [['A', 20250619]])
  const status = trial('구역마다 관리자와 점검 여부를 기록하고 싶어')
  status.enter({ 구역: 'B', 관리자: '박', 점검여부: true })
  equal(status.view('list').value, [['B', '박', true]])
  const time = trial('수업마다 제목과 시작 시각을 적고 싶어')
  time.fill({ 수업: 'A', 제목: '꽃', 시작시각: 2369 })
  check(!time.machine.press('추가'))
  time.enter({ 시작시각: 0 })
  equal(time.view('list').value, [['A', '꽃', 0]])
  const rank = trial('지점별 진동수의 평균이 가장 낮은 곳이 어디인지 궁금해')
  for (const [지점, 진동수] of [
    ['A', 22],
    ['B', 13],
  ])
    rank.enter({ 지점, 진동수 })
  equal(rank.view('table').value, [
    ['B', 13],
    ['A', 22],
  ])
  rank.enter({ 지점: 'A', 진동수: 0 })
  equal(rank.view('table').value, [
    ['A', 11],
    ['B', 13],
  ])
}

function revisions() {
  const j = createJournal()
  const q = '작업실마다 습도가 평균 얼마인지 궁금해'
  const rows = () => j.current.machine.view.find((v) => v.kind === 'table').value
  equal(j.submit(q, false).phase, 'draft')
  check(j.set('작업실', 'A'))
  for (const v of [16, 20, 24]) {
    check(j.set('습도', v))
    check(j.press('추가'))
  }
  equal(j.submit(q, true).phase, 'applied')
  equal(rows(), [['A', 20]])
  equal(j.submit(q.replace('평균', '최저')).phase, 'applied')
  equal(rows(), [['A', 16]])
  equal(j.submit(fridgeGoal, false).phase, 'listening')
  equal(j.submit(fridgeGoal).phase, 'confirm')
  equal(rows(), [['A', 16]])
  j.cancel()
  check(!j.next)
  equal(j.submit('비가 올까').phase, 'unsupported')
  equal(rows(), [['A', 16]])
  equal(j.submit(fridgeGoal).phase, 'confirm')
  check(j.undo())
  check(!j.next)
  equal(j.submit(q).phase, 'applied')
  equal(rows(), [['A', 18]])
  equal(j.submit(fridgeGoal).phase, 'confirm')
  equal(j.confirm().phase, 'applied')
  equal(j.current.machine.view.find((v) => v.kind === 'list').value, [])
  check(!j.current.machine.canUndo)
}

function combinations() {
  const operations = [
    ['입력량에 보조량을 더한', (a, b) => a + b],
    ['입력량에서 보조량을 뺀', (a, b) => a - b],
    ['입력량에 보조량을 곱한', (a, b) => a * b],
    ['입력량을 보조량으로 나눈', (a, b) => a / b],
    ['입력량과 보조량의 차이', (a, b) => Math.abs(a - b)],
  ]
  const sum = (xs) => xs.reduce((a, b) => a + b, 0)
  const stats = {
    최대: (xs) => Math.max(...xs),
    최소: (xs) => Math.min(...xs),
    합계: sum,
    평균: (xs) => sum(xs) / xs.length,
  }
  let n = 0
  for (const [phrase, transform] of operations) {
    for (const [stat, aggregate] of Object.entries(stats)) {
      for (const [direction, order] of [
        ['높은', -1],
        ['낮은', 1],
      ]) {
        const q = '공정별로 ' + phrase + ' 값의 ' + stat + '를 ' + direction + ' 순서로 보고 싶어'
        const t = trial(q)
        if (phrase.includes('나눈')) {
          t.fill({ 공정: 'X', 입력량: 3, 보조량: 0 })
          check(!t.machine.press('추가'))
        }
        const oracle = new Map()
        for (const [group, a, b] of [
          ['X', 9, 3],
          ['Y', 2, 8],
          ['X', 5, 5],
          ['Y', 13, 2],
          ['Z', 17, 4],
          ['X', 100, 31],
        ]) {
          t.enter({ 공정: group, 입력량: a, 보조량: b })
          if (!oracle.has(group)) oracle.set(group, [])
          oracle.get(group).push(transform(a, b))
          const rows = [...oracle].map(([name, xs]) => [name, aggregate(xs)])
          rows.sort((left, right) => order * (left[1] - right[1]))
          equal(t.view('table').value, rows)
        }
        n++
      }
    }
  }
  return n
}

export function verify() {
  trip()
  queue()
  key()
  observations()
  revisions()
  const negatives = [
    '내일 날씨를 알려 줘',
    '관리자에게 자동으로 전송해 줘',
    '두 사람 사이 송금해 줘',
    '창고별로 온도의 평균이 10 이상일 때 알려 줘',
    '친구들끼리 누가 낸 돈을 차등 정산해 줘',
    '실험실마다 습도가 평균 얼마인지 센서로 확인해 줘',
    '호실마다 처음과 최근 날짜를 비교해 줘',
    '구역마다 농도를 무게로 나누고 다시 부피로 나눈 값의 평균을 알고 싶어',
    '창고마다 물품과 도난 여부를 기록해 <script>',
    '약을 먹었는지 헷갈려. 복용량은 얼마야?',
    'ㄱ'.repeat(201),
    '',
    '생성',
    null,
    42,
  ]
  for (const q of negatives) equal(generate(q), null)
  return {
    workflows: 3,
    observations: 5,
    revisions: true,
    rejections: negatives.length,
    combinations: combinations(),
  }
}
