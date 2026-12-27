import assert from 'node:assert/strict'
import test from 'node:test'
import { inferDurations } from '../public/durations.js'
import { createMachine } from '../public/program.js'

function scenario(text) {
  const plan = inferDurations(text)
  assert.ok(plan, text)
  const app = createMachine(['app 시간', ...plan.lines].join('\n'))
  return (values, expected, label) => {
    const inputs = app.view.filter((item) => item.kind === 'num')
    assert.equal(inputs.length, values.length, text)
    for (const [i, field] of inputs.entries()) assert.ok(app.set(field.label, values[i]))
    const output = app.view.find((item) => item.kind === 'show')
    assert.match(output.label, label)
    assert.equal(output.value, expected, text)
  }
}

test('rates convert between requested units, including reverse allocation', () => {
  const print = scenario('시간당 출력량으로 전체 인쇄에 몇 분 걸리는지 계산해줘')
  print([15, 120], 7.5, /분$/)
  print([15, 0], '—', /분$/)
  scenario('시간당 몇 장 인쇄하는지 알면 총 몇 분 걸릴까')([15, 120], 7.5, /분$/)
  scenario('제한 시간 안에 문제당 몇 초를 써야 할까')([40, 50], 75, /문제당.*초$/)
  scenario('시험 문제 하나에 몇 초씩 배분해도 될까')([40, 50], 75, /문제당.*초$/)
  scenario('한 시간에 몇 장 인쇄했는지 알고 싶어')([120, 1.5], 80, /시간당.*장$/)
})

test('a rest follows only nonfinal sets, and setup is charged once', () => {
  const exercise = scenario('준비 시간과 세트 사이의 휴식을 포함하면 운동이 총 몇 분 걸려')
  exercise([1, 10, 2, 5], 12, /분$/)
  scenario('세트 사이에 쉬고 마지막 휴식은 제외하면 총 몇 분 걸릴까')([4, 5, 2], 26, /분$/)
  exercise([3, 10, 2, 5], 42, /분$/)
  exercise([2.5, 10, 2, 5], '—', /분$/)
  const count = scenario('준비시간과 휴식 포함해 운동 몇 세트 할 수 있을까')
  count([42, 10, 2, 5], 3, /세트$/)
  count([41, 10, 2, 5], 2, /세트$/)
})

test('recurring time and overnight schedules use distinct intervals', () => {
  scenario('매일 여러 번 하는 연습을 한 달 동안 총 몇 시간 하지')([15, 3, 30], 22.5, /시간$/)
  scenario('매일 조금씩 연습해 목표 시간을 채우려면 며칠이 걸리나')([1, 25], 3, /일$/)
  const shift = scenario('점심시간 빼고 출근 퇴근 시각으로 실제 근무 시간을 알고 싶어')
  shift([9.5, 18, 30], 8, /시간$/)
  shift([21, 6, 60], 8, /시간$/)
  shift([9, 10, 61], '—', /시간$/)
})

test('playback speed can be a multiplier or the unknown', () => {
  const save = scenario('강의 배속을 바꿔 들을 때 몇 분 아낄까')
  save([90, 1.5], 30, /절약.*분$/)
  save([90, 0], '—', /절약.*분$/)
  scenario('정해진 시간 안에 영상을 보려면 몇 배속으로 틀어야 할까')([180, 2], 1.5, /배속$/)
})

test('avoid interpreting concrete quantities and adjacent intents as empty budgets', () => {
  for (const text of [
    '총 12문제는 몇 분에 풀 수 있을까',
    '운동을 세 세트 하면 총 몇 분 걸려',
    '영상 두 배속으로 틀면 얼마나 걸릴까',
    '주말마다 공부한 시간 기록하고 싶어',
    '매일 책을 읽으면 며칠 걸릴까',
    '하루에 몇 쪽을 읽어야 할까',
    '하루에 몇 시간씩 가동하면 전기 요금이 얼마일까',
    '두 명이 동시에 작업하면 몇 시간 걸려',
    '시간당 요금이 얼마지',
    '언제 출근해야 할까',
  ])
    assert.equal(inferDurations(text), null, text)
})

test('adding breaks and setup preserves playback inputs and leaves fixed time unscaled', () => {
  const text = '강의를 배속으로 들으면 총 몇 분 걸리지'
  const withRest = text + ' 쉬는 시간과 준비시간도 포함해줘'
  const fields = (s) => inferDurations(s).lines.filter((line) => line.startsWith('num '))
  assert.deepEqual(fields(withRest).slice(0, 2), fields(text))
  scenario(withRest)([90, 1.5, 5, 10], 75, /총 소요 시간.*분$/)
  scenario(withRest)([90, 2, 0, 10], 55, /총 소요 시간.*분$/)
})

