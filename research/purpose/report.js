// Offline results audit. For publication, reject edits to the frozen corpus
// and replay the actual test commands over their recorded screen receipts.
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { corpus, distinct, paired, score, sha, wordingCollisions } from './audit.js'
import { structures } from './structure.js'
import { check } from './diagnose.js'
import { misplacedTime } from './inspection.js'
import { evidenceIssue } from './evidence.js'
import { details } from './details.js'
import { score as scoreLegacy, corpus as readLegacy } from '../sprint/report.js'
import { auditEveryday } from '../sprint/audit.js'

const base = 'ba6218395df146db8ab94174786c2035478080f0'
const home = fileURLToPath(new URL('.', import.meta.url))
const stored = join(home, '../results/purpose')
const read = (f) => readFileSync(f, 'utf8')
const data = (f) => JSON.parse(read(f))
const groups = {
  arithmetic: '계산',
  journal: '기록',
  schedule: '일정',
  management: '관리',
  comparison: '비교',
  decision: '의사결정',
}
const signed = (n) => (n == null ? '—' : (n > 0 ? '+' : '') + n.toFixed(1))
function median(arr) {
  if (!arr.length) return null
  const s = [...arr].sort((a, b) => a - b)
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2
}
const q = (arr, p) => [...arr].sort((a, b) => a - b)[Math.ceil(p * arr.length) - 1]
const table = (head, body) =>
  [head, head.map(() => '---'), ...body].map((row) => '| ' + row.join(' | ') + ' |').join('\n')

export function sets() {
  const path = join(home, 'corpus')
  const lock = data(join(home, 'commitments.json'))
  for (const [name, digest] of Object.entries(lock))
    assert.equal(sha(read(join(path, name))), digest, 'Changed ' + name)
  const first = corpus(read(join(path, 'first.jsonl')), lock['first.jsonl'], 'f')
  const second = corpus(read(join(path, 'second.jsonl')), lock['second.jsonl'], 's')
  distinct(first, second)
  const third = corpus(read(join(path, 'third.jsonl')), lock['third.jsonl'], 't')
  const wording = (g) => g.request.normalize().replace(/[^\p{L}\p{N}]/gu, '')
  // The draw kept every utterance. The prereveal check reported zero repeats.
  assert.equal(new Set([...first.goals, ...second.goals, ...third.goals].map(wording)).size, 120)
  const validation = corpus(read(join(path, 'validation.jsonl')), lock['validation.jsonl'], 'v')
  validation.collisions = wordingCollisions(
    [...first.goals, ...second.goals, ...third.goals],
    validation.goals
  )
  return { first, second, third, validation }
}

