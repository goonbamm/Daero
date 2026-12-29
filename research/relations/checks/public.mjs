// Action-level regression against ALL 16 previously published traces. The only
// adapter here maps public UI names. No altered values, expected data or steps.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { execute } from '../regression/runner.js'
import { createPlanner } from '../planner.js'
import goals from '../../flow/open.json' with { type: 'json' }
const raw = readFileSync(new URL('../regression/actions.json', import.meta.url))
assert.equal(
  createHash('sha256').update(raw).digest('hex'),
  '4c70bde7f0b1317f4c17fc6f86bd835845fda73751744cabd74fee170edac43c'
)
const checks = JSON.parse(raw)
const duration = {
  출근: '시작',
  퇴근: '종료',
  휴게: '휴식분',
  저장: '추가',
  총분: '합계',
  수당: '금액',
  근무일: '날짜',
  근무별: '기록별 현황',
}
const resources = {
  항목: '이름',
  초기액: '예산',
  지출: '금액',
  현황: '이름별 현황',
  전체: '전체 잔여',
  받을항목: '받는이름',
  이체액: '이동량',
  이체: '이동',
}
const maps = {
  R03: {
    오늘: '기준일',
    화분: '이름',
    마지막: '기록일',
    간격: '간격일',
    '물 주기': '기준일로 갱신',
    예정: '전체 일정',
  },
  R10: duration,
  S02: duration,
  R11: { 사람: '이름', 사진: '대상', 투표: '저장', 표수: '대상별 건수', '공동 선두': '최고 항목' },
  R15: resources,
  S11: resources,
}
function assess(learned) {
  const plan = createPlanner({ learned })
  const rows = Object.entries(checks).map(([id, actions]) => {
    const p = plan(goals.find((o) => o.id === id).text)
    if (!p) return { id, pass: false, reason: 'abstain' }
    const name = (k) => maps[id]?.[k] ?? k
    const steps = actions.map(([kind, key, ...args]) => [
      kind,
      kind === 'set'
        ? Object.fromEntries(Object.entries(key).map(([k, v]) => [name(k), v]))
        : name(key),
      ...args,
    ])
    try {
      return { id, pass: true, ...execute(p.source, steps) }
    } catch (e) {
      return { id, pass: false, reason: e.message.slice(0, 100) }
    }
  })
  return {
    pass: rows.filter((r) => r.pass).length,
    wrong: rows.filter((r) => !r.pass && r.reason !== 'abstain').length,
    abstain: rows.filter((r) => r.reason === 'abstain').length,
    rows,
  }
}
console.log(
  JSON.stringify({ developmentOnly: true, rule: assess(false), cp: assess(true) }, null, 2)
)
