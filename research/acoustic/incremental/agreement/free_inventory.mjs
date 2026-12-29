// Exhaustively inventory final offers on the previously released open goals.
// Every offered program is instantiated. The companion free_actions.mjs
// exercises the multi-step behaviors. This is not a new blind score.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMachine } from '../../../../public/program.js'
const [specPath, actionPath] = process.argv.slice(2)
const { records, counts } = JSON.parse(readFileSync(specPath))
const actions = JSON.parse(readFileSync(actionPath))
const modes = ['typedPublic', 'typedResearch', 'asrPublic', 'asrResearch']
const result = {}
assert.equal(records.length, 36)
for (const model of modes) {
  const byID = {}
  for (const [offset, r] of records.entries()) {
    assert.equal(r.agreement.final, null)
    const specs = r[model].specs
    if (!specs.length) continue
    assert.equal(specs.length, 1)
    assert.equal(specs[0].type, 'program')
    const index = offset + 1
    const m = createMachine(specs[0].source)
    const names = (kind) => m.view.filter((x) => x.kind === kind).map((x) => x.name || x.label)
    const entry = {
      number: index,
      text: names('text'),
      numeric: names('num'),
      actions: names('button'),
    }
    if (actions[model][r.id]) entry.actionTrace = r.id
    else if (index === 26) {
      assert.deepEqual(entry.text, ['이름'])
      for (const name of ['녹두', '감자', '콩']) assert(m.set('이름', name) && m.press('추가'))
      const stored = () => m.view.find((v) => v.kind === 'list').value
      assert.deepEqual(stored(), ['녹두', '감자', '콩'])
      entry.first = stored()
      assert(m.press(names('list')[0], 1))
      assert.deepEqual(stored(), ['녹두', '콩'])
      entry.remaining = stored()
    } else if (index === 1) assert.deepEqual(entry.actions, ['추가', '추첨'])
    else if (index === 4) assert.deepEqual([entry.text, entry.numeric], [[], ['수량']])
    else if (index === 6) assert.deepEqual(entry.text, ['기록일', '기록'])
    else if (index === 12) assert.deepEqual(entry.text, ['일정', '날짜', '시작_시각'])
    else if (index === 20 || index === 33) assert.deepEqual(entry.numeric, ['목표_원', '금액_원'])
    else if (index === 21) assert.deepEqual([entry.text, entry.numeric], [[], ['금액']])
    else if (index === 23) assert.deepEqual(entry.text, ['참여자', '가능한_날짜'])
    else if (index === 24)
      assert.deepEqual(entry.actions, ['기록', '수정 저장', '수정 취소', '선택한 기록 삭제'])
    else assert.fail('Uninspected offer ' + index)
    byID[r.id] = entry
  }
  assert.equal(Object.keys(byID).length, counts[model].offered)
  result[model] = byID
}
console.log(JSON.stringify(result, null, 2))
