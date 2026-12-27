// Markdown projections of checked records. Never compare one clock to the other.
import { modelStats, renderStats, names } from './stats.js'

function table(head, rows) {
  const line = (r) => '| ' + r.join(' | ') + ' |'
  return [line(head), line(head.map((_, i) => (i ? '---:' : '---'))), ...rows.map(line)].join('\n')
}
const ratio = (n, d) => n + '/' + d

export function modelTable(runs, ko = false, namesByArm = names) {
  const sec = (t) => (t / 1000).toFixed(2) + (ko ? '초' : ' s')
  const select = (group, arm) => group.filter((row) => row.arm === arm)
  const arms = Object.keys(namesByArm)
  return table(
    ko
      ? [
          '출력 형식',
          '순서 고정',
          '라벨 기준',
          '초기값·단독 변경도 통과',
          '첫 출력 중앙값',
          '완료 중앙값',
          '토큰 중앙값',
        ]
      : [
          'Format',
          'Ordered',
          'By label',
          'Also initial + single edits',
          'Median first chunk',
          'Median completion',
          'Median tokens',
        ],
    arms.map((arm) => {
      const r = modelStats(select(runs, arm))
      return [
        namesByArm[arm],
        ratio(r.passed, r.n),
        ratio(r.byLabel, r.n),
        ratio(r.independent, r.n),
        sec(r.first.p50),
        sec(r.done.p50),
        r.tokens.p50,
      ]
    })
  )
}

export function tables({ runs, main, stress }, ko = false) {
  const arms = Object.keys(names)
  const select = (group, arm) => group.filter((row) => row.arm === arm)
  const model = modelTable(runs, ko)
  const ms = (t) => (t == null ? '—' : t.toFixed(1) + ' ms')
  const render = table(
    ko
      ? [
          '브라우저 구현',
          '기본 동작 통과',
          'DOM 중앙값',
          '첫 조작 유지 중앙값',
          '유지 p95',
          '250ms 이내',
          '즉시 조작 통과',
        ]
      : [
          'Renderer',
          'Main passes',
          'Median DOM',
          'Median stable',
          'Stable p95',
          'Within 250 ms',
          'Immediate passes',
        ],
    arms.map((arm) => {
      const r = renderStats(select(main.rows, arm)),
        i = renderStats(select(stress.rows, arm))
      return [
        names[arm],
        ratio(r.passed, r.n),
        ms(r.ready.p50),
        ms(r.stable.p50),
        ms(r.stable.p95),
        ratio(r.before, r.n),
        ratio(i.passed, i.n),
      ]
    })
  )
  return { model, render }
}