test('plural media preview keeps the original length and count as playback details arrive', () => {
  const prefix = '길이가 비슷한 팟캐스트 에피소드들을'
  const early = inferDurations(prefix)
  const spedUp = inferDurations(prefix + ' 재생 속도를 바꿔')
  const fields = (plan) => plan.lines.filter((line) => line.startsWith('num '))
  assert.deepEqual(fields(spedUp).slice(0, 2), fields(early))
  scenario(prefix)([15, 6], 90, /분$/)
  scenario(prefix + ' 재생 속도를 바꿔')([15, 6, 1.5], 60, /분$/)
  scenario('강의들을 모두 배속으로 돌리면 총 재생시간이 어떻게 돼')([10, 9, 1.5], 60, /분$/)
  scenario('녹음들을 배속으로 들으면 총 몇 시간일까')([45, 8, 2], 3, /시간$/)
  scenario('영상들을 배속으로 보면서 편 사이에 쉬면 몇 분 걸려')([30, 4, 2, 5], 75, /분$/)
  scenario('여러 강좌를 배속으로 듣고 하루씩 나눠 보면 며칠 걸려')([30, 4, 2, 25], 3, /일$/)
})

test('a combined length and an ordinary listening verb do not add a count', () => {
  scenario('강의를 들을 때 배속에 따라 몇 분 걸릴까')([50, 2], 25, /분$/)
  scenario('여러 영상의 총 길이로 배속 재생 시간을 구해줘')([90, 2], 45, /분$/)
  assert.equal(inferDurations('길이가 다른 영상들을 배속으로 보면 시간은 얼마나 걸려'), null)
  assert.equal(inferDurations('강의를 배속으로 몇 편 볼 수 있나'), null)
})

test('daily time goals can include completed hours and a partial final day', () => {
  const left = scenario('지금까지 공부한 시간을 빼면 목표까지 매일 연습해서 며칠 걸릴까')
  left([8, 3, 45], 7, /일$/)
  left([8, 9, 45], 0, /일$/)
  scenario('시작부터 끝까지 걸린 시간이 몇 분인지 궁금해')([23.5, 1], 90, /분$/)
})

test('separate parts of a day are independently editable before the target arrives', () => {
  const early = '아침이랑 저녁에 산책한 시간이'
  const full = early + ' 다 합쳐서 몇 분이지?'
  const fields = (s) => inferDurations(s).lines.filter((line) => line.startsWith('num '))
  assert.deepEqual(fields(early), fields(full))
  const walk = scenario(full)
  walk([25, 40], 65, /분$/)
  walk([0, 10], 10, /분$/)
  walk([-5, 15], '—', /분$/)
  scenario('오전 점심 저녁 독서 시간을 합치면 총 몇 시간일까')([15, 25, 50], 1.5, /시간$/)
  scenario('매일 아침과 저녁에 운동하면 일주일 합쳐 몇 분인지 알고 싶어')([10, 20], 210, /분$/)
})

test('changeover applies between jobs and fixed preparation is charged once', () => {
  const early = '여러 판을 차례로 구울 때 판마다 굽는 시간'
  const withGaps = early + '이랑 판을 바꾸는 시간까지 다 합쳐 몇 분 걸릴까'
  scenario(early)([3, 12], 36, /분$/)
  for (const goal of [withGaps, withGaps.replace('판을 바꾸는', '반을 바꾸는')]) {
    const bake = scenario(goal)
    bake([4, 12, 3], 57, /분$/)
    bake([1, 12, 5], 12, /분$/)
    bake([4, 12, -1], '—', /분$/)
  }
  scenario('예열 뒤 여러 배치를 처리하고 배치 사이에 냉각할 때 총 몇 분 걸려')(
    [5, 7, 10, 2],
    53,
    /분$/
  )
  scenario('한정된 시간에 트레이 교체까지 몇 판 구울 수 있나')([44, 10, 2], 3, /판$/)
})

test('remaining repetitions include only gaps between unfinished units', () => {
  const remaining = scenario('이미 마친 세트가 있는데 쉬는 시간까지 남은 운동 시간은 총 몇 분일까')
  remaining([5, 10, 2, 3], 36, /남은/)
  remaining([5, 10, 5, 2], 0, /남은/)
  remaining([5, 10, 6, 2], '—', /남은/)
  for (const text of [
    '아침부터 저녁까지 몇 시간이야',
    '오전과 오후 운동 시간의 차이',
    '오전과 밤에 운동한 시간을 기록할래',
    '세 판을 구우면 총 시간이 몇 분이지',
  ])
    assert.equal(inferDurations(text), null, text)
})

