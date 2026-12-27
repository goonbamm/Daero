import { createMachine } from '../../public/program.js'
import { generate } from './designer.js'

// Cross the same objective with nuisance nouns containing 작. Each case
// exercises a real group reduction, row order and an undo, not a title.
export function checkOrder() {
  let passed = 0
  const groups = ['작업실', '제작소', '작물', '저수지', '양봉장']
  const metrics = ['사용량', '제작비', '무게', '진동수', '작업량']
  const formulas = {
    평균: ([a, b]) => (a + b) / 2,
    합계: ([a, b]) => a + b,
    최대: ([a, b]) => Math.max(a, b),
    최소: ([a, b]) => Math.min(a, b),
  }
  const sorts = [
    ['낮은 순으로', 1],
    ['가장 높은 순으로', -1],
    ['오름차순으로', 1],
    ['내림차순으로', -1],
  ]
  for (const g of groups)
    for (const m of metrics)
      for (const [op, calc] of Object.entries(formulas)) {
        for (const [words, sign] of sorts) {
          const goal =
            g + '별로 ' + m + '의 ' + op + (op === '평균' ? '이 ' : '가 ') + words + ' 보고 싶어'
          const result = generate(goal)
          if (!result) throw new Error(goal)
          const vm = createMachine(result.program.source)
          const values = { A: [11, 7], B: [5, 17], C: [8, 6] }
          const group = () => vm.view.find((v) => v.kind === 'table')?.value
          let previous
          for (const [name, numbers] of Object.entries(values))
            for (const n of numbers) {
              vm.set(g, name)
              vm.set(m, n)
              previous = group()
              if (!vm.press('추가')) throw new Error(goal)
            }
          const expected = Object.entries(values)
            .map(([k, ns]) => [k, calc(ns)])
            .sort((a, b) => sign * (a[1] - b[1]))
          if (JSON.stringify(group()) !== JSON.stringify(expected)) throw new Error('Order ' + goal)
          if (!vm.undo() || JSON.stringify(group()) !== JSON.stringify(previous))
            throw new Error('Undo ' + goal)
          passed++
        }
      }
  return passed
}
