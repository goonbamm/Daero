// Coverage is fixed before audio replay. Correct refusal never counts
// towards solved user goals. Run all predicted apps through the same VM.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { measure } from '../judge.mjs'

const [manifest, head, dir] = process.argv.slice(2)
const seal = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
const payload = JSON.parse(gunzipSync(readFileSync(join(dir, 'free.json.gz'))))
assert.equal(payload.manifest, seal(manifest))
assert.equal(payload.head, seal(join(head, 'config.json')))
const docs = readFileSync(manifest, 'utf8')
  .trim()
  .split('\n')
  .map((x) => JSON.parse(x))
const { records } = payload
const modes = ['staged', 'previous', 'direct']
assert.equal(docs.length, 36)
assert.equal(records.length, 36)
assert.equal(new Set(records.map((x) => x.sha256)).size, 36)
const n = docs.filter((x) => x.target).length
const results = {}
const label = (x) => (x.app ? (x.pass ? '해결' : '잘못된 앱') : x.pass ? '보류' : '미출력')
const table = [
  '# 자유롭게 정한 앱 목표 36건',
  '',
  '세 AI 작성자가 모델의 기능 목록이나 의미 배정표를 보기 전에 각자 필요한 앱을 골라 썼다. 문장별 범위 판정과 이유는 음성 실행 전에 고정했다. 표의 범위는 요청 전체를 한 기록 앱으로 표현할 수 있는지에 따라 정했다. 일부만 구현할 수 있는 경우는 범위 밖이다. 이 표는 세 가지 직접 음성 경로를 비교한다. 다른 Daero 모드의 기능 범위는 평가하지 않았다.',
  '',
  '보류는 사용자 목표 해결로 집계하지 않는다. 실행 가능한 초안과 마지막 앱을 구분한다. 입력란만 뜨는 준비 표시는 따로 센다.',
  '',
  '| 번호 | 요청 | 사전 판정 근거 | 새 직접 | 이전 단계별 직접 | 초기 직접 | 새 직접 실행 초안 |',
  '| --- | --- | --- | --- | --- | --- | --- |',
]
const safe = (x) => x.replaceAll('|', '\\|')
docs.forEach(({ id, target, text, reason }, i) => {
  const r = records[i]
  assert.equal(r.id, id)
  assert.deepEqual(
    r.runs.map((x) => x.mode),
    modes
  )
  const cache = new Map()
  const cols = r.runs.map((x) => {
    const summary = measure(r, x.mode === 'previous' ? { ...x, mode: 'staged' } : x, target, cache)
    return {
      pass: summary.pass,
      app: summary.app,
      wrongDraft: summary.wrong,
      cue: summary.partialUI,
      early: summary.early,
      everDraft: x.events.slice(0, -1).some((e) => !!e.source),
      prediction: x.events.at(-1).prediction,
    }
  })
  results[id] = { covered: !!target, ...Object.fromEntries(modes.map((k, i) => [k, cols[i]])) }
  table.push(
    '| ' +
      [
        id,
        safe(text),
        (target ? '지원 · ' : '범위 밖 · ') + safe(reason),
        ...cols.map(label),
        cols[0].wrongDraft ? '오답 있음' : cols[0].everDraft ? '정답' : '없음',
      ].join(' | ') +
      ' |'
  )
})
const counts = {}
for (const mode of modes) {
  const count = (f) => Object.values(results).filter((r) => f(r[mode], r.covered)).length
  counts[mode] = {
    solved: count((x, t) => t && x.pass),
    outOfScopeApps: count((x, t) => !t && x.app),
    outOfScopeDrafts: count((x, t) => !t && x.everDraft),
    outOfScopeCues: count((x, t) => !t && x.cue),
  }
}
table.splice(
  2,
  0,
  '총 36건 중 ' +
    n +
    '건이 현재 지원 범위에 들어왔다. 새 직접 모델이 최종 실행 검사까지 통과한 목표는 ' +
    counts.staged.solved +
    '건이다.',
  ''
)
writeFileSync(join(dir, 'FREE.ko.md'), table.join('\n') + '\n')
writeFileSync(
  join(dir, 'free-summary.json'),
  JSON.stringify({ n: 36, covered: n, counts, results }, null, 2) + '\n'
)
console.log(n, counts)
