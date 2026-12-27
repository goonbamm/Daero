// Replay unfamiliar goals without speech models or an inference engine.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { lines, paired, score, sha } from './audit.js'
import { check } from './diagnose.js'
import { median, results } from './decoder-report.js'
import { misplacedTime } from './inspection.js'

const read = (f) => readFileSync(f, 'utf8')
const root = fileURLToPath(new URL('.', import.meta.url))
const dir = process.argv.find((s) => s.startsWith('--directory='))?.slice(12)
const path = (s) => join(dir ?? join(root, '../results/purpose'), 'situations-' + s)
const load = (s) => JSON.parse(read(path(s)))
const input = (name) => read(join(root, 'corpus', name + '.jsonl'))
const lock = JSON.parse(read(join(root, 'situations.lock.json')))
const raw = input('situations')
assert.equal(sha(raw), lock.corpus)
assert.equal(sha(read(join(root, 'corpus/situations.attempts'))), lock.writer)
const goals = lines(raw)
assert.equal(goals.length, 16)
const set = { goals, hash: sha(raw) }
const ids = new Map(goals.map((g) => [g.id, g]))
assert.equal(ids.size, 16)
const previous = ['first', 'second', 'third', 'validation', 'open', 'paper'].flatMap((n) =>
  lines(input(n))
)
previous.push(...lines(read(join(root, 'extra.jsonl'))))
const normalized = ({ request }) => request.normalize().replace(/[^\p{L}\p{N}]/gu, '')
const words = [...previous, ...goals].map(normalized)
const duplicate = Object.fromEntries(
  goals
    .filter((r) => words.filter((w) => normalized(r) === w).length > 1)
    .map((r) => [r.id, '이전 요청과 중복되거나 같은 요청이 두 번 뽑힘'])
)
const review = dir ? {} : load('review.json')
const exclusions = new Map()
function negative(tag) {
  const excluded = { ...review[tag], ...duplicate }
  for (const [id, reason] of Object.entries(excluded)) {
    assert.ok(ids.has(id) && typeof reason === 'string' && reason.trim())
    exclusions.set(id + ' · ' + tag, reason)
  }
  return excluded
}

const mark = (ok) => (ok ? '통과' : '실패')
const table = (head, rows) =>
  [head, head.map(() => '---'), ...rows].map((r) => '| ' + r.join(' | ') + ' |').join('\n')
const output = [
  '# 상황만 주고 만든 질문 16건',
  '[질문 작성과 평가 방법](SITUATIONS.md) · [요청별 판정 기준](UNFRAMED.md) · [원문](corpus/situations.jsonl) · [모든 기록](../results/purpose)',
  '비교할 앱에 제공한 정보는 질문뿐이다. 개발자가 질문을 읽고 채점 기준을 작성했다. 답할 수 없는 질문과 실패를 포함해 모든 열은 16건이다. 앞서 정한 40건과 기존 음성 16건의 점수에는 포함하지 않는다.',
  '## 브라우저에서 작동한 앱',
]
const browser = {}
for (const tag of ['before', 'after']) {
  const version =
    tag === 'before'
      ? 'ba6218395df146db8ab94174786c2035478080f0'
      : '149ebe6dc4c781cc0ab6a832e041d105b36dbf8a'
  for (const suffix of ['', '-typed']) {
    const name = tag + suffix
    assert.equal(read(path(name + '.rev')).trim(), version)
    const run = load(name + '.json')
    const exclude = negative(name)
    const res = score(set, run, { speech: !suffix, exclude })
    for (const [i, row] of res.rows.entries())
      if (row.lag != null) {
        const log = run.logs[i]
        assert.equal(misplacedTime(log), null, name + ' ' + row.id + ' date/time')
        assert.ok(check(goals[i], log.source).passed, name + ' ' + row.id + ' terminal app')
      }
    browser[name] = { ...res, run }
    assert.equal(run.version, browser.before.run.version)
  }
}
paired(browser.before.run, browser.after.run)
const at = (s, ms) => s.rows.filter((r) => r.lag != null && r.lag <= ms).length
output.push(
  table(
    ['브라우저', '말끝까지', '250ms 이내', '2초 이내', '시간 제한 없음', '별도 글 입력'],
    ['before', 'after'].map((name) => {
      const s = browser[name]
      return [
        name === 'before' ? 'v0.6' : 'v0.7 후보',
        at(s, 0),
        at(s, 250),
        at(s, 2000),
        s.all.eventual,
        browser[name + '-typed'].all.eventual,
      ]
    })
  )
)
output.push(
  '서로 같은 합성 음성을 Chromium ' +
    browser.after.run.version +
    '에서 실시간으로 재생했다. 조작을 모두 마치고 결과가 유지된 시점을 말끝에 대한 ms로 표시했다. 글 입력은 기한 없이 별도로 실행했다.'
)
const lag = (s) => (s.lag == null ? '실패' : s.lag.toFixed(1))
output.push(
  table(
    ['번호', '질문', 'v0.6 음성', '후보 음성', 'v0.6 글', '후보 글'],
    goals.map((g, i) => [
      g.id,
      g.request,
      lag(browser.before.rows[i]),
      lag(browser.after.rows[i]),
      ...['before-typed', 'after-typed'].map((name) => mark(browser[name].rows[i].lag != null)),
    ])
  )
)
output.push(
  '## 생성 모델이 직접 설계한 경우',
  '브라우저 설계기를 끄고, 같은 요청에 전체 프로그램과 요청별 형식 선택을 한 번씩 번갈아 먼저 실행했다. 모델을 준비한 뒤 워커가 마지막 응답이나 오류를 반환할 때까지 재시도를 포함해 측정했다. 음성 인식과 화면 표시, 검증 시간은 제외했다. 각 중앙값에는 오답도 포함한다.'
)
const invalid = goals.map((g, i) => (g.id === 'u16' ? -1 : i)).filter((i) => i !== -1)
const returns = Object.entries(browser).map(([name, item]) => [
  name,
  invalid.filter((i) => item.run.logs[i].source).length,
])
const summary = [],
  individual = goals.map((g) => [g.id])
