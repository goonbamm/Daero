import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createMachine,
  createSession,
  synthesize,
  inferRule,
  plan,
  valid,
  anticipate,
} from '../public/index.js'

function run(text, base = []) {
  const app = plan(text, base)
  assert.ok(valid(app), text)
  assert.equal(app[0].type, 'program')
  return createMachine(app[0].source)
}
test('early fields are explicit, bounded and never substitute for a finished app', () => {
  assert.deepEqual(anticipate('간격과 유량을 입력하면 결과가 필요해'), ['간격', '유량'])
  assert.deepEqual(anticipate('Type a location and save it.'), ['location'])
  assert.deepEqual(anticipate('Enter pressure, speed, density and mass. Show me the force.'), [
    'pressure',
    'speed',
    'density',
    'mass',
  ])
  assert.deepEqual(anticipate('Enter a, b, c, d, e, f, g').length, 4)
  assert.deepEqual(anticipate('아무 앱이나 만들어 줘'), [])
  assert.equal(plan('간격과 유량을 입력하면 결과가 필요해'), null)
})

const bell =
  '풍경 만들기: 방울 18개로 시작하고 조립 버튼을 누르면 방울이 4 이상일 때만 방울을 4개 쓰고 작품이 1 늘어. 비용은 작품 곱하기 1350. 방울이 3 이하면 바닥 표시'

