import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { join } from 'node:path'

const path = process.argv[2] ?? join(import.meta.dirname, 'results')
const read = (bytes) =>
  bytes
    .toString()
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
const rows = read(readFileSync(new URL('blind.jsonl', import.meta.url)))
const records = new Map(
  read(gunzipSync(readFileSync(join(path, 'runs.jsonl.gz')))).map((r) => [r.id, r.runs])
)
const scores = new Map(
  read(readFileSync(join(path, 'cases.jsonl'))).map((r) => [r.id + '-' + r.mode, r])
)
const escape = (s) => s.replaceAll('|', '\\|').replaceAll('\n', ' ')
function format(key) {
  if (!key) return '보류'
  const [f, g, o, t, v] = key
  return [
    g ? '팀별' : '전체',
    f,
    { none: '', ge: '≥', gt: '>' }[t] + (v || ''),
    { sum: '합계', mean: '평균', high: '최댓값' }[o],
  ]
    .filter(Boolean)
    .join(' ')
}
console.log('# 새 요청별 실행 결과\n')
console.log(
  '✓는 최종 프로그램 실행 검사 통과, ×는 실패다. 범위 밖에서는 단일 기록 앱을 내지 않으면 ✓로 표시했다. 다른 종류의 앱이 목적을 달성했는지는 따로 측정하지 않았다. 시간은 마지막 유음 샘플보다 얼마나 먼저 정답 앱을 준비했는지 나타낸다. 중간에 틀린 앱이 나오면 마지막으로 정답이 이어지기 시작한 시점을 쓴다.\n'
)
for (const split of ['blind', 'outside']) {
  console.log(split === 'blind' ? '## 수치 기록 요청\n' : '## 지원 범위 밖\n')
  console.log('| ID | 요청 | 기대한 동작 | 직접 예측 | 직접 | 기존 | 기존 경로의 인식문 |')
  console.log('| --- | --- | --- | --- | --- | --- | --- |')
  for (const { id, text, target } of rows.filter((r) => r.split === split)) {
    const final = (mode) =>
      records
        .get(id)
        .find((x) => x.mode === mode)
        .events.at(-1)
    const verdict = (mode) => {
      const { pass, lead, other } = scores.get(id + '-' + mode)
      if (other) return pass ? '✓ 다른 UI' : '× 다른 UI'
      if (!pass) return '×'
      return lead === null ? '✓' : lead > 0 ? '✓ ' + Math.round(lead) + 'ms 전' : '✓ 종료 후'
    }
    console.log(
      '| ' +
        [
          id,
          text,
          format(target),
          format(final('direct').prediction),
          verdict('direct'),
          verdict('text'),
          final('text').transcript || '∅',
        ]
          .map(escape)
          .join(' | ') +
        ' |'
    )
  }
  if (split === 'blind') console.log('')
}
