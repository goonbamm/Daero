import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { makePredictor } from '../../public/flow.js'
import { createMachine } from '../../public/program.js'
import { isDeepStrictEqual } from 'node:util'
const read = (s) => JSON.parse(readFileSync(new URL(s + '.json', import.meta.url)))
const reports = {}
for (const mode of process.argv.slice(3)) {
  const path = mode === 'teacher' ? 'public/flow-weights.js' : join(process.argv[2], mode + '.js')
  const bytes = readFileSync(path)
  const model = JSON.parse(bytes.toString().replace(/^export default /, ''))
  const infer = makePredictor(model)
  const rows = read('reading').map(({ text, unit, op, scope }) => {
    const prediction = infer(text)
    const g = prediction?.nodes
    const metric = g?.find((n) => ['mean', 'min', 'sum', 'max', 'count'].includes(n.op))
    const got = [g?.[0]?.unit, metric?.op, metric?.scope]
    const expected = [unit, op, scope]
    const semantic = isDeepStrictEqual(got, expected)
    let replay = false
    try {
      const vm = createMachine(prediction.source)
      const key = mode === 'old' ? '분류' : '이름'
      const observed = []
      for (const [i, v] of [4, 12, 8, 0].entries()) {
        if (scope === 'group' && !vm.set(key, i === 1 ? '나' : '가')) throw Error()
        if (!vm.set(unit, v) || !vm.press('추가')) throw Error()
        if (i >= 2)
          observed.push(
            vm.view.find((v) => v.kind === (scope === 'group' ? 'table' : 'show')).value
          )
      }
      const x = read('pilot').find((x) => x.unit === unit && x.op === op && x.scope === scope)
      replay = semantic && isDeepStrictEqual(observed, [x.before, x.after])
    } catch {
      /* Unrepresentable or wrong output. */
    }
    return { text, expected, got, semantic, replay }
  })
  const pairs = read('contrast').map(({ pair, variant, text, cases }) => {
    const pred = infer(text)
    const actual = []
    try {
      const vm = createMachine(pred.source)
      for (const { actions, expected } of cases) {
        for (const [op, ...args] of actions) if (!vm[op](...args)) throw Error()
        const values = Object.fromEntries(
          Object.keys(expected).map((label) => [
            label,
            vm.view.find((x) => x.label === label)?.value,
          ])
        )
        actual.push(values)
        if (!isDeepStrictEqual(values, expected)) throw Error()
      }
    } catch {
      return { pair, variant, source: pred?.source, actual, pass: false }
    }
    return { pair, variant, source: pred?.source, actual, pass: true }
  })
  reports[mode] = {
    hash: createHash('sha256').update(bytes).digest('hex'),
    step: model.step,
    summary: {
      semantic: rows.filter((x) => x.semantic).length,
      replay: rows.filter((x) => x.replay).length,
      contrast: pairs.filter((x) => x.pass).length,
      paired: [0, 2, 4, 6].filter((i) => pairs[i].pass && pairs[i + 1].pass).length,
    },
    rows,
    pairs,
  }
  console.error(mode, reports[mode].summary)
}
console.log(JSON.stringify(reports, null, 2))
