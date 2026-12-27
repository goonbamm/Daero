import { designGoal, plan, createMachine } from '../../public/index.js'
import { shape } from './structure.js'
import { pathToFileURL } from 'node:url'

// Constructed grammar coverage only. The surface forms share structures.
const groups = '단지 객실 보관함 활동 계단 구역 예술품 방송국 노선 구단'.split(' ')
const labels = '이름 제목 관리자 확인자 종류 분류 별명 주소 보호자 작성자'.split(' ')
const columns = [
  ['수량', '#'],
  ['온도', '#'],
  ['방문 날짜', '@'],
  ['참여 여부', '!'],
  ['지름', '#'],
  ['축소율', '#'],
  ['감사 일자', '@'],
  ['손실량', '#'],
  ['조사 시각', '~'],
  ['체결 여부', '!'],
]
const samples = {
  '#': [6.25, -3],
  '!': [true, false],
  '@': ['2024-02-29', '2026-05-15'],
  '~': ['09:56', '20:59'],
}
const finalConsonant = (s) => (s.charCodeAt(s.length - 1) - 44032) % 28 !== 0
function* cases() {
  for (const group of groups)
    for (const label of labels)
      for (const [column, kind] of columns) {
        const obj = finalConsonant(column) ? '을' : '를'
        const subj = finalConsonant(column) ? '이' : '가'
        for (const [join, ending] of [
          [finalConsonant(label) ? '이랑' : '랑', obj + ' 기록하고 싶어'],
          ['하고', subj + ' 헷갈려'],
          [',', obj + ' 적어 두고 싶어'],
        ]) {
          const goal = group + '마다 ' + label + join + ' ' + column + ending
          yield { goal, names: [group, label, column.replace(/\s/g, '')], kind }
        }
      }
}
function expect(a, b, q) {
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(JSON.stringify({ goal: q, actual: a, expected: b }))
}

export function verify(offset = 0, count = 3000) {
  let passed = 0,
    index = 0
  const programs = new Set()
  const signatures = new Set()
  const goals = new Set()
  for (const { goal, names, kind } of cases()) {
    if (index++ < offset) continue
    if (passed >= count) break
    const result = designGoal(goal)
    expect(result?.outline, names.join(' ') + kind, goal)
    const source = plan(goal)?.[0]?.source
    expect(source, result.source, goal)
    const m = createMachine(source)
    programs.add(source.slice(source.indexOf('\n')))
    signatures.add(shape(source))
    goals.add(goal)
    const [x, y] = samples[kind]
    const rows = [
      ['A', 'L', x],
      ['B', 'K', y],
    ]
    const records = () => m.view.find((v) => v.kind === 'list').value
    for (const row of rows) {
      names.forEach((field, i) => expect(m.set(field, row[i]), true, goal))
      expect(m.press('추가'), true, goal)
    }
    expect(records(), rows, goal)
    expect(m.undo(), true, goal)
    expect(records(), [rows[0]], goal)
    passed++
  }
  expect(passed, count, 'sample size')
  expect(goals.size, count, 'unique prompts')
  if (!offset && count === 3000) {
    expect(programs.size, 1000, 'unique sources')
    expect(signatures.size, 4, 'normalized structures')
  }
  return { offset, passed, sources: programs.size, signatures: signatures.size }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(verify())
