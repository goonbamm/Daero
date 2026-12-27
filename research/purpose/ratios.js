// Verify exact corpus and browser transcripts in both arms, then re-run
// successful terminal apps in the bounded interpreter with the same inputs.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { lines, paired, score, sha, aggregate } from './audit.js'
import { check } from './diagnose.js'

const read = (f) => readFileSync(f, 'utf8')
const directory = process.argv.find((s) => s.startsWith('--directory='))?.slice(12)
const root = fileURLToPath(new URL('.', import.meta.url))
const path = (name) => join(directory ?? join(root, '../results/purpose'), 'ratios-' + name)
const raw = read(join(root, 'corpus/ratios.jsonl'))
const goals = lines(raw)
const set = { goals, hash: sha(raw) }
const versions = JSON.parse(read(join(root, 'ratios.lock.json')))
assert.equal(set.hash, versions.corpus)
const classes = { measured: '시간과 수량', aggregate: '두 총량의 비', proportion: '집단별 백분율' }
assert.equal(goals.length, 24)
for (const [i, g] of goals.entries()) {
  assert.equal(g.id, 'r' + String(i + 1).padStart(2, '0'))
  assert.equal(g.group, 'ratios')
  assert.ok(Object.hasOwn(classes, g.task.mode))
  assert.equal(g.speaker, ['F3', 'M3', 'F5', 'M5'][i % 4])
}
for (const mode of Object.keys(classes)) {
  const selection = goals.filter((g) => g.task.mode === mode)
  assert.equal(selection.length, 8)
  assert.equal(selection.filter((g) => g.task[mode === 'measured' ? 'whole' : 'high']).length, 4)
}
const normalized = goals.map((x) => x.request.normalize().replace(/[^\p{N}\p{L}]/gu, ''))
assert.equal(new Set(normalized).size, 24)
const results = {}
const review = directory ? {} : JSON.parse(read(path('review.json')))
const reasons = []
const labels = { before: '기존', after: '수정' }
for (const [key, label] of Object.entries(labels)) {
  const current = {}
  for (const type of ['voice', 'typed']) {
    const name = key + (type === 'voice' ? '' : '-typed')
    assert.equal(read(path(name + '.rev')).trim(), versions[key])
    const run = JSON.parse(read(path(name + '.json')))
    const exclude = review[name] ?? {}
    const res = score(set, run, { speech: type === 'voice', exclude })
    for (const [i, row] of res.rows.entries()) {
      if (row.rejected) {
        assert.ok(row.auto != null, 'Exclusion on a failed app')
        reasons.push(
          '- ' +
            row.id +
            ' · ' +
            label +
            ' · ' +
            (type === 'voice' ? '음성' : '글') +
            ' · ' +
            row.rejected
        )
      }
      if (row.lag != null)
        assert.ok(
          check(goals[i], run.logs[i].source).passed,
          'Saved program failed ' + name + ' / ' + row.id
        )
    }
    current[type] = { ...res, run }
  }
  assert.equal(current.voice.run.version, current.typed.run.version)
  results[key] = current
}
for (const type of ['voice', 'typed']) paired(results.before[type].run, results.after[type].run)
const table = (head, rows) =>
  [head, head.map(() => '---'), ...rows].map((r) => '| ' + r.join(' | ') + ' |').join('\n')
const summary = []
for (const [mode, title] of Object.entries({ ...classes, all: '전체' })) {
  const include = (_, i) => mode === 'all' || goals[i].task.mode === mode
  for (const [key, label] of Object.entries(labels)) {
    const item = results[key],
      rows = item.voice.rows.filter(include)
    const audio = aggregate(rows)
    const typed = aggregate(item.typed.rows.filter(include))
    summary.push([
      title,
      label,
      audio.total,
      rows.filter((r) => r.lag != null && r.lag <= 0).length,
      audio.fast,
      audio.usable,
      audio.eventual,
      typed.eventual,
    ])
  }
}
const lag = (row) => (row.lag == null ? '실패' : row.lag.toFixed(1))
const status = (row) => (row.lag == null ? '실패' : '통과')
const per = goals.map((g, i) => [
  g.id,
  g.request,
  ...Object.values(results).map((t) => lag(t.voice.rows[i])),
  ...Object.values(results).map((t) => status(t.typed.rows[i])),
])
const detail = []
for (const [key, item] of Object.entries(results)) {
  for (const type of ['voice', 'typed']) {
    const { run, rows } = item[type]
    for (const [i, r] of rows.entries()) {
      const log = run.logs[i]
      if (r.lag != null) continue
      const why = r.rejected || r.error || log.probes?.at(-1)?.error || '조작 가능한 답이 없음'
      const text = type === 'typed' ? '글 원문' : (log.events?.at(-1)?.[1] ?? '—')
      detail.push(
        [r.id, labels[key], type === 'voice' ? '음성' : '글', text, why].map((x) =>
          String(x).replaceAll('|', '\\|').replaceAll(/\r?\n/g, ' ')
        )
      )
    }
  }
}
const report = [
  '# 시간과 수량, 집단 비율을 묻는 24건',
  '[검사 계획과 재현](RATIOS.md) · [24개 질문](corpus/ratios.jsonl) · [판본과 해시](ratios.lock.json) · [원자료](../results/purpose)',
  '개발자가 기능을 알고 쓴 한국어 문장이다. 새로운 이름과 말투를 시험했다. 기존은 ' +
    versions.before.slice(0, 7) +
    ', 수정은 ' +
    versions.after.slice(0, 7) +
    '이다. Chromium ' +
    results.after.voice.run.version +
    '에서 같은 합성 음성을 실제 속도로 재생했다. 브라우저 설계기에 외부 생성 모델은 연결하지 않았다.',
  table(
    ['검사', '판본', '질문 수', '말끝까지', '250ms 이내', '2초 이내', '음성 최종', '글 최종'],
    summary
  ),
  '## 질문별 결과',
  '음성의 단위는 ms다. 음수가 붙으면 녹음이 끝나기 전에 모든 조작과 재계산을 마치고 결과가 유지됐다. 합성 음성과 자동 조작을 이용한 측정이다. 글 입력은 별도로 처음부터 실행했다.',
  table(['번호', '목적', '기존 음성', '수정 음성', '기존 글', '수정 글'], per),
]
if (detail.length)
  report.push(
    '## 실패 때의 마지막 관찰',
    '마지막으로 인식된 글과 마지막 검사 오류를 기록했다. 인식 도중 선택된 앱은 이 글에서 만든 앱과 다를 수 있다.',
    table(['번호', '판본', '입력', '마지막 문장', '마지막 관찰'], detail)
  )
if (reasons.length) report.push('## 의미 검토에서 제외한 건', reasons.join('\n'))
if (directory) report.push('새로 실행한 기록에는 이전 실행의 수동 검토를 적용하지 않았다.')
const content = report.join('\n\n') + '\n'
if (process.argv.includes('--check')) {
  assert.equal(content, read(join(root, 'RATIOS-RESULTS.md')))
  console.log('Checked all four recordings and text runs for the 24 rate questions')
} else process.stdout.write(content)
