import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMachine } from '../../public/program.js'
import { valid } from '../../public/schema.js'
import { interactive } from './interactive.mjs'

function run(text) {
  const specs = interactive(text)
  assert.ok(valid(specs), text)
  assert.equal(specs.length, 1)
  const vm = createMachine(specs[0].source)
  const view = (label) => vm.view.find((v) => v.label === label)?.value
  return { ...vm, view }
}

test('a roster trims input, blocks duplicates, enforces capacity and allows withdrawal', () => {
  const vm = run('선착순 2명까지 신청자 이름을 추가하는 명단')
  assert.equal(vm.press('추가'), false)
  vm.set('이름', ' 민 ')
  vm.press('추가')
  vm.set('이름', '민')
  assert.equal(vm.press('추가'), false)
  vm.set('이름', '수')
  vm.press('추가')
  vm.set('이름', '채')
  assert.equal(vm.press('추가'), false)
  assert.equal(vm.view('남은 자리'), 0)
  vm.press('목록 · 눌러서 삭제', 0)
  assert.equal(vm.press('추가'), true)
  assert.deepEqual(vm.read('목록'), ['수', '채'])
  vm.undo()
  assert.deepEqual(vm.read('목록'), ['수'])
})

test('attendance and tasks keep counts consistent on removal', () => {
  const vm = run('출석부에 이름을 넣고 출석 체크')
  vm.set('이름', '나')
  vm.press('추가')
  vm.press('눌러서 출석 전환', 0)
  assert.equal(vm.view('출석'), 1)
  vm.press('목록 · 눌러서 삭제')
  assert.equal(vm.view('출석'), 0)
  const tasks = run('준비물 체크리스트 우산, 장갑, 수건')
  tasks.press('눌러서 완료 전환', 1)
  assert.equal(tasks.view('남은 일'), 2)
  assert.equal(tasks.view('완료율'), 1 / 3)
  tasks.press('완료한 일 삭제')
  assert.deepEqual(tasks.read('목록'), ['우산', '수건'])
  assert.equal(tasks.view('완료'), 0)
})

test('a queue calls the first person only when someone is waiting', () => {
  const vm = run('대기 명단에 이름을 추가하고 다음 사람을 호출')
  assert.equal(vm.press('다음 호출'), false)
  for (const name of ['병', '영']) {
    vm.set('이름', name)
    vm.press('추가')
  }
  vm.press('다음 호출')
  assert.equal(vm.view('현재 호출'), '병')
  assert.equal(vm.view('다음 순서'), '영')
})

test('polls retain ties and keep counts aligned with choices', () => {
  const vm = run('빨강, 초록 중 어느 쪽인지 투표')
  vm.press('한 표 추가', 0)
  vm.press('한 표 추가', 1)
  assert.deepEqual(vm.view('최다 득표'), ['빨강', '초록'])
  vm.press('한 표 추가', 1)
  vm.press('목록 · 눌러서 삭제', 0)
  assert.equal(vm.view('총 투표 수'), 2)
  assert.deepEqual(vm.view('최다 득표'), ['초록'])
  vm.press('투표 초기화')
  assert.equal(vm.view('총 투표 수'), 0)
})

test('draws without replacement exhaust the pool and can restart', () => {
  const vm = run('귤, 감, 배, 사과 중 중복 없이 2개씩 무작위 추첨')
  assert.equal(vm.read('추첨_수'), 2)
  assert.ok(vm.press('뽑기'))
  assert.ok(vm.press('뽑기'))
  assert.equal(new Set(vm.view('누적 당첨')).size, 4)
  assert.equal(vm.press('뽑기'), false)
  vm.press('다시 시작')
  assert.ok(vm.press('뽑기'))
})

test('team count, team size and shuffled order are different operations', () => {
  for (const [request, expected] of [
    ['2팀으로 무작위 편성', [1, 2, 1, 2, 1]],
    ['2명씩 무작위 팀 배정', [1, 1, 2, 2, 3]],
  ]) {
    const vm = run('가,나,다,라,마 ' + request)
    vm.press('팀 나누기')
    const rows = vm.view('편성 결과')
    assert.deepEqual(
      rows.map((row) => row[0]),
      expected
    )
    assert.equal(new Set(rows.map((row) => row[1])).size, 5)
  }
  const order = run('봄,여름,가을,겨울 순서 섞어줘')
  order.press('순서 섞기')
  assert.deepEqual([...order.view('순서')].sort(), ['봄', '여름', '가을', '겨울'].sort())
})

