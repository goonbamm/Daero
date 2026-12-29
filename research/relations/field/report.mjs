// Generate a human-readable table strictly from the archived first pass.
// Deliberately no post hoc programs or model calls.
import assert from 'node:assert/strict'
import { read } from './mask.mjs'
const load = (name) => read(new URL('./data/' + name + '.json', import.meta.url))
const s = load('score'),
  goals = load('goals')
const intent = load('intent')
const review = new Map(load('review1').map((v) => [v.token, v]))
const names = {
  release: '공개판',
  guarded: 'Flow 수정판',
  lab: '실험판',
  rule: '규칙',
  suffix: '‘별’ 우선',
  linear: '선형 404',
  records: 'Records',
  flow228: '228K',
  flow2m: '2M',
}
const groups = { free: '자유', targeted: '지정', outside: '지원 밖', all: '전체' }
const product = ['release', 'guarded', 'lab']
const groupNames = Object.keys(groups)
const out = []
const clean = (s) => String(s).replaceAll('|', '\\|').replaceAll('\n', ' ')
const row = (...xs) => out.push('| ' + xs.map(clean).join(' | ') + ' |')
const table = (cols, n = 1) => {
  row(...cols)
  row(...cols.map((_, i) => (i < n ? '---' : '---:')))
}
const n = (v) => v.toFixed(2)
const time = (t) => (!t.n ? '—' : n(t.p50) + ' / ' + n(t.p95))
const m = (k, a) => s.table[k][a]
const tri = (t) => [t.success, t.wrong, t.declined].join(' / ')
const result = (t) => (t.failed ? '오류' : t.success ? '성공' : t.token ? '오답' : '보류')
assert.equal(goals.length, 64)
assert.equal(s.rows.length, goals.length)
for (const [i, item] of s.rows.entries()) {
  assert.equal(goals[i].id, item.id)
  assert.equal(intent[i].id, item.id)
  assert(!item.duplicate)
}
out.push(
  '# 첫 요청 64개와 응답 기록',
  '',
  '[해석과 한계](RESULTS.ko.md) · [조작·기대값](data/goals.json) · [원자료](data/score.json) · [표 생성기](report.mjs)',
  '',
  '아래 표는 저장된 첫 답만 집계한다. 같은 문장에 대한 여러 후보, 화면 재생, 사후 수동 구현은 표본을 늘리지 않는다.',
  '',
  '## 방식별 결과',
  '',
  '각 칸은 **성공 / 오답 / 보류** 순이다. 지원 밖에서 보류는 낮은 오출력 부담을 뜻한다. 성공으로 세지 않는다.',
  ''
)
table(['방식', '자유 32', '지정 16', '지원 밖 16', '전체 64'])
for (const [arm, name] of Object.entries(names)) row(name, ...groupNames.map((k) => tri(m(k, arm))))
out.push(
  '',
  '실험판의 새 경로만 남기면 아래와 같다. 이전 경로의 출력을 모두 보류로 바꾼 점수이며 시간은 재계산하지 않았다. 공통 후보를 비교할 때 규칙·‘별’ 우선·선형과 같은 조건이다.',
  ''
)
table(['경로', '자유 32', '지정 16', '지원 밖 16', '전체 64'])
const subset = (k) => s.rows.filter((t) => k === 'all' || t.group === k)
const direct = (k) => {
  const list = subset(k).map((t) => t.arms.lab)
  const success = list.filter((v) => v.direct && v.success).length
  const wrong = list.filter((v) => v.direct && v.token && !v.success).length
  return tri({ success, wrong, declined: list.length - success - wrong })
}
row('실험판 직접', ...groupNames.map(direct))
out.push(
  '',
  '## 브라우저에서 잰 세 제품',
  '',
  '시간은 제출부터 두 번째 프레임까지 걸린 ms다. 두 시간 열은 p50 / p95 순이다. 정답은 직접 / 이전 경로 순으로 표시한다. 마감별 숫자는 **정답 화면이 나타난 건수**이며 조작 완료 시간은 별도다. 버튼은 감지한 주요 버튼이 처음부터 보이고 가려지지 않은 경우 / 앱을 제시한 경우다.',
  ''
)
table(
  [
    '묶음',
    '판',
    '정답',
    '전체 시간',
    '정답 시간',
    '≤250ms / 1초 / 2초',
    '첫 화면 버튼',
    '가로 넘침',
  ],
  2
)
for (const k of groupNames)
  for (const arm of product) {
    const a = m(k, arm)
    row(
      groups[k],
      names[arm],
      [a.direct, a.fallback].join(' / '),
      time(a.allMs),
      time(a.correctMs),
      [a.correct250, a.correct1000, a.correct2000].join(' / '),
      a.primaryInView + ' / ' + a.presented,
      a.overflow
    )
  }

out.push(
  '',
  '## 문장별 선택',
  '',
  '‘후보’는 통과한 후보 수 / 전체 후보 수다. ‘직접’은 관계 설계기의 출력이고 ‘이전’은 이전 설계기가 완성한 앱이다. ‘외부’는 기기·파일·서비스 연동이 필요하다고 처음에 정한 요청이다. ‘로컬’도 현재 도구의 지원을 뜻하지 않는다.',
  ''
)
for (const k of groupNames.slice(0, -1)) {
  out.push('### ' + groups[k] + ' ' + subset(k).length + '개', '')
  table(['ID', '범위', '공개판', 'Flow 수정판', '실험판', '후보', '실험판 ms'], 5)
  for (const { id, scope, arms, pool, correctPool } of subset(k)) {
    const a = arms.lab
    row(
      id,
      scope === 'external' ? '외부' : '로컬',
      result(arms.release),
      result(arms.guarded),
      (a.token ? (a.direct ? '직접 ' : '이전 ') : '') + result(a),
      pool.length ? correctPool.length + ' / ' + pool.length : '없음',
      n(a.ms)
    )
  }
  out.push('')
}
out.push(
  '## 원문과 실험판 첫 답의 검토 근거',
  '',
  '주요 검토 사유는 [첫 번째 검토자](data/review1.json)의 기록이다. [두 번째 검토자](data/review2.json)의 표와 실행 및 화면 검사를 함께 반영해 위에서 채점했다. 아래 설명 하나만으로 성공을 정하지 않는다. 보류는 채점할 앱이 없었다는 뜻이다.',
  ''
)
for (const k of groupNames.slice(0, -1)) {
  out.push('### ' + groups[k] + ' 요청', '')
  table(['ID', '요청 원문', '실험판 검토 사유'], 3)
  for (const [i, t] of s.rows.entries()) {
    if (t.group !== k) continue
    const { token } = t.arms.lab
    const r = token ? review.get(token) : null
    assert(!token || r?.reason)
    row(t.id, goals[i].text, r ? r.reason : '보류')
  }
  out.push('')
}
process.stdout.write(out.join('\n'))