for (const model of ['model4', 'model08']) {
  const judge = (group, id, source) => {
    assert.equal(group, 'situations')
    return !check(ids.get(id), source).passed
  }
  const { meta, rows } = await results(path(model + '.jsonl'), judge)
  assert.equal(meta.mode, 'adaptive')
  assert.equal(meta.threads, 3)
  assert.equal(meta.order, 'odd full first')
  assert.equal(meta.ready.greedyCheck, true)
  assert.equal(meta.ready.gpuLayers, 0)
  assert.equal(meta.group, 'situations')
  assert.equal(meta.sha, lock[model])
  const sameWorker = model === 'model4' ? 'adaptive4-extra' : 'adaptive08-extra'
  const header = lines(read(join(root, '../results/purpose', sameWorker + '.jsonl')))[0]
  assert.equal(meta.model, header.model)
  assert.deepEqual(meta.sources, header.sources)
  for (const key of ['full', 'compact']) {
    const exclude = negative(model + '-' + key)
    returns.push([model + '-' + key, invalid.filter((i) => rows[i][key].source).length])
    const times = rows.map((r, i) => {
      const ok = !r.failed[key] && !Object.hasOwn(exclude, r.id)
      individual[i].push(mark(ok) + ' · ' + (r[key].elapsed / 1000).toFixed(2))
      return { ok, time: r[key].elapsed }
    })
    summary.push([
      model === 'model4' ? 'Qwen3 4B' : 'Qwen3.5 0.8B',
      key === 'full' ? '전체' : '요청별 선택',
      times.filter((r) => r.ok).length,
      times.filter((r) => r.ok && r.time <= 2000).length,
      (median(times.map((r) => r.time)) / 1000).toFixed(2),
      (meta.warmMs / 1000).toFixed(2),
    ])
  }
}
output.push(
  table(['모델', '생성 형식', '통과', '2초 내 통과', '전체 중앙값 · 초', '공통 준비 · 초'], summary)
)
output.push(
  table(['번호', '4B 전체 · 초', '4B 선택 · 초', '0.8B 전체 · 초', '0.8B 선택 · 초'], individual)
)
output.push(
  '## 답할 수 없는 15건에 명세를 반환한 횟수',
  table(['조건', '프로그램 명세 있음 · 15건 중'], returns),
  'before는 v0.6, after는 후보 판본이다. typed는 글 입력이다. model4와 model08은 각각 4B와 0.8B다. full은 전체, compact는 요청별 선택을 가리킨다. 최종 프로그램 명세가 남았는지에 한정한다. 거절 이유나 제안의 유용성까지 판정하지 않았다.'
)
if (exclusions.size)
  output.push(
    '## 추가 검토에서 제외한 사례',
    [...exclusions].map(([id, note]) => '- ' + id + ' · ' + note).join('\n')
  )
if (dir) output.push('새 실행이다. 최초 실행의 수동 검토를 가져오지 않았다.')
const text = output.join('\n\n') + '\n'
if (process.argv.includes('--check')) {
  assert.equal(text, read(join(root, 'SITUATIONS-RESULTS.md')))
  console.log('Verified all 16 settings, both planners and all model pairs')
} else process.stdout.write(text)