test('a novel relationship can produce conditions, multiple writes, derived values and alerts', () => {
  const m = run(bell)
  for (let i = 0; i < 4; i++) assert.ok(m.press('조립'))
  assert.equal(m.read('방울'), 2)
  assert.equal(m.read('비용'), 5400)
  assert.equal(m.view.at(-1).value, '바닥')
  assert.equal(m.press('조립'), false)
  const base = plan(bell)
  const more = plan('회수 버튼을 누르면 방울이 4 늘고 작품이 1 줄어', base)
  const updated = m.fork(more[0].source)
  updated.press('회수')
  assert.equal(updated.read('방울'), 6)
  assert.equal(updated.read('비용'), 4050)
  const edit = plan('회수 버튼을 누르면 방울이 2 늘어', more)
  const patched = updated.fork(edit[0].source)
  patched.press('회수')
  assert.equal(patched.read('방울'), 8)
  const noButton = plan('회수 버튼 지워', edit)
  assert.throws(() => patched.fork(noButton[0].source).press('회수'))
})
test('every new partial uses the last commit, and a dropped suffix cannot become the final app', () => {
  const s = createSession({ initial: plan('15분 타이머') })
  const turn = s.begin()
  const raw = '가루 34로 시작하고 굽기 버튼을 누르면 가루가 4 줄어'
  assert.equal(turn.preview(raw + ' 그리고 음').visible[0].type, 'program')
  const seen = turn.preview(raw.replace('4 줄어', '3 줄어') + ' 그리고')
  const m = createMachine(seen.visible[0].source)
  assert.equal(m.press('굽기'), true)
  assert.equal(m.read('가루'), 31)
  const failed = turn.commit(raw + '. 그리고 문을 원격으로 열어 줘')
  assert.equal(failed.phase, 'unrecognized')
  assert.equal(failed.visible[0].type, 'timer')
  assert.equal(plan('가루 2로 시작하고 굽기 버튼을 누르면 가루를 줄이지 마'), null)
})
test('names, amounts and expressions vary independently of a catalog', () => {
  for (let i = 1; i <= 100; i++) {
    const n = 'w' + i,
      v = 'u' + (101 - i),
      b = 'spin' + i
    const offset = (i % 11) + 1
    const m = run(
      'Start with ' +
        (i + 40) +
        ' ' +
        n +
        ' and zero ' +
        v +
        '. Press ' +
        b +
        ' to spend ' +
        offset +
        ' ' +
        n +
        ' and add ' +
        i +
        ' to ' +
        v +
        '. Show Blend = ' +
        n +
        ' * ' +
        v
    )
    assert.ok(m.press(b))
    assert.equal(m.read(n), i + 40 - offset)
    assert.equal(m.read(v), i)
    assert.equal(m.read('Blend'), (i + 40 - offset) * i)
  }
})
test('collections can be built, edited, plotted, and selected from', () => {
  const names = run(
    '명찰: 이름을 입력받고 등록을 누르면 이름을 명단에 추가하고 이름을 비워. 추첨 버튼을 누르면 명단에서 무작위로 뽑아'
  )
  assert.equal(names.press('추첨'), false)
  names.set('이름', 'Sol')
  names.press('등록')
  assert.equal(names.read('이름'), '')
  names.press('추첨')
  assert.equal(names.read('선택결과'), 'Sol')
  names.press('명단', 0)
  assert.equal(names.read('명단').length, 0)
  const m = run('높이 2, 관측 버튼을 누르면 높이를 기록에 추가하고 기록을 그래프로 보여 줘')
  for (const n of [2, 5, 7]) {
    m.set('높이', n)
    m.press('관측')
  }
  assert.deepEqual(m.view.find((x) => x.kind === 'chart').value, [2, 5, 7])
  const s = run('진폭 2부터 9까지 슬라이더. 깊이는 진폭 곱하기 3')
  s.set('진폭', 7)
  assert.equal(s.read('깊이'), 21)
})
test('recognizer spacing can be repaired without guessing missing quantities', () => {
  const m = run(
    '두께 [40] 개 로 시작 하고 넣기 버튼을 누르면 두께 가 [2] 개 줄 고 무게 가 [1] 개 늘어'
  )
  m.press('넣기')
  assert.equal(m.read('두께'), 38)
  assert.equal(m.read('무게'), 1)
  assert.equal(plan('start with thirty tokens and press go to spend to tokens'), null)
})
test('induction creates an action from transitions and extrapolates past the examples', () => {
  for (const [text, key, button] of [
    ['축전기: 충전 버튼을 누르면 전류가 1에서 3, 3에서 7, 7에서 15로 바뀌어.', '전류', '충전'],
    ['Press Pulse to change spark from 1 to 3, 3 to 7, 7 to 15', 'spark', 'Pulse'],
  ]) {
    const s = synthesize(text)
    assert.ok(s.complete && s.inferred)
    const m = run(text)
    for (const v of [3, 7, 15, 31, 63, 127]) {
      assert.equal(m.view.at(-1).value, v)
      m.press(button)
      assert.equal(m.read(key), v)
    }
  }
})
test('fit single and multivariate examples with small arithmetic expressions', () => {
  const area = run(
    '폭 2와 높이 3이면 비용 11, 폭 4와 높이 5이면 비용 25, 폭 6과 높이 1이면 비용 11, 폭 2와 높이 7이면 비용 19'
  )
  area.set('폭', 11)
  area.set('높이', 9)
  assert.equal(area.view.at(-1).value, 104)
  const poly = run('빛 1이면 새싹 4, 2이면 7, 5이면 28, 6이면 39')
  poly.set('빛', 10)
  assert.equal(poly.view.at(-1).value, 103)
  const cube = inferRule(
    ['a', 'b', 'd'],
    [
      [2, 3, 4, 24],
      [1, 1, 1, 1],
      [5, 4, 2, 40],
      [3, 8, 2, 48],
      [8, 2, 1, 16],
    ]
  )
  const m = createMachine('app Volume\nnum a = 3\nnum b = 4\nnum d = 5\nshow V = ' + cube)
  assert.equal(m.view.at(-1).value, 60)
})
test('fit 160 varying scales and translations, checking points that were never shown', () => {
  for (let i = 0; i < 160; i++) {
    const x = 'k' + i
    const f = (z) => (i % 2 ? -1 : 1) * ((i % 21) + 1) * z + (((i * 37) % 43) - 20)
    const expr = inferRule(
      [x],
      [-1, 0, 2, 5].map((t) => [t, f(t)])
    )
    assert.ok(expr)
    const m = createMachine('app Fit\nnum ' + x + ' = 0\nshow Result = ' + expr)
    for (const z of [9, 13, -15]) {
      m.set(x, z)
      assert.equal(m.view.at(-1).value, f(z))
    }
  }
})
test('inconsistent, degenerate or oversized evidence cannot invent a rule', () => {
  const rows = [
    [1, 3],
    [3, 7],
    [7, 15],
  ]
  for (const r of [
    [],
    rows.slice(1),
    [...rows, [1, 4]],
    [...rows, [3, 7]],
    [...rows, [2, NaN]],
    [
      [1, 1],
      [2, 1],
      [3, 1],
    ],
    Array(17).fill([1, 2]),
  ]) {
    assert.equal(inferRule(['x'], r), null)
  }
  for (const n of [['x', 'x'], [], ['i'], ['__proto__'], ['not a name']])
    assert.equal(inferRule(n, rows), null)
  assert.equal(plan('키 1이면 값 3, 3이면 7, 1이면 8'), null)
  assert.equal(plan('Press Lift pressure 1 to 3, 3 to 7'), null)
})