test('weekday and weekend schedules have independent daily inputs', () => {
  const early = '평일이랑 주말에 하루에 게임하는 시간이 달라'
  const full = early + '. 일주일에 다 합쳐 몇 분 하는 셈이야?'
  for (const goal of [early, full, full.replace('평일', '병일')]) {
    const weekly = scenario(goal)
    weekly([30, 90], 330, /분$/)
    weekly([0, 40], 80, /분$/)
    weekly([1441, 1], '—', /분$/)
  }
  scenario('주중과 주말에 독서한 시간이 다르면 하루 평균 몇 분 읽었을까')([30, 100], 50, /분$/)
  scenario('평일과 주말의 운동 시간을 모두 합하면 한 주에 몇 시간이지')([15, 30], 2.25, /시간$/)
  scenario('주말에 매일 공부하면 일주일에 총 몇 분일까')([20], 40, /분$/)
  for (const text of [
    '주중과 주말 운동 시간 차이는 얼마야',
    '주말에 운동한 시간을 기록해',
    '평일마다 매일 두 시간 공부하면 한 주에 몇 시간일까',
  ])
    assert.equal(inferDurations(text), null, text)
})

test('a fixed allowance can be used up by one or more activities', () => {
  const lunch = scenario(
    '점심시간이 몇 분인지랑 밥 먹는 데 몇 분 걸리는지 알면 먹고 나서 몇 분 쉴 수 있어?'
  )
  lunch([45, 17.5], 27.5, /남은.*분/)
  lunch([30, 30], 0, /남은.*분/)
  lunch([30, 40], 0, /남은.*분/)
  scenario('공강 시간에 식사와 이동을 하고 나면 몇 분 남을까')([90, 15, 25], 50, /여유/)
})

test('periodic events count gaps and include the first event only when stated', () => {
  const early = '일정한 간격으로 다니는 첫차랑 막차 출발 시각이 몇 분 차이인지랑 배차 간격'
  const bus = scenario(early + '을 알면 하루에 총 몇 번 출발해?')
  scenario(early)([300, 10], 31, /출발/)
  bus([840, 7.5], 113, /출발/)
  bus([0, 10], 1, /출발/)
  bus([100, 0], '—', /출발/)
  scenario('시작하자마자 찍고 몇 초 간격으로 몇 분 동안 사진 몇 장 찍을까')([1, 15], 5, /횟수/)
  scenario('몇 분 동안 몇 초 간격으로 측정하면 총 몇 번이야')([1, 15], 4, /횟수/)
})

test('equal sequential turns multiply participants by the time for each turn', () => {
  const early = '다들 발표 시간이 똑같아. 발표자 수랑 한 사람당 몇 분인지'
  scenario(early)([4, 3.5], 14, /시간.*분$/)
  scenario(early + ' 알면 발표만 총 몇 분 걸려?')([12, 6.5], 78, /시간.*분$/)
  scenario('지원자들이 한 명씩 면접을 보면 한 명당 몇 분인지로 총 몇 시간인지 궁금해')(
    [12, 10],
    2,
    /시간$/
  )
  scenario('각자 발언 시간이 같고 사람당 몇 초인지 알면 총 몇 분인가')([8, 45], 6, /분$/)
  scenario('한 팀당 발표 시간이 같으면 전부 몇 분 걸릴까')([6, 3], 18, /분$/)
  scenario('제한 시간 안에 한 사람당 몇 분씩 발표해야 할까')([5, 20], 4, /명당.*분$/)
  assert.equal(inferDurations('면접자마다 시간이 다른데 총 몇 분 걸릴까'), null)
})

test('deduct elapsed time before dividing over the remaining discrete units', () => {
  const prefix = '목표 시간이랑 지금까지 뛴 시간, 남은 바퀴 수'
  const laps = scenario(prefix + '를 보면 한 바퀴에 평균 몇 분씩 뛰어야 딱 맞아?')
  scenario(prefix)([45, 21, 4], 6, /바퀴당.*분$/)
  laps([38, 15.5, 5], 4.5, /바퀴당.*분$/)
  laps([30, 30, 1], '—', /바퀴당/)
  laps([30, 20, 0], '—', /바퀴당/)
  laps([30, 20, 2.5], '—', /바퀴당/)
  scenario('제한 시간과 경과 시간으로 남은 문제당 몇 초씩 배분할까')(
    [60, 45, 20],
    45,
    /문제당.*초$/
  )
})
