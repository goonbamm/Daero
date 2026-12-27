import test from 'node:test'
import assert from 'node:assert/strict'
import { compileOutline, createMachine, designGoal, plan } from '../public/index.js'

function app(request) {
  const [spec] = plan(request) ?? []
  assert.ok(spec?.source, request)
  const runtime = createMachine(spec.source)
  assert.equal(compileOutline(designGoal(request)?.outline, runtime.title), spec.source)
  return runtime
}
const value = (m, label) => m.view.find((v) => v.label === label)?.value
const table = (m) => m.view.find((v) => v.kind === 'table').value
const button = (m) => m.press(m.view.find((v) => v.kind === 'button' && v.enabled).id)

test('per-trip clauses bind a capacity even when the last word is headcount', () => {
  for (const [query, people, seats] of [
    ['총 31명이고 한 번에 데려갈 수 있는 인원이 6명이면 몇 번 운행해?', 31, 6],
    ['한 번에 실을 수 있는 인원이 4명이고 총 18명인데 차를 몇 번 운행해야 해?', 18, 4],
    ['한 번에 5명이고 전체 인원이 23명이야. 몇 번 운행해야 해?', 23, 5],
  ]) {
    const m = app(query)
    assert.equal(value(m, '전체_인원'), people)
    assert.equal(value(m, '정원'), seats)
    assert.equal(value(m, '운행_횟수'), Math.ceil(people / seats))
    m.set('정원', 1)
    assert.equal(value(m, '운행_횟수'), people)
  }
})

test('budget and price can arrive in either order, and both remain editable', () => {
  for (const [query, limit, unit] of [
    ['4만원 예산이면 수첩을 개당 2800원에 얼마나 사도 될까', 40000, 2800],
    ['개당 450원인 종이를 4500원 예산으로 몇 장 사면 될까', 4500, 450],
    ['예산이 9만원이면 한 권에 21000원인 책을 몇 권 살 수 있어?', 90000, 21000],
  ]) {
    const m = app(query)
    assert.equal(value(m, '예산_원'), limit)
    assert.equal(value(m, '개당_가격'), unit)
    assert.equal(value(m, '최대_수량'), Math.floor(limit / unit))
    assert.equal(value(m, '남은_예산'), limit % unit)
    m.set('예산_원', 17)
    m.set('개당_가격', 4)
    assert.equal(value(m, '최대_수량'), 4)
    assert.equal(value(m, '남은_예산'), 1)
    m.set('개당_가격', 0)
    assert.equal(value(m, '최대_수량'), '—')
  }
  for (const query of [
    '예산 안에 배송비 포함해서 얼마나 주문할 수 있어?',
    '할인 쿠폰도 있는데 예산으로 몇 권 살 수 있어?',
    '이번 달 남은 예산을 알고 싶어',
  ])
    assert.doesNotMatch(designGoal(query)?.outline ?? '', /최대_수량/)
})

test('recurring deposits do not imply a known account balance', () => {
  const m = app('내 목표는 70만 원이고 현재까지 매달 5만 원씩 저축했어')
  assert.equal(value(m, '목표_금액'), 700000)
  assert.equal(value(m, '저축액_원'), 50000)
  assert.equal(value(m, '합계 저축액 원'), 0)
  button(m)
  m.set('저축액_원', 7000)
  button(m)
  assert.equal(value(m, '합계 저축액 원'), 57000)
  assert.equal(value(m, '남은_금액'), 643000)
  const duration = app('목표 30만원 채우는데 월 15000원씩 모으면 몇 달이나 걸릴까')
  assert.equal(value(duration, '필요한_개월'), 20)
})

test('unresolved states, activity summaries and event dates keep distinct roles', () => {
  const outline = (goal) => designGoal(goal)?.outline ?? ''
  assert.match(outline('누구한테 일을 배정했는지랑 완료한 게 궁금해'), /^할_일 담당자 .*done/)
  assert.match(outline('가방에 넣을 물건 중에 아직 안 챙긴 건 뭐지?'), /^준비물 .*done/)
  assert.match(outline('여행용품 중에 안 챙긴 것만 확인할래'), /^준비물 .*done/)
  assert.match(
    outline('저번에 자전거를 언제 고쳤는지 날짜별로 기억하고 싶어'),
    /기록일@ 내용 .*asc 기록일/
  )
  assert.match(
    outline('동아리에서 등산과 스케치 중 어느 활동에 제일 시간을 많이 썼나?'),
    /by 활동_항목 .*sum/
  )
  assert.doesNotMatch(outline('친구한테 맡긴 물건을 돌려받았는지 확인하고 싶어'), /할_일 담당자/)
  const borrowed = outline('가장 먼저 대여한 물건을 대여한 날짜 순서로 보고 싶어')
  assert.match(borrowed, /asc 빌린_날짜/)
  assert.doesNotMatch(borrowed, /반납일@/)
})