export function trials(dir = stored) {
  const frozen = sets()
  const entries =
    dir === stored
      ? data(join(stored, 'studies.json'))
      : Object.keys(frozen).map((key) => ({
          corpus: key,
          label: key,
          note: '새 실행의 자동 판정이다. 원래 판본의 의미 검토를 가져오지 않았다. 날짜와 시각을 무관한 칸에 적었는지 자동으로 확인한다.',
          candidate: key + '-after',
          legacy: 'everyday-after',
          review: {},
        }))
  const record = (name) => data(join(dir, name + '.json'))
  const revision = (name) => read(join(dir, name + '.rev')).trim()
  const original = readLegacy(read(join(home, '../goals/everyday.jsonl')))
  const old = record('everyday-before')
  assert.equal(revision('everyday-before'), base)
  const pairedAudio = new Map()
  const before = scoreLegacy(original, old, pairedAudio)
  old.logs.forEach(auditEveryday)
  return entries.map(({ label, note, corpus: key, candidate, legacy, review = {}, reference }) => {
    const set = frozen[key]
    const files = { before: key + '-before', after: candidate }
    const version = revision(files.after)
    assert.match(version, /^[0-9a-f]{40}$/)
    assert.equal(revision(files.before), base)
    const previous = record(legacy)
    assert.equal(version, revision(legacy))
    const after = scoreLegacy(original, previous, pairedAudio, old.version)
    previous.logs.forEach(auditEveryday)
    const observations = {}
    for (const tag of ['before', 'after']) {
      assert.equal(revision(files[tag]), revision(files[tag] + '-typed'))
      const voice = record(files[tag])
      const text = record(files[tag] + '-typed')
      assert.equal(voice.version, old.version)
      assert.equal(text.version, old.version)
      // Apply the same negative-only review to recordings and typed inputs.
      // Retain the specific manual explanation where one was published.
      function exclusions(raw, tag) {
        const rejected = Object.fromEntries(
          raw.logs.flatMap((log, i) => {
            const issue = evidenceIssue(set.goals[i], log)
            return issue ? [[log.id, issue]] : []
          })
        )
        return { ...rejected, ...review[tag], ...set.collisions }
      }
      const measured = score(set, voice, { exclude: exclusions(voice, tag) })
      const typed = score(set, text, { speech: false, exclude: exclusions(text, tag + 'Typed') })
      // Also execute the terminal source independently. A preserved picture
      // of a passing result must not conceal a broken exported program.
      for (const [i, g] of set.goals.entries()) {
        for (const [stats, run] of [
          [measured, voice],
          [typed, text],
        ]) {
          if (stats.rows[i].lag == null) continue
          assert.equal(
            misplacedTime(run.logs[i]),
            null,
            key + ' ' + tag + ' ' + g.id + ' review time role'
          )
          const proof = check(g, run.logs[i].source)
          assert.ok(proof.passed, key + ' ' + tag + ' ' + g.id + ' export: ' + proof.reason)
        }
      }
      const onlyVoice = measured.rows.filter(
        (row, i) => row.lag != null && typed.rows[i].lag == null
      ).length
      const onlyTyped = typed.rows.filter(
        (row, i) => row.lag != null && measured.rows[i].lag == null
      ).length
      observations[tag] = { voice, measured, typed, onlyVoice, onlyTyped, text }
    }
    const { before: a, after: b } = observations
    paired(a.voice, b.voice)
    const rows = set.goals.map((g, i) => {
      const point = (s) => {
        const row = s.typed.rows[i]
        const voice = details(s.voice.logs[i], s.measured.rows[i], row.lag != null)
        const { source, steps, readings, error, review } = details(s.text.logs[i], row)
        return { ...voice, written: { source, steps, readings, error, review } }
      }
      return {
        id: g.id,
        request: g.request,
        group: g.group,
        meaning: g.meaning,
        speaker: g.speaker,
        before: point(a),
        after: point(b),
      }
    })
    const comparison = reference ? structures(record(reference), b.voice, b.measured) : null
    const met = b.measured.met && after.all.timely >= 15
    const summary = { before: before.all.timely, after: after.all.timely }
    const viewer = { label, note, rows, revision: version, chrome: old.version, legacy: summary }
    return { key, candidate, viewer, met, legacy: after, comparison, ...observations }
  })
}

export function viewerStudies() {
  return trials().map((t) => t.viewer)
}

function retests(runs) {
  const followups = runs.filter((r) => r.candidate === r.key + '-v5')
  if (!followups.length) return []
  assert.equal(followups.length, 4)
  assert.equal(new Set(followups.map((r) => r.key)).size, 4)
  assert.equal(new Set(followups.map((r) => r.viewer.revision)).size, 1)
  const rows = followups.flatMap((run) => {
    const first = runs.find((r) => r.candidate === run.key + '-after')
    paired(first.after.voice, run.after.voice)
    const current = run.viewer.rows
    return [
      ['250ms', (p) => p.lag != null && p.lag <= 250],
      ['2초', (p) => p.lag != null && p.lag <= 2000],
      ['글', (p) => p.typed],
    ].map(([metric, pass]) => {
      const before = first.viewer.rows.filter((r) => pass(r.after))
      const after = current.filter((r) => pass(r.after))
      const lost = before.filter((r) => !after.some((v) => v.id === r.id))
      const gained = after.filter((r) => !before.some((v) => v.id === r.id))
      return [
        first.viewer.label,
        metric,
        before.length,
        after.length,
        gained.length,
        lost.length,
        lost.map((r) => r.id).join(', ') || '—',
      ]
    })
  })
  return [
    '## 최초 실행과 공개 후 재시험의 차이',
    '각 묶음의 첫 후보와 [같은 수정판](RETEST.md)을 비교했다. 음성은 같은 녹음을 다시 들려줬다. 인식 결과와 실행 부하도 달라질 수 있다. 이 표는 요청을 본 뒤의 개선과 퇴행을 추적한다. 처음 보는 질문에 대한 성공률은 각 묶음의 최초 실행을 참고한다.',
    table(
      [
        '처음 실행한 묶음',
        '기준',
        '최초 통과',
        '재시험 통과',
        '새로 통과',
        '통과 취소',
        '최초에만 통과한 요청',
      ],
      rows
    ),
  ]
}