test('numeric draws are bounded, unique and inclusive, dice can repeat', () => {
  const vm = run('14부터 17까지 숫자 4개 랜덤 뽑기')
  vm.press('뽑기')
  assert.deepEqual([...vm.view('결과')].sort(), [14, 15, 16, 17])
  vm.set('개수', 5)
  assert.equal(vm.press('뽑기'), false)
  const dice = run('주사위 8개 굴리기')
  dice.press('굴리기')
  assert.equal(dice.view('결과').length, 8)
  assert.ok(dice.view('결과').every((x) => x >= 1 && x <= 6))
  assert.equal(
    dice.view('합계'),
    dice.view('결과').reduce((a, b) => a + b)
  )
})

test('a scoreboard identifies the winner, stops scoring and resets', () => {
  const vm = run('3팀 점수판, 2점씩 올리고 4점 먼저 도달하면 승리')
  vm.set('팀3', '백팀')
  vm.press('팀3 +2')
  vm.press('팀3 +2')
  assert.equal(vm.read('종료'), true)
  assert.deepEqual(vm.view('선두'), ['백팀'])
  assert.equal(vm.press('팀1 +2'), false)
  vm.press('새 경기')
  assert.deepEqual(vm.read('점수'), [0, 0, 0])
})

test('progress accepts both direct input and a bounded stepper', () => {
  const vm = run('목표 90쪽 현재 30쪽 진행률 계산')
  assert.equal(vm.view('달성률'), 1 / 3)
  vm.set('현재', 90)
  assert.equal(vm.view('남은 양'), 0)
  const clicks = run('버튼으로 3씩 증가하는 카운터 최대 6')
  clicks.press('더하기')
  clicks.press('더하기')
  assert.equal(clicks.press('더하기'), false)
  assert.equal(clicks.read('현재'), 6)
  clicks.press('빼기')
  assert.equal(clicks.read('현재'), 3)
})

test('ordinary timer and bill splitting use the existing widgets', () => {
  assert.deepEqual(interactive('집중 12분 30초, 휴식 90초 타이머'), [
    { type: 'timer', seconds: 750, rest: 90 },
  ])
  assert.deepEqual(interactive('식사비 54000원을 3명이 더치페이'), [
    { type: 'split', amount: 54000, people: 3 },
  ])
  assert.equal(interactive('12분 자동 반복 타이머'), null)
  assert.equal(interactive('3시간 타이머'), null)
})

test('small calculators recompute on each edit', () => {
  const cost = run('32000원에서 25% 할인하면 얼마')
  assert.equal(cost.view('결제 금액 · 원'), 24000)
  cost.set('할인율', 101)
  assert.equal(cost.view('결제 금액 · 원'), '—')
  const dates = run('두 날짜 차이 계산')
  dates.set('시작일', '2024-02-28')
  dates.set('종료일', '2024-03-01')
  assert.equal(dates.view('일수'), 2)
  dates.set('시작일_포함', true)
  assert.equal(dates.view('일수'), 3)
  const words = run('공백 제외 글자 수와 단어 수')
  words.set('내용', ' 첫째  둘째\n셋째')
  assert.equal(words.view('공백 제외'), 6)
  assert.equal(words.view('단어 수'), 3)
})

test('record queries and uncertain requests fall through', () => {
  for (const text of [
    '구입한 준비물 가격을 기록하고 합계 표시',
    '이름을 추가하고 월별 통계',
    '목표 대비 날짜별 독서 기록',
    '물 5잔',
    '',
    null,
  ])
    assert.equal(interactive(text), null)
})

test('word boundaries remain correct at the full VM text limit', () => {
  const vm = run('글자수와 단어수')
  vm.set('내용', '가'.repeat(512))
  assert.equal(vm.view('단어 수'), 1)
  assert.equal(vm.view('공백 제외'), 512)
  vm.set('내용', ' '.repeat(512))
  assert.equal(vm.view('단어 수'), 0)
  vm.set('내용', '나 '.repeat(256))
  assert.equal(vm.view('단어 수'), 256)
  assert.equal(vm.view('공백 제외'), 256)
})

test('explicit timing roles and date values survive compilation', () => {
  const time = [{ type: 'timer', seconds: 420, rest: 120 }]
  assert.deepEqual(interactive('집중 7분 휴식 2분 타이머'), time)
  assert.deepEqual(interactive('2분 쉬고 7분 집중하는 타이머'), time)
  assert.equal(run('2024-05-29에서 2024-06-02 두 날짜 차이').view('일수'), 4)
  assert.equal(interactive('2024-02-31에서 2024-06-02 두 날짜 차이'), null)
})

test('selection and splitting do not replace sorting or unit-aware arithmetic', () => {
  for (const text of [
    '가격을 기록한 목록 중 하나를 골라줘',
    '메뉴 중 가장 저렴한 걸 골라줘',
    '학생들에게 사과를 똑같이 나누려면',
    '1부터 400까지 정수 350개 무작위 뽑기',
  ])
    assert.equal(interactive(text), null)
})
