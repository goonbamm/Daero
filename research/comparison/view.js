import { names, tasksKo, modelStats, renderStats } from './stats.js'
import { distribution } from '../goals/statistics.js'

const $ = (id) => document.getElementById(id)
const data = JSON.parse($('data').textContent)
const { runs, pilot, environment, speech: allSpeech } = data
const arms = Object.keys(names)
let mode = 'model'
const text = (id, value) => {
  $(id).textContent = value
}
function node(tag, title) {
  const el = document.createElement(tag)
  if (title !== undefined) el.textContent = title
  return el
}
function tag(title, pass) {
  const t = node('span', title)
  t.className = 'tag ' + (pass ? 'good' : 'bad')
  return t
}
const ratio = (n, total) => n + ' / ' + total
const sec = (n) => (n == null ? '—' : (n / 1000).toFixed(2) + '초')
const ms = (n) => (n == null ? '—' : n.toFixed(1) + 'ms')
const timing = (value, max, format) => ({ value, max, format })
const percent = (n) => Math.min(100, Math.max(0, n)) + '%'
function table(id, head, rows) {
  const t = node('table')
  t.setAttribute('aria-label', $(id === 'summary' ? 'title' : 'detail').textContent)
  const top = t.createTHead().insertRow()
  for (const name of head) {
    const th = node('th', name)
    th.scope = 'col'
    top.append(th)
  }
  const body = t.createTBody()
  for (const row of rows) {
    const tr = body.insertRow()
    row.forEach((v, i) => {
      const el = node(i ? 'td' : 'th')
      if (!i) el.scope = 'row'
      el.dataset.label = head[i]
      if (v instanceof Node) el.append(v)
      else if (v?.format) {
        el.textContent = v.format(v.value)
        el.className = 'track'
        el.style.setProperty('--w', percent(v.max ? (100 * v.value) / v.max : 0))
      } else el.textContent = v ?? '—'
      tr.append(el)
    })
  }
  $(id).replaceChildren(t)
}
function source(title, description, raw) {
  const block = node('details')
  block.append(node('summary', title), node('p', description), node('pre', raw))
  $('files').append(block)
}
function model() {
  const key = $('policy').value
  const byArm = arms.map((arm) => modelStats(runs.filter((r) => r.arm === arm)))
  const largest = Math.max(...byArm.map((v) => v.done.p50))
  text('title', '같은 4B 모델로 형식 바꾸기')
  text(
    'explain',
    '입력 두 칸과 결과 한 칸을 지정하고 한국어 계산 목표 4개를 형식마다 한 번씩 생성했습니다. 지시문을 미리 처리한 뒤 시간을 쟀습니다. 중앙값에 실패도 포함했습니다.'
  )
  table(
    'summary',
    ['형식', '검사 통과', '첫 출력 중앙값', '완료 중앙값', '출력 토큰 중앙값'],
    byArm.map((v, i) => [
      names[arms[i]],
      ratio(v[key], v.n),
      sec(v.first.p50),
      timing(v.done.p50, largest, sec),
      v.tokens.p50,
    ])
  )
  text(
    'note',
    key === 'passed'
      ? '처음 정한 기준으로, 요청에 나온 순서대로 값을 넣습니다. 필드 라벨과 계산이 모두 맞아야 합니다. 위에서 입력 순서를 바꿔 보세요.'
      : key === 'byLabel'
        ? '사후 검사입니다. 라벨이 정확히 반대 순서로 배치된 경우에는 입력값도 뒤집어 새 화면에서 다시 검사했습니다.'
        : '추가 검사입니다. 라벨을 반영한 뒤 두 초기값이 1이고 각 입력을 단독으로 변경해도 결과가 맞는지 확인했습니다.'
  )
  text('detail', '생성 결과 대조')
  const goal = pilot.goals.find((g) => g.id === $('prompt').value)
  text('question', '“' + goal.text + '”')
  const examples = arms.map((a) => runs.find((r) => r.arm === a && r.goal === goal.id))
  const attempt = (r) => (key !== 'passed' && r.swapped ? r.swapped : r)
  const readings = (a) => a?.map((v) => (v == null ? '—' : Number(v.toFixed(4)))).join(' · ') ?? '—'
  table(
    'table',
    ['형식', '실제 입력 순서', '출력값 네 개', '생성 완료', '판정'],
    examples.map((r) => [
      names[r.arm],
      r.labels?.slice(0, 2).join(' → '),
      readings(attempt(r).readings),
      sec(r.done),
      tag(r[key] ? '통과' : '실패', r[key]),
    ])
  )
  text(
    'legend',
    '입력 쌍은 ' +
      pilot.vectors.map((v) => '(' + v.join(', ') + ')').join(', ') +
      '입니다. 정답은 ' +
      readings(goal.expected) +
      '입니다. 아래에서 출력 원문을 확인하세요.'
  )
  for (const r of examples) {
    const o = attempt(r)
    source(
      names[r.arm] + ' · ' + r.retokenized + '토큰',
      (o.error === 'Outside the calculator subset'
        ? '이 실험에서 허용한 계산기 구조를 벗어나 실행 전에 제외했습니다. 실패로 집계했습니다.'
        : o.error) ||
        '결과 항목 ‘' + o.labels[2] + '’. 입력 하나씩 바꾼 값은 ' + readings(o.singles) + '입니다.',
      r.raw
    )
  }
}
function render() {
  const group = data[$('start').value]
  const task = $('fixture').value
  const selected = group.rows.filter((r) => task === 'all' || task === r.task)
  const stats = arms.map((a) => renderStats(selected.filter((r) => r.arm === a)))
  const max = Math.max(...stats.map((x) => x.stable.p50))
  text('title', '완성 명세에서 첫 조작까지')
  text(
    'explain',
    '같은 브라우저에서 직접 작성한 명세를 반복 실행했습니다. 라이브러리 다운로드, 모델 생성과 음성 인식은 제외했습니다. 시간은 세 단계 모두 성공한 시도의 수치입니다.'
  )
  table(
    'summary',
    ['구현', '동작 통과', 'DOM 중앙값', '첫 조작 유지 중앙값', '유지 p95', '250ms 내 유지'],
    stats.map((s, i) => [
      names[arms[i]],
      ratio(s.passed, s.n),
      ms(s.ready.p50),
      timing(s.stable.p50, max, ms),
      ms(s.stable.p95),
      ratio(s.before, s.n),
    ])
  )
  text(
    'note',
    '유지 시간은 첫 결과가 두 프레임 뒤에도 남았는지 확인하기까지 걸린 시간입니다. 이름은 입력 후 한 프레임 뒤에 등록합니다. 즉시 입력은 자동화된 부하 시험입니다.'
  )
  const arm = $('arm').value
  text('detail', '동작별 검사')
  text('question', names[arm] + ' · ' + group.meta.rounds + '회씩 반복')
  const all = group.rows.filter((r) => r.arm === arm)
  table(
    'table',
    ['동작', '통과', '첫 결과 중앙값', '유지 중앙값', '유지 p95', '실패'],
    Object.entries(tasksKo).map(([id, name]) => {
      const v = renderStats(all.filter((r) => r.task === id))
      return [
        name,
        ratio(v.passed, v.n),
        ms(v.first.p50),
        ms(v.stable.p50),
        ms(v.stable.p95),
        v.n - v.passed,
      ]
    })
  )
  text(
    'legend',
    'DOM은 입력과 초기 결과가 검사 조건을 만족한 시점입니다. 실제로 화면이 그려진 시점과 다를 수 있습니다. 아래 명세에는 호스트의 구현 코드가 빠져 있습니다.'
  )
  for (const c of group.meta.cells.filter((c) => c.arm === arm)) {
    const errors = all.filter((row) => row.task === c.task && row.error)
    source(
      tasksKo[c.task] + ' · ' + c.tokens + '토큰',
      c.bytes + '바이트 · o200k_base 기준' + (errors.length ? ' · 첫 실패 ' + errors[0].error : ''),
      c.source
    )
  }
}
function voice() {
  const limit = Number($('deadline').value)
  const cohort = $('cohort').value
  const speech = allSpeech.filter((row) => cohort === 'all' || cohort === row.cohort)
  text('title', 'Daero 생활 목표 ' + speech.length + '건')
  text(
    'explain',
    '이전 실험에서 같은 목표를 글과 합성 음성으로 한 번씩 입력한 기록입니다. 나머지 세 도구의 음성 성능은 측정하지 않았습니다.'
  )
  const series = [
    ['spoken', '음성 · 말끝'],
    ['typed', '글 · 제출'],
  ]
  table(
    'summary',
    ['입력 기준', '기한 내 성공', '최종 성공', '성공 중앙값', '성공 p95'],
    series.map(([key, name]) => {
      const values = speech.map((r) => r[key]).filter(Number.isFinite)
      const v = distribution(values),
        count = values.filter((value) => value <= limit).length
      return [
        name,
        timing(count, speech.length, (v) => ratio(v, speech.length)),
        ratio(v.n, speech.length),
        ms(v.p50),
        ms(v.p95),
      ]
    })
  )
  text(
    'note',
    '기한이나 요청 유형을 바꾸면 성공 건수가 다시 집계됩니다. 음수는 말이 끝나기 전입니다. 계산 응용에 속한 공구 구매 사례는 숫자만 맞아 실패로 집계했습니다.'
  )
  text('detail', '목적별 확인 시점')
  text('question', '조작한 결과가 마지막까지 유지된 경우에만 시간을 표시합니다.')
  table(
    'table',
    ['요청', '음성', '글', '음성 기준 판정'],
    speech.map((r) => [
      r.request,
      ms(r.spoken),
      ms(r.typed),
      tag(
        r.mismatch
          ? '의미 오류'
          : r.spoken == null
            ? '실패'
            : r.spoken <= limit
              ? '기한 내'
              : '늦음',
        r.spoken != null && r.spoken <= limit
      ),
    ])
  )
  text(
    'legend',
    '실제 사람의 억양, 잡음과 원격 서버 지연은 시험하지 않았습니다. 표본이 작아 성공 건의 p95는 각 조건의 최댓값입니다. 성공이 없으면 시간을 표시하지 않습니다.'
  )
}
function update() {
  for (const [id, scope] of Object.entries({
    criterion: 'model',
    goal: 'model',
    wait: 'runtime',
    task: 'runtime',
    tool: 'runtime',
    budget: 'speech',
    cohortFilter: 'speech',
  }))
    $(id).hidden = mode !== scope
  for (const b of document.querySelectorAll('nav button'))
    b.setAttribute('aria-pressed', String(mode === b.dataset.mode))
  $('files').replaceChildren()
  if (mode === 'model') model()
  else if (mode === 'runtime') render()
  else voice()
  text(
    'env',
    mode === 'speech'
      ? 'Daero · 한국어 합성 음성 4종 · 이전 이름인 Genlet으로 측정'
      : environment.cpu +
          ' · Chromium ' +
          environment.browser +
          (mode === 'model' ? ' · Qwen3 4B Instruct 2507 · CPU 실험' : ' · 브라우저 단독 실험')
  )
}
for (const [i, g] of pilot.goals.entries())
  $('prompt').add(
    new Option(['우편요금', '공연장 잔여석', '카누 평균 속도', '사진 테두리'][i], g.id)
  )
for (const arm of arms) $('arm').add(new Option(names[arm], arm))
for (const b of document.querySelectorAll('nav button'))
  b.onclick = () => {
    mode = b.dataset.mode
    update()
  }
for (const s of document.querySelectorAll('select')) s.onchange = update
text('license', data.license)
update()