export function markdown(runs) {
  const output = [
    '# 말끝에서 앱까지',
    '한국어 합성 음성으로 실시간 브라우저 조작을 검사했다. 평가마다 40건이고 기존 16건은 별도 지표다. 앞 구간의 성공도 뒤 구간의 성공에 포함했다. 최종 성공은 시간 제한이 없다. 음수는 말을 마치기 전이다.',
    ...retests(runs),
  ]
  for (const { viewer, before, after, met, comparison } of runs) {
    output.push('## ' + viewer.label + ' · `' + viewer.revision.slice(0, 7) + '`')
    if (viewer.note) output.push(viewer.note)
    const overall = ([tag, r]) => {
      const m = r.measured.all
      const lag = r.measured.rows.flatMap((x) => (x.lag == null ? [] : [x.lag]))
      const costs = r.voice.logs.flatMap((x) => x.dispatch ?? [])
      return [
        tag,
        lag.filter((t) => t <= 0).length + '/40',
        m.fast + '/40',
        m.usable + '/40',
        m.eventual + '/40',
        r.typed.all.eventual + '/40',
        m.rejected,
        signed(median(lag)),
        signed(q(lag, 0.95)),
        q(costs, 0.95)?.toFixed(1) ?? '—',
      ]
    }
    output.push(
      table(
        [
          '판본',
          '말끝까지',
          '250ms 이내',
          '2초 이내',
          '최종 성공',
          '글로 입력',
          '검토 제외',
          '성공 중앙값',
          '성공 p95',
          '갱신 p95',
        ],
        [
          ['기준판', before],
          ['개선판', after],
        ].map(overall)
      )
    )
    output.push(
      '시간 단위는 ms다. 성공 시간은 통과한 요청만, 갱신 비용은 인식 이벤트마다 동기적으로 실행한 처리만 포함한다. 검토 제외 건수는 자동으로 통과한 음성 사례 중 의미 검토나 문장 중복으로 탈락한 수다.'
    )
    const finals = viewer.rows.flatMap((r) => (r.after.finalLag == null ? [] : [r.after.finalLag]))
    const window = viewer.rows.filter(
      (r) => r.after.lag != null && r.after.finalLag != null && r.after.lag < r.after.finalLag
    )
    output.push(
      table(
        ['말끝 기준', '개선판에서 조작 성공', '최종 인식 도착 · 성공 여부와 무관'],
        [
          [0, '말끝까지'],
          [250, '250ms 이내'],
          [2000, '2초 이내'],
        ].map(([ms, label]) => [
          label,
          viewer.rows.filter((r) => r.after.lag != null && r.after.lag <= ms).length,
          finals.filter((n) => n <= ms).length,
        ])
      )
    )
    output.push(
      '최종 인식을 기다리는 경우의 시간 하한을 보기 위해 인식 도착 수를 함께 적었다. 개선판이 받은 최종 전사 ' +
        finals.length +
        '건의 도착 중앙값은 ' +
        signed(median(finals)) +
        'ms다. 최종 인식 전에 조작을 마치고 그 결과를 유지한 요청은 ' +
        window.length +
        '건이다. 같은 기록에서 읽은 두 시각이며 별도 실행에서 대기 방식을 바꿔 잰 값은 아니다.'
    )
    output.push(
      '기존 16건은 기준판 ' +
        viewer.legacy.before +
        '건, 개선판 ' +
        viewer.legacy.after +
        '건이 말끝 250ms 안에 통과했다. 세 가지 음성 목표를 ' +
        (met ? '모두 달성했다.' : '모두 충족하지는 못했다.')
    )
    output.push(
      table(
        ['분야', '건수', '기준판 250ms', '개선판 250ms', '개선판 2초', '최종 성공', '글로 입력'],
        Object.entries(groups).map(([g, name]) => {
          const r = after.measured.groups[g]
          return [
            name,
            r.total,
            before.measured.groups[g].fast,
            r.fast,
            r.usable,
            r.eventual,
            after.typed.groups[g].eventual,
          ]
        })
      )
    )
    output.push(
      table(
        ['같은 음성 조건', '양쪽 성공', '개선판만 성공', '기준판만 성공', '양쪽 실패'],
        [0, 250, 2000, Infinity].map((limit) => {
          const counts = [0, 0, 0, 0]
          const onTime = (value) => value != null && value <= limit
          for (const { before: a, after: b } of viewer.rows)
            counts[(onTime(a.lag) ? 0 : 1) + (onTime(b.lag) ? 0 : 2)]++
          return [
            limit === 0 ? '말끝까지' : limit === Infinity ? '시간 제한 없음' : limit + 'ms 이내',
            ...counts,
          ]
        })
      )
    )
    const losses = after.voice.logs.filter((x) => x.lost > 0)
    output.push(
      '개선판에서 한 번 성공한 조작이 인식 수정 중 사라진 요청은 ' +
        losses.length +
        '건이다. 이 경우 사라진 조작은 인정하지 않고 다시 성공한 시점만 썼다. ' +
        '개선판에서 글로만 성공한 요청은 ' +
        after.onlyTyped +
        '건, 음성으로만 성공한 요청은 ' +
        after.onlyVoice +
        '건이다.'
    )
    // Each 2 s miss belongs to exactly one group. A text-only success
    // need not mean the speech recognizer was the sole source of error.
    const missed = viewer.rows.filter((r) => r.after.lag == null || r.after.lag > 2000)
    const buckets = [
      ['기한 뒤 음성 성공', (r) => r.lag != null],
      ['음성 실패 · 글로 성공', (r) => r.lag == null && r.typed],
      ['음성 · 글 모두 실패', (r) => r.lag == null && !r.typed],
    ].map(([name, select]) => {
      const ids = missed.filter((r) => select(r.after)).map((r) => r.id)
      return [name, ids.length, ids.join(', ') || '—']
    })
    assert.equal(
      buckets.reduce((total, r) => total + r[1], 0),
      40 - after.measured.all.usable
    )
    output.push(
      table(['개선판 2초 안에 실패한 요청', '건수', '요청 번호'], buckets),
      '글로 성공한 표본도 음성에서는 인식, 중간 앱을 고르는 과정, 입력 보존 중 하나 이상에서 차이가 생길 수 있다. 중복 제외는 양쪽 모두 실패에 포함한다.'
    )
    if (comparison)
      output.push(
        '개발 문장에서 생성한 프로그램 구조는 ' +
          comparison.known +
          '가지였다. 성공한 음성 요청에 나타난 ' +
          comparison.distinct +
          '가지 구조 중 ' +
          comparison.novel +
          '가지가 개발 문장에 없었다. 해당 요청은 ' +
          comparison.unseen.length +
          '건이다. 이름과 숫자 대부분을 지우고 연산과 순서를 비교한 구문상 차이다.'
      )
    output.push(
      table(
        ['요청', '분야', '기준판 ms', '개선판 ms', '최종 전사 ms', '합성 음성 원문'],
        viewer.rows.map((r) => [
          r.id,
          groups[r.group],
          signed(r.before.lag),
          signed(r.after.lag),
          signed(r.after.finalLag),
          r.request,
        ])
      )
    )
    const rejects = viewer.rows.flatMap((r) =>
      ['before', 'after'].flatMap((k) =>
        r[k].review
          ? ['- ' + r.id + ' ' + (k === 'before' ? '기준판' : '개선판') + ' · ' + r[k].review]
          : []
      )
    )
    if (rejects.length) output.push('### 음성 결과의 의미 검토', rejects.join('\n'))
    const typedExclusions = [
      ['기준판', before],
      ['개선판', after],
    ].flatMap(([name, study]) =>
      study.typed.rows
        .filter((row) => row.rejected)
        .map((row) => '- ' + row.id + ' ' + name + ' · ' + row.rejected)
    )
    if (typedExclusions.length)
      output.push('### 텍스트 결과의 의미 검토', typedExclusions.join('\n'))
  }
  return output.join('\n\n') + '\n'
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const folder = process.argv.find((a) => a.startsWith('--directory='))?.slice(12)
  const runs = trials(folder)
  const body = markdown(runs)
  process.stdout.write(body)
  if (!folder && process.argv.includes('--check'))
    assert.equal(body, read(join(home, 'RESULTS.md')))
  // A missed scientific target is an observation. CI checks the evidence.
  if (process.argv.includes('--require-goal') && !runs.every((r) => r.met)) process.exitCode = 1
}