test('retrospective repeats keep observations, separate tuples and recompute on undo', () => {
  const m = app('누가 같은 업무를 몇 회 반복했어?')
  const add = (who, task) => {
    m.set('담당자', who)
    m.set('작업', task)
    button(m)
  }
  add('가', '나 다')
  add('가 나', '다')
  add('가', '나 다')
  add('가', '나 다')
  assert.deepEqual(table(m), [
    ['가', '나 다', 3, 2],
    ['가 나', '다', 1, 0],
  ])
  m.undo()
  assert.equal(table(m)[0][3], 1)
  m.press(m.view.find((v) => v.kind === 'list').id, 0)
  assert.ok(table(m).every((r) => r[2] === 1 && r[3] === 0))
  const daily = app('담당자들이 하루에 같은 일을 몇 번 중복했는지 기록하고 싶어')
  for (const day of ['2025-01-02', '2025-01-03', '2025-01-02']) {
    daily.set('담당자', '영')
    daily.set('작업', '점검')
    daily.set('날짜', day)
    button(daily)
  }
  assert.deepEqual(
    table(daily).map((r) => r.slice(-2)),
    [
      [2, 1],
      [1, 0],
    ]
  )
  assert.match(
    designGoal('기획자별로 같은 작업을 몇 번 반복했는지 궁금해').outline,
    /by 기획자_이름 작업/
  )
  for (const invalid of [
    '대상 | repeats',
    '대상 | by 대상 | repeats 대상',
    '대상 | by 대상 | repeats | repeats',
  ])
    assert.equal(compileOutline(invalid, '검사'), null)
  assert.doesNotMatch(
    designGoal('누가 같은 일을 몇 번 했는지 확인해서 중복을 막아 줘')?.outline ?? '',
    /repeats/
  )
})

test('ordinary pauses and connectors preserve the measured quantity', () => {
  const spaced = '코딩 운동 악기 중 어느 활동에 시간을 제일 많이 썼어?'
  for (const text of [spaced, spaced.replace('코딩 운동 악기', '코딩, 운동, 악기')]) {
    const m = app(text)
    for (const [label, minutes] of [
      ['A', 7],
      ['B', 10],
      ['A', 4],
    ]) {
      m.set('활동_항목', label)
      m.set('시간_분', minutes)
      button(m)
    }
    assert.deepEqual(table(m), [
      ['A', 11],
      ['B', 10],
    ])
  }
  const daily = app('매일 자기 전 네 장만 읽으면 다 읽는데 며칠이나 걸려?')
  assert.equal(value(daily, '하루_장수'), 4)
  daily.set('전체_장수', 31)
  assert.equal(value(daily, '필요한_일수'), 8)
})

test('a word fragment or an adverb alone does not choose the action', () => {
  assert.match(designGoal('편지지와 수첩을 각각 채워 놓고 있어')?.outline, /signed 수량 .*by 품목/)
  assert.ok(
    designGoal('주말마다 투표로 가장 지지를 많이 받은 사람 정하고 싶어')?.features.includes('votes')
  )
  assert.match(
    designGoal('청소할 때 자주 청소기가 고장나는데 언제 멈췄는지 궁금해')?.outline,
    /기록일@ .*asc 기록일/
  )
  assert.match(
    designGoal('매일 내 어느 점수를 기록했는지 평균을 알고 싶어')?.outline,
    /날짜@ 점수# .*mean 점수/
  )
})

test('hesitations do not introduce fields, swallow corrections or grant new capabilities', () => {
  const query = '기획자별로 같은 작업을 몇 번 반복했는지 궁금해'
  for (const prefix of ['음 저기 ', '어, 음... ', '그러니까, 있잖아요 '])
    assert.deepEqual(plan(prefix + query), plan(query))
  assert.equal(designGoal('음 저기 카메라를 켜고 자동으로 얼굴을 인식해줘'), null)
  assert.equal(designGoal('음 저기 내 계좌 잔액을 조회하고 친구에게 송금해 줘'), null)
  const adjusted = app('어 음, 한 번에 6명이고 전체 인원이 23명이야. 몇 번 운행해야 해?')
  assert.equal(value(adjusted, '정원'), 6)
  assert.equal(value(adjusted, '전체_인원'), 23)
})