test('a cell predicate combines with different scalar actions and later conditions', () => {
  const m = run('4행 6열 격자에서 같은 행과 열을 3씩 증가해 줘')
  m.press('칸', 7)
  assert.equal(m.read('합계'), 27)
  assert.equal(m.read('cells')[0], 0)
  assert.equal(m.read('cells')[1], 3)
  const d = run('5 by 5 grid. Toggle diagonals on click')
  d.press('Cells', 12)
  assert.equal(d.read('Selected'), 9)
  const c = run(
    '6행 6열 격자에서 칸을 누르면 반경 두 칸 이내를 반전하고 10개 이상이면 완료라고 알려 줘'
  )
  c.press('칸', 14)
  assert.equal(c.read('선택'), 13)
  assert.equal(c.view.at(-1).value, '완료')
  assert.equal(plan('3행 5열 격자에서 누른 칸을 반전해. 날짜별로 외부 서버에 보내 줘'), null)
  assert.equal(plan('2x2 grid. Toggle a cell and send a notification to someone'), null)
})

test('transition examples teach competing actions, guards and cycles over new labels', () => {
  const text =
    '소리: 울림 버튼을 누르면 모드가 고요에서 잔향, 잔향에서 메아리, 메아리에서 고요로 바뀌어.'
  const base = plan(text)
  const extra = '멈춤 버튼을 누르면 모드가 잔향에서 고요, 메아리에서 고요로 바뀌어.'
  for (const m of [run(text + ' ' + extra), run(extra, base)]) {
    assert.equal(m.press('멈춤'), false)
    for (const expected of ['잔향', '메아리', '고요', '잔향']) {
      m.press('울림')
      assert.equal(m.read('모드'), expected)
    }
    assert.ok(m.press('멈춤'))
    assert.equal(m.read('모드'), '고요')
    assert.ok(m.undo())
    assert.equal(m.read('모드'), '잔향')
  }
  assert.equal(plan('울림 버튼을 누르면 모드가 고요에서 잔향, 고요에서 반사로 바뀌어.'), null)
  const m = run('Press Skip to change season from warm to dry, dry to wet.')
  assert.equal(m.press('Skip'), true)
  assert.equal(m.read('season'), 'dry')
  assert.equal(m.press('Skip'), true)
  assert.equal(m.press('Skip'), false)
  assert.equal(m.read('season'), 'wet')
})

