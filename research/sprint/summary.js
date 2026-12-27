import { loadRuns } from './report.js'
const { runs } = loadRuns()
const median = (a) => {
  if (!a.length) return '—'
  const sorted = a.slice().sort((a, b) => a - b)
  return ((sorted[Math.floor((a.length - 1) / 2)] + sorted[Math.floor(a.length / 2)]) / 2).toFixed(
    1
  )
}
const ratio = (g) => (g ? g.timely + '/' + g.total : '—')
const speech = runs.filter((x) => x.kept)
const hidden = runs.filter((x) => !x.kept)
console.log('# 한국어 음성 실험 기록\n')
console.log(
  '[측정 기준과 해석](README.md) · [문항별 전후 결과](RESULTS.md) · [실패 분석](ITERATIONS.md)\n'
)
console.log('## 판본별 비교\n')
console.log(
  '조작 시각은 최종 인식 뒤까지 유지된 모든 성공에 대한 중앙값입니다. 음수는 조기 성공입니다. 타임아웃과 실패는 성공률 분모에 포함합니다. 중간 실패는 조작 검사 실패 횟수이고, 손실은 한 번 성공한 결과가 도중에 사라진 횟수입니다. 둘 다 문항 수를 넘을 수 있습니다.\n'
)
console.log(
  '| 단계 | 250ms 안에 성공 | 최종 성공 | 기존 6건 | 계산 응용 | 새 수식 | 조작 시점 중앙값(ms) | 중간 실패 / 손실 |'
)
console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
function report({ name, rows, all, applied, novel, kept }) {
  const total = (f) => rows.reduce((a, b) => a + (b[f] ?? 0), 0)
  console.log(
    '| [' +
      name +
      '](../results/sprint/' +
      name +
      '.json) | ' +
      [
        ratio(all),
        all.eventual + '/' + all.total,
        ratio(kept),
        ratio(applied),
        ratio(novel),
        median(rows.map((x) => x.lag).filter(Number.isFinite)),
        total('wrong') + ' / ' + total('lost'),
      ].join(' | ') +
      ' |'
  )
}
speech.forEach(report)
hidden.forEach(report)
const cold = hidden
  .filter((x) => !x.name.endsWith('before') && !x.name.endsWith('mixed'))
  .flatMap((x) => x.rows)
function fraction(a) {
  return a.filter((x) => x.timely).length + '/' + a.length
}
console.log(
  '\n누적 첫 시도 성공률은 ' +
    fraction(cold) +
    '입니다. 계산 응용은 ' +
    fraction(cold.filter((x) => x.group === 'applied')) +
    ', 새 수식은 ' +
    fraction(cold.filter((x) => x.group === 'novel')) +
    '였습니다. 각 버전이 처음 접한 독립 세트를 합친 값입니다. 버전마다 문항과 구현이 달라 최종판의 예상 성공률로 해석할 수 없습니다.'
)
console.log(
  '\n처음 8개 혼합 세트는 ' +
    fraction(cold.slice(0, 64)) +
    ', 이후 분야별 세트는 ' +
    fraction(cold.slice(64)) +
    '입니다. 다섯 번째 세트의 버전 혼합 가능성이 있는 기록은 별도 표시하고 누계에서 제외했습니다. 여덟 번째의 팁 계산은 퍼센트 단위 표시가 모호해 엄격한 단위 검토에서는 제외합니다.\n'
)
console.log('## 인식 중 계산량\n')
console.log(
  '동기 처리 시간에는 브라우저의 인식 이벤트 처리와 화면 갱신이 포함됩니다. 음성 모델의 연산과 외부 채점 시간은 빠집니다. 최종 인식 시각은 음성 끝을 0으로 계산했습니다.'
)
console.log(
  '\n| 단계 | 인식 이벤트 수 | 이벤트당 처리 중앙값(ms) | 동기 처리 합계(ms) | 최종 인식 중앙값(ms) |'
)
console.log('| --- | ---: | ---: | ---: | ---: |')
for (const { name, rows } of runs) {
  const dispatch = rows.flatMap((r) => r.dispatch ?? [])
  console.log(
    '| ' +
      name +
      ' | ' +
      [
        dispatch.length,
        median(dispatch),
        dispatch.reduce((a, b) => a + b, 0).toFixed(1),
        median(rows.map((r) => r.finalLag).filter(Number.isFinite)),
      ].join(' | ') +
      ' |'
  )
}
console.log('\n## 마지막 독립 세트\n')
console.log('| 새 요청 | 유형 | 기준판(ms) | 개선판(ms) |')
console.log('| --- | --- | ---: | ---: |')
const lag = (r) => r.error ?? (r.passed ? r.lag.toFixed(1) : '실패')
for (let [i, row] of hidden.at(-1).rows.entries())
  console.log(
    '| ' +
      [
        row.request,
        row.group === 'applied' ? '응용' : '새 수식',
        lag(hidden.find((x) => x.name === 'blind-before').rows[i]),
        lag(row),
      ].join(' | ') +
      ' |'
  )