test('separate payments call for a roster, a single bill only needs its size and headcount', () => {
  for (const complaint of [
    '여행에서 각자 쓴 돈을 공평하게 나누고 싶어',
    '친구들하고 제주도 갔다왔는데 내가 돈을 더 낸 건지 모르겠어',
    '회식 끝나고 동료끼리 돈 계산해야 해',
  ]) {
    const m = app(complaint)
    const press = (label) => m.press(m.view.find((v) => v.enabled && v.label === label).id)
    m.set('참여자', '휴')
    press('참여자 추가')
    for (const [name, cost] of [
      ['봄', 90],
      ['한', 75],
      ['봄', 15],
    ]) {
      m.set('참여자', name)
      m.set('결제_원', cost)
      press('결제 기록')
    }
    assert.deepEqual(table(m), [
      ['휴', 0, 60, -60],
      ['봄', 105, 60, 45],
      ['한', 75, 60, 15],
    ])
  }
  for (const other of [
    '여럿이 밥 먹고 똑같이 비용을 부담할 때 각자 얼마더라?',
    '친구들끼리 낸 돈을 소득 비율에 따라 나누고 싶어',
    '여행에서 각자 번 돈을 공평하게 나누고 싶어',
  ])
    assert.doesNotMatch(designGoal(other)?.outline ?? '', /roster/)
})

test('avoiding waste offers an earliest-first queue, never a food safety judgment', () => {
  for (const text of [
    '식재료를 제때 못 먹고 버리는 게 너무 아까워',
    '냉장고 속 반찬 버리는 일이 없었으면 좋겠어',
  ]) {
    const m = app(text)
    for (const [name, date] of [
      ['감', '2028-04-01'],
      ['두유', '2028-03-21'],
    ]) {
      m.set('식재료', name)
      m.set('소비기한', date)
      button(m)
    }
    const list = () => m.view.find((v) => v.kind === 'list')
    assert.deepEqual(
      list().value.map((row) => row[0]),
      ['두유', '감']
    )
    m.press(list().id, 0)
    assert.deepEqual(
      list().value.map((row) => row[0]),
      ['감']
    )
    m.undo()
    assert.deepEqual(
      list().value.map((row) => row[0]),
      ['두유', '감']
    )
  }
  assert.equal(plan('냉장고에서 찾은 반찬, 먹어도 안전할까?'), null)
})

test('a feared duplicate creates a manual log with a key across caregivers', () => {
  for (const phrase of [
    '우리 강아지 약 두 번 먹일까 봐 걱정돼',
    '할아버지가 오늘 약을 챙겨 드셨나 기억이 안 나',
  ]) {
    const m = app(phrase)
    function possible(carer, slot) {
      for (const [label, value] of Object.entries({
        대상: '누리',
        약품명: 'A',
        날짜: '2028-04-01',
        담당자: carer,
        회차: slot,
      }))
        m.set(label, value)
      return m.view.find((v) => v.kind === 'button').enabled
    }
    assert.ok(possible('봄', '가'))
    button(m)
    assert.ok(!possible('휴', '가'))
    assert.ok(possible('휴', '나'))
    button(m)
    assert.equal(m.view.find((v) => v.kind === 'list').value.length, 2)
    assert.ok(m.view.some((v) => v.kind === 'section' && v.label.includes('결정하지 마세요')))
  }
  for (const advice of [
    '약을 두 번 줬는데 어떡하지?',
    '약을 두 번 먹었어 병원 가야 돼?',
    '강아지 약을 두 번 먹여도 안전해?',
    '약을 몇 알 먹여야 할까?',
    '약 두 번 먹이기 전에 용량이 궁금해',
  ])
    assert.equal(plan(advice), null)
  assert.doesNotMatch(designGoal('예약을 두 번 잡을까봐 걱정돼')?.outline ?? '', /약품명/)
})

test('minimum capacity and the number of vehicles are opposite questions', () => {
  const m = app('한 번에 7명씩 타는 승합차를 37명이 이용하려면 몇 대 빌려야 해?')
  assert.equal(value(m, '차량_대수'), 6)
  assert.equal(value(app('37명이 7인승 차를 타면 몇 대가 필요해?'), '차량_대수'), 6)
  assert.equal(value(app('36명이 5대에 타면 차마다 몇 자리 필요해?'), '차량당_최대_인원'), 8)
  m.set('전체_인원', 35)
  assert.equal(value(m, '차량_대수'), 5)
  const inverse = app('전체 36명이 5대에 타려면 한 대에 몇 명까지 탈 수 있어야 해?')
  assert.equal(value(inverse, '차량당_최대_인원'), 8)
  assert.equal(value(inverse, '기본_배정량'), 7)
  assert.equal(value(inverse, '한_명_더_탈_차량'), 1)
  inverse.set('차량_대수', 6)
  assert.equal(value(inverse, '차량당_최대_인원'), 6)
  assert.equal(value(inverse, '한_명_더_탈_차량'), 0)
})

