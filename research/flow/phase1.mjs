import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileWiring } from '../../public/wiring-compiler.js'
import { compileFlow } from '../../public/flow-compiler.js'
import { createMachine } from '../../public/program.js'
import { cases as events } from './events.mjs'
import { cases as groups } from './groups.mjs'
import { cases as other } from './other.mjs'

const goals = JSON.parse(readFileSync(new URL('../wiring/open.json', import.meta.url)))
const input = (unit) => ({ op: 'input', unit })
const metric = (op, scope = 'all', i = 0) => ({ op, scope, args: [i] })
const old = {
  K01: ['독립적인 색과 코스 두 키 및 행 덮어쓰기가 없다.', input('온도'), metric('min', 'group')],
  K02: ['완료 수에서 반복 순서의 다음 항목을 선택할 수 없다.', { op: 'done' }, metric('sum')],
  K03: [
    '대여와 반납을 서로 다른 조건으로 처리하거나 두 재고를 연결할 수 없다.',
    input('수량'),
    metric('sum', 'group'),
  ],
  K04: [
    '각 지출의 참여자 집합과 정산 상대를 표현할 수 없다.',
    input('금액'),
    input('인원'),
    { op: 'div', args: [0, 1] },
    metric('sum', 'group', 2),
  ],
  K05: [
    '등록한 뜻을 숨기고 공개하는 조건 및 재시도 전이가 없다.',
    { op: 'done' },
    metric('sum', 'group'),
  ],
  K06: [
    '이전 점수 수정과 공동 선두의 이름을 찾는 연산이 없다.',
    input('점수'),
    metric('sum', 'group'),
  ],
  K07: [
    '날짜·시각 필드와 자정 경계 연산이 없다.',
    input('분'),
    input('시간'),
    { op: 'sub', args: [0, 1] },
  ],
  K08: ['참석자 선택과 두 열의 중복 방지 조건이 없다.', { op: 'done' }, metric('sum', 'group')],
  C01: ['개별 행에서 뒤쪽 행의 시간 합계를 참조할 수 없다.', input('시간'), metric('sum')],
  C02: ['중복과 앞말의 마지막 글자를 추가 조건으로 쓸 수 없다.', input('횟수'), metric('count')],
  C03: [
    '그룹별 합계와 그룹 개수를 배송비 분배로 연결할 수 없다.',
    input('단가'),
    input('수량'),
    { op: 'mul', args: [0, 1] },
    metric('sum', 'group', 2),
    metric('sum', 'all', 2),
  ],
  C04: ['나머지 연산과 순서 선택을 표현할 수 없다.', { op: 'done' }, metric('sum')],
  C05: ['날짜 정렬과 순위별 배정이 없다.', input('수량'), metric('sum')],
  C06: ['구간 교집합과 연속 구간 선택이 없다.', input('분'), metric('max', 'group')],
  C07: ['칸을 순회하며 인접 여부를 조사할 수 없다.', input('값'), input('수량'), metric('count')],
  C08: ['오답만 남기는 다음 회차를 만들 수 없다.', { op: 'done' }, metric('sum', 'group')],
}
function attempt(run, src) {
  if (!src) return { pass: false, step: 'compile' }
  const vm = createMachine(src)
  const actions = []
  const ui = {
    get view() {
      return vm.view
    },
  }
  for (const fn of ['press', 'set', 'undo', 'read', 'reset'])
    ui[fn] = (...args) => {
      actions.push([fn, ...args])
      return vm[fn](...args)
    }
  try {
    const observed = run(ui)
    return { pass: true, actions, observed }
  } catch (error) {
    return { pass: false, step: 'interaction', actions, error: error.message.slice(0, 250) }
  }
}
const byId = { ...events, ...groups, ...other }
const result = goals.map(({ id }) => {
  const [reason, ...fields] = old[id]
  const action = fields[0].op === 'done' ? 'toggle' : id === 'K07' ? 'calculate' : 'append'
  const prior = [...fields, ...Array(15 - fields.length).fill({ op: 'none' }), { op: action }]
  const prev = compileWiring(prior)
  assert.ok(prev, id)
  const { source, graph, run } = byId[id]
  const compiled = compileFlow(JSON.parse(JSON.stringify(graph)))
  const raw = attempt(run, source),
    flow = attempt(run, compiled)
  if (raw.pass && flow.pass) assert.deepEqual(flow, raw, id)
  return {
    id,
    group: id in events ? 'events' : id in groups ? 'groups' : 'other',
    raw,
    wiring: { prior, reason, trace: attempt(run, prev) },
    flow,
  }
})
const n = (key, group) => result.filter((x) => (!group || group === x.group) && x[key].pass).length
const pass =
  result.length === 16 && n('flow') >= 8 && ['events', 'groups'].every((k) => n('flow', k) >= 2)
const counts = {
  raw: n('raw'),
  flow: n('flow'),
  events: n('flow', 'events'),
  groups: n('flow', 'groups'),
}
console.error(counts, pass)
console.log(JSON.stringify({ pass, counts, result }, null, 2))
assert(pass)
