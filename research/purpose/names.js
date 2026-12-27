// Constructed, inspectable composition probes. This is never a sample of
// unprompted human speech. Verify the data every time an operation changes.
import { pathToFileURL } from 'node:url'
import { createMachine, plan } from '../../public/index.js'
import { shape } from './structure.js'

const axes = [
  ['표본함', '채취면적', '추출물'],
  ['양액통', '희석액', '고형분'],
  ['송신소', '송출량', '수신량'],
  ['하프마루', '루모', '네바'],
  ['노을섬', '보라수', '도담률'],
  ['Talo', 'Kiri', 'Koa'],
]
export function* experiments() {
  for (const [key, left, right] of axes)
    for (const ratio of [true, false])
      for (const avg of [true, false])
        for (const high of [true, false])
          for (const daily of [true, false]) {
            const relation = ratio ? left + ' 대비 ' + right : left + '와 ' + right + '의 차이'
            const goal =
              key +
              '별로 ' +
              (daily ? '하루에 한 번만 ' : '') +
              relation +
              '의 ' +
              (avg ? '평균' : '합계') +
              '가 제일 ' +
              (high ? '높은' : '낮은') +
              ' 곳을 알고 싶어'
            yield { key, left, right, ratio, avg, high, daily, goal }
          }
}
function verify(g) {
  const spec = plan(g.goal)?.[0]
  const structure = shape(spec?.source)
  const check = (ok, why) => {
    if (!ok) throw new Error(why)
  }
  try {
    check(structure, 'no program')
    const m = createMachine(spec.source)
    const { daily, key, left, right, ratio, avg, high } = g
    const fields = m.view.filter((v) => ['num', 'text'].includes(v.kind))
    const day = fields.find((v) => v.format === 'date')
    check(!!day === daily, 'calendar')
    const button = m.view.find((p) => p.kind === 'button')
    check(button, 'write')
    function enter(name, date, a, b, ok = true) {
      m.set(key, name)
      if (day) m.set(day.label, '2032-07-0' + date)
      m.set(left, a)
      m.set(right, b)
      check(m.press(button.id) === ok, 'duplicate or write')
    }
    // A yields 4 then 6, B yields 8. A first wins by total, B by mean.
    enter('A', 1, 3, ratio ? 12 : 7)
    if (daily) enter('A', 1, 6, 97, false)
    enter('B', 1, 4, ratio ? 32 : 12)
    enter('A', 2, 5, ratio ? 30 : 11)
    const rows = m.view.find((p) => p.kind === 'table')?.value
    const winner = avg === high ? 'B' : 'A'
    check(rows?.length === 2 && rows[0][0] === winner, 'ranking')
    check(
      rows.some((row) => row[0] === 'B' && row.includes(8)) &&
        rows.some((row) => row[0] === 'A' && row.includes(avg ? 5 : 10)),
      'arithmetic'
    )
    if (ratio) enter('B', 3, 0, 1, false)
    return { passed: true, structure }
  } catch (error) {
    return { passed: false, why: error.message }
  }
}
export function probe() {
  const programs = new Set()
  const failures = []
  let total = 0
  for (const g of experiments()) {
    const { passed, why, structure } = verify(g)
    total++
    if (passed) programs.add(structure)
    else failures.push([g.goal, why])
  }
  return { total, passed: total - failures.length, structures: programs.size, failures }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const r = probe()
  console.log(
    r.passed + '/' + r.total,
    'controlled compositional texts,',
    r.structures,
    'successful normalized structures'
  )
  for (const failure of r.failures.slice(0, 5)) console.log(...failure)
}