test('whole work units can be distributed without losing the remainder', () => {
  const m = app('9일 동안 185문제를 풀려면 매일 몇 문제씩 해야 돼?')
  assert.equal(value(m, '기본_배정량'), 20)
  assert.equal(value(m, '하나_더할_일수'), 5)
  for (const total of [0, 1, 3, 33, 99, 284, 1000000000]) {
    m.set('전체_문제', total)
    for (const days of [1, 3, 5, 7, 10, 21, 30000]) {
      m.set('사용할_일수', days)
      const extra = value(m, '하나_더할_일수')
      assert.ok(extra >= 0 && extra < days)
      assert.equal(value(m, '기본_배정량') * days + extra, total)
      assert.equal(value(m, '하루에_최대_문제'), Math.ceil(total / days))
    }
  }
  for (const invalid of [0, -1, 2.5]) {
    m.set('사용할_일수', invalid)
    assert.equal(value(m, '기본_배정량'), '—')
  }
  const pages = app('280쪽을 일주일 안에 읽으려면 하루에 몇 쪽씩 읽어야 해?')
  assert.equal(value(pages, '사용할_일수'), 7)
  assert.equal(value(pages, '하루에_최대_쪽'), 40)
  const estimate = app('목표를 달성하려면 하루에 책을 몇 페이지 읽어야 할까?')
  estimate.set('전체_페이지', 430)
  estimate.set('사용할_일수', 15)
  assert.equal(value(estimate, '하나_더할_일수'), 10)
  for (const other of [
    '주말은 제외하고 8일 동안 매일 몇 쪽씩 읽어야 해?',
    '일주일에 소설 10쪽씩 읽으려면 며칠 걸려?',
    '하루에 몇 시간 일해야 할까?',
  ])
    assert.doesNotMatch(designGoal(other)?.outline ?? '', /기본_배정량/)
})

test('least recent activity orders grouped maxima, independent of entry order', () => {
  for (const [request, key] of [
    ['어떤 다육이가 제일 오랫동안 물을 못 먹었는지 알고 싶어', '다육이'],
    ['점검한 지 가장 오래된 장비부터 하나씩 보고 싶어', '대상'],
    ['제일 오래 안 본 친구한테 먼저 연락하려고 해', '사람'],
  ]) {
    const m = app(request)
    for (const [name, date] of [
      ['해', '2029-02-01'],
      ['별', '2029-03-01'],
      ['해', '2029-04-03'],
      ['별', '2029-02-02'],
    ]) {
      m.set(key, name)
      m.set('날짜', date)
      button(m)
    }
    assert.deepEqual(table(m), [
      ['별', '2029-03-01'],
      ['해', '2029-04-03'],
    ])
  }
  assert.match(
    designGoal('발표자별로 첫 발표였던 날이 언제인지 알고 싶어')?.outline,
    /earliest 날짜/
  )
  assert.match(
    designGoal('베란다마다 화분별로 마지막으로 물을 준 날짜를 비교하고 싶어')?.outline,
    /by 베란다 화분 .*latest 날짜/
  )
  assert.doesNotMatch(
    designGoal('가장 오랫동안 걸었던 시간을 기록하고 싶어')?.outline ?? '',
    /latest/
  )
})

test('a return deadline retains the counterparty, while a task keeps its own date', () => {
  const m = app('동네 도서관에서 빌려준 책이 언제 돌아와야 하는지 모르겠어')
  for (const [name, date] of [
    ['별', '2028-11-12'],
    ['해', '2028-10-23'],
  ]) {
    m.set('물건', '시집')
    m.set('상대방', name)
    m.set('반납일', date)
    button(m)
  }
  assert.deepEqual(m.view.find((v) => v.kind === 'list').value, [
    ['시집', '해', '2028-10-23'],
    ['시집', '별', '2028-11-12'],
  ])
  assert.match(
    designGoal('수제 케이크 주문이 늘어서 배달할 날짜를 놓칠까 봐 걱정돼')?.outline,
    /할_일 날짜@ .*asc 날짜 .*done/
  )
})

test('opening a named ledger does not implicitly request a different aggregate', () => {
  for (const request of [
    '오늘 가계부를 열어 줘',
    '지난 달 지출 내역을 띄워',
    '이번 달 지출 기록을',
  ])
    assert.deepEqual(plan(request), plan('가계부'))
  for (const request of [
    '이번 달 지출 기록을 합산해줘',
    '이번 주 지출 기록을 모아 총액을 보고 싶어',
    '이번 주에 쓴 돈을 기록하고 싶어',
  ]) {
    assert.equal(plan(request)[0].type, 'program')
    assert.match(designGoal(request).outline, /during 날짜 .*sum 지출액/)
  }
})
