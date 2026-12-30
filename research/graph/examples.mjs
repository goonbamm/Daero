// Hand-authored API example, outside both benchmarks. One product feeds
// three independent reductions. Compare a rolling window to the full ledger.
import { createMachine } from '../../public/program.js'
import { compile } from './dag.mjs'
import assert from 'node:assert/strict'

const graph = {
  title: '납품 추적',
  nodes: [
    { id: 'ledger', op: 'rows', args: [] },
    { id: 'unit', op: 'input', type: 'num', name: '단가', args: [] },
    { id: 'volume', op: 'input', type: 'num', name: '수량', args: [] },
    { id: 'returned', op: 'input', type: 'check', name: '반품', args: [] },
    { id: 'amount', op: 'mul', args: ['unit', 'volume'] },
    { id: 'returns', op: 'filter', args: ['ledger', 'returned'] },
    { id: 'last', op: 'recent', size: 2, args: ['ledger'] },
    { id: 'gross', op: 'sum', args: ['ledger', 'amount'] },
    { id: 'refund', op: 'sum', args: ['returns', 'amount'] },
    { id: 'net', op: 'sub', args: ['gross', 'refund'] },
    { id: 'average', op: 'mean', args: ['last', 'amount'] },
    { id: 'ratio', op: 'div', args: ['refund', 'gross'] },
  ],
  outputs: [
    { kind: 'show', label: '실수령액', refs: ['net'] },
    { kind: 'show', label: '최근 두 건 평균', refs: ['average'] },
    { kind: 'meter', label: '반품 금액 비중', refs: ['ratio'] },
    {
      kind: 'table',
      label: '반품 내역',
      refs: ['returns', 'unit', 'volume', 'amount'],
      headers: ['단가', '수량', '금액'],
    },
  ],
}
const m = createMachine(compile(graph)[0].source)
for (const [단가, 수량, 반품] of [
  [5, 2, false],
  [6, 5, true],
  [2, 5, false],
]) {
  for (const [field, v] of Object.entries({ 단가, 수량, 반품 })) assert(m.set(field, v))
  assert(m.press('추가'))
}
const read = () =>
  m.view.filter((x) => ['show', 'table', 'meter'].includes(x.kind)).map((x) => x.value)
assert.deepEqual(read(), [20, 20, 0.6, [[6, 5, 30]]])
assert(m.press('삭제', 1))
assert.deepEqual(read(), [20, 10, 0, []])
