import { compileWiring } from '../../public/wiring-compiler.js'
import { createMachine } from '../../public/program.js'
import assert from 'node:assert/strict'
const examples = []
for (const unit of ['금액', '점수', '거리', '시간', '수량', '온도', '무게', '횟수']) {
  for (const [op, word] of Object.entries({
    sum: '합계',
    mean: '평균',
    max: '최댓값',
    min: '최솟값',
  })) {
    for (const scope of ['all', 'group']) {
      const graph = Array(16).fill({ op: 'none' })
      graph[0] = { op: 'input', unit }
      graph[10] = { op, scope, args: [0] }
      graph[15] = { op: 'append' }
      const vm = createMachine(compileWiring(graph))
      const group = scope === 'group'
      const add = (x, key) => {
        assert(vm.set(unit, x))
        if (group) assert(vm.set('분류', key))
        assert(vm.press('추가'))
      }
      const result = () => vm.view.find((v) => v.kind === (group ? 'table' : 'show')).value
      const f = (xs) =>
        ({
          sum: xs.reduce((a, b) => a + b),
          mean: xs.reduce((a, b) => a + b) / xs.length,
          max: Math.max(...xs),
          min: Math.min(...xs),
        })[op]
      add(4, '가')
      add(12, '나')
      add(8, '가')
      const before = result()
      assert.deepEqual(
        before,
        group
          ? [
              ['가', f([4, 8])],
              ['나', 12],
            ]
          : f([4, 12, 8])
      )
      add(0, '가')
      const after = result()
      assert.deepEqual(
        after,
        group
          ? [
              ['가', f([4, 8, 0])],
              ['나', 12],
            ]
          : f([4, 12, 8, 0])
      )
      examples.push({
        unit,
        op,
        scope,
        before,
        after,
        text:
          unit + ' 기록을 모아서 ' + (group ? '사람별로 따로 ' : '전체 ') + word + '을 알고 싶어.',
      })
    }
  }
}
console.log(JSON.stringify(examples, null, 2))