test('the request and full program examples in the language reference remain runnable', async () => {
  const { readFile } = await import('node:fs/promises')
  const doc = await readFile(new URL('../docs/program.md', import.meta.url), 'utf8')
  let programs = 0,
    examples = 0
  for (const [, input] of doc.split('## Write')[0].matchAll(/^\| `([^`]+)`/gm)) {
    assert.equal(plan(input)?.[0].type, 'program', input)
    examples++
  }
  for (const [, source] of doc.matchAll(/```genlet\n([\s\S]*?)```/g)) {
    assert.ok(createMachine(source).view.length)
    programs++
  }
  assert.ok(programs >= 2 && examples >= 8)
})

test('input requests build reactive dependencies and preserve Korean nouns', () => {
  const m = run(
    '가로와 세로를 입력하면 넓이는 가로 곱하기 세로로 보여 줘. 가격은 넓이의 25퍼센트. 가격이 20 이상이면 초과 표시'
  )
  m.set('가로', 9)
  m.set('세로', 10)
  assert.equal(m.read('넓이'), 90)
  assert.equal(m.read('가격'), 22.5)
  assert.equal(m.view.at(-1).value, '초과')
  const a = run(
    '이끼 20, 달팽이 3. 밤 버튼을 누르면 이끼가 달팽이의 두 배만큼 줄고 달팽이가 1 늘어.'
  )
  a.press('밤')
  a.press('밤')
  assert.equal(a.read('이끼'), 6)
  assert.equal(a.read('달팽이'), 5)
  const b = run('Enter wool and linen. Show spread as the difference of wool and linen')
  b.set('wool', 12)
  b.set('linen', 19)
  assert.equal(b.read('spread'), 7)
  assert.equal(plan('가로와 세로를 입력하면 아무 일이나 해 줘'), null)
  assert.equal(plan('넓이는 가로 곱하기 세로'), null)
})

test('canvas coordinates are data that can affect any expression, even in later edits', () => {
  const text =
    '빛무리: 그림을 누르면 동쪽과 북쪽에 좌표를 저장해. 가로 동쪽 세로 북쪽에 반지름 5인 파란 원을 그려. 가로 100 빼기 동쪽 세로 북쪽에 반지름 5인 보라색 원을 그려.'
  const base = plan(text)
  const m = run(text)
  m.press('그림', 74, 31)
  const shapes = (x) => x.view.find((v) => v.kind === 'draw').value
  assert.deepEqual(shapes(m), [
    ['dot', 74, 31, 5, 'blue'],
    ['dot', 26, 31, 5, 'purple'],
  ])
  const next = plan(
    '가로 동쪽 세로 북쪽에서 가로 100 빼기 동쪽 세로 북쪽까지 보라색 선을 그려. 넓이는 동쪽 곱하기 북쪽',
    base
  )
  const fork = m.fork(next[0].source)
  assert.equal(fork.read('넓이'), 74 * 31)
  assert.deepEqual(shapes(fork)[2], ['line', 74, 31, 26, 31, 'purple'])
  fork.press('그림', 29, 46)
  assert.deepEqual(shapes(fork)[2], ['line', 29, 46, 71, 46, 'purple'])
  assert.equal(fork.read('넓이'), 29 * 46)
  assert.equal(shapes(m).length, 2)
  assert.equal(m.read('동쪽'), 74)
  const en = run(
    'Click the canvas to set sun and moon. Draw a red circle at sun moon with radius 6. Draw a green box at sun moon width 3 height 8. Draw a gold line from 50 50 to sun moon'
  )
  en.press('Canvas', 10, 80)
  assert.deepEqual(shapes(en), [
    ['dot', 10, 80, 6, 'red'],
    ['box', 10, 80, 3, 8, 'green'],
    ['line', 50, 50, 10, 80, 'gold'],
  ])
  assert.equal(plan('반지름 4인 초록색 원을 그려'), null)
  assert.equal(plan('Draw a yellowurl circle at 4 9'), null)
  assert.equal(plan('Draw a red circle at unknown 10'), null)
  assert.equal(plan('캔버스를 누르면 하늘과 구름에 좌표를 저장해'), null)
})
test('visual bindings generalize to arbitrary variable names, coefficients and points', () => {
  for (let i = 1; i <= 64; i++) {
    const a = 'a' + i,
      b = 'where' + (65 - i),
      scale = 'k' + (17 + i)
    const request =
      '자석 ' +
      i +
      ': ' +
      scale +
      ' ' +
      (i + 2) +
      '. 그림을 누르면 ' +
      a +
      '와 ' +
      b +
      '에 좌표를 저장해. 가로 ' +
      a +
      ' 세로 ' +
      b +
      '에 반지름 ' +
      scale +
      '인 빨간 원을 그려. 가로 ' +
      (i + 26) +
      ' 빼기 ' +
      a +
      ' 세로 ' +
      b +
      '에 반지름 3인 보라색 원을 그려.'
    const m = run(request)
    m.press('그림', i, 100 - i)
    assert.deepEqual(m.view.at(-1).value, [
      ['dot', i, 100 - i, i + 2, 'red'],
      ['dot', 26, 100 - i, 3, 'purple'],
    ])
  }
})

test('a partial can expose named inputs before an action without skipping a missing debit', () => {
  const turn = createSession().begin()
  for (const s of [
    'start with ten leaves',
    'start with ten leaves and',
    'start with ten leaves and zero cups',
  ]) {
    const m = createMachine(turn.preview(s).visible[0].source)
    assert.equal(m.read('leaves'), 10)
    assert.ok(!m.view.some((v) => v.kind === 'button'))
  }
  const broken =
    'start with ten leaves and zero cups. press brew to use to leaves and add one to cups'
  const visible = createMachine(turn.preview(broken).visible[0].source)
  assert.ok(!visible.view.some((v) => v.kind === 'button'))
  assert.equal(turn.commit(broken).phase, 'unrecognized')
  const ko = createSession().begin()
  assert.equal(
    createMachine(ko.preview('체력 [30] 으로 시작 하고').visible[0].source).read('체력'),
    30
  )
  assert.equal(ko.commit('체력 [30] 으로 시작 하고').phase, 'unrecognized')
})
