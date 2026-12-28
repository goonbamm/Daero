import { replay, preview, exportSpec, downloadApp } from './play.js'
// Evidence is plain text. Two explicit controls can invoke the local interpreter.
const data = JSON.parse(document.querySelector('#data').textContent)
const $ = (id) => document.getElementById(id)
let ko = true
let limit = 30
let other = 'openui'
let group = 'all'
let selected = data.goals[0].id
const language = (k, e) => (ko ? k : e)
const arms = ['genlet', 'openui', 'jsonRender', 'a2ui', 'outline']
const direct = ['flow', 'natural403']
const names = {
  genlet: 'Daero program',
  openui: 'OpenUI Lang',
  jsonRender: 'json-render',
  a2ui: 'A2UI · Lit',
  outline: 'Daero outline',
  compact: 'Daero compact',
  flow: 'Flow',
  natural403: 'Flow · 403',
}
const ids = new Map(data.goals.map((g) => [g.id, g]))
const index = new Map(data.rows.map((r) => [r.id + '-' + r.arm, r]))
const lookup = (id, arm) => index.get(id + '-' + arm)
const categories = () => ({
  all: language('모든 연산', 'All operations'),
  different: language('한쪽만 성공', 'Only one passed'),
  add: language('덧셈', 'Addition'),
  sub: language('뺄셈', 'Subtraction'),
  mul: language('곱셈', 'Multiplication'),
  div: language('나눗셈', 'Division'),
  two: language('연산 2번', 'Two operations'),
  many: language('연산 3~4번', '3–4 operations'),
})
const reasons = () => ({
  pass: language('통과', 'Pass'),
  labels: language('명칭', 'Labels'),
  order: language('입력 순서', 'Input order'),
  inputs: language('입력 명칭', 'Input labels'),
  output: language('결과 명칭', 'Output label'),
  initial: language('초기 상태', 'Initial state'),
  first: language('첫 변경', 'First edit'),
  arithmetic: language('후속 계산', 'Later edits'),
  generation: language('생성 미완료', 'Incomplete'),
  gate: language('허용 문법 밖', 'Outside grammar'),
  browser: language('실행 오류', 'Browser error'),
  shape: language('다른 앱 유형', 'Wrong app type'),
  declined: language('직접 생성 거절', 'Declined'),
  interruption: language('중단됨', 'Interrupted'),
})
const different = (g) => ['win', 'loss'].includes(state(g.id))
const goals = () =>
  data.goals.filter((g) =>
    group === 'different' ? different(g) : group === 'all' || g.category === group
  )
const times = [1, 10, 30, 60, null]
const sec = (value) => (value == null ? '—' : (value / 1000).toFixed(2) + language('초', ' s'))
const text = (id, value) => {
  $(id).textContent = value
}
const number = (v) => (Number.isFinite(v) ? String(+v.toPrecision(7)) : '—')
const fmt = (xs) => xs?.map(number).join(' · ') || '—'
const range = (value) => (value == null ? language('최종', 'Final') : value + language('초', ' s'))
function el(tag, value, cls) {
  const dom = document.createElement(tag)
  if (value != null) dom.textContent = value
  if (cls) dom.className = cls
  return dom
}
function options(target, groups, current) {
  const opts = Object.entries(groups).map(([value, title]) => new Option(title, value))
  $(target).replaceChildren(...opts)
  $(target).value = current
}
const done = (s) => (limit == null ? s.final : s.within[String(limit)])
const passed = (r) => r?.score.passed && (limit == null || r.actionMs <= limit * 1000)
function bars() {
  const root = $('chart')
  const header = el('div', null, 'chart-row')
  header.append(
    el('span', language('출력 형식', 'Format')),
    el('span', '', 'bars-head'),
    el('span', limit ? language('시간 내', 'In time') : language('통과', 'Pass')),
    el('span', limit ? language('최종', 'Final') : language('실패', 'Failed')),
    el('span', language('생성 p50', 'Gen. p50'))
  )
  root.replaceChildren(header)
  for (const arm of arms) {
    const stats = data.qwen.arms[arm],
      row = el('div', null, 'chart-row')
    row.dataset.arm = arm
    const track = el('div', null, 'track')
    track.setAttribute('aria-hidden', 'true')
    for (const [key, n] of [
      ['on-time', done(stats)],
      ['late', stats.final - done(stats)],
    ]) {
      const segment = el('span', null, 'segment ' + key)
      segment.style.width = (100 * n) / stats.n + '%'
      track.append(segment)
    }
    row.append(
      el('span', names[arm], arm === 'genlet' ? 'main' : 'strong'),
      track,
      el('span', done(stats) + ' / ' + stats.n, 'strong result'),
      el('span', (limit ? stats.final : stats.n - stats.final) + ' / ' + stats.n),
      el('span', sec(stats.doneMs.p50))
    )
    root.append(row)
  }
  const descriptions = [
    ['on-time', limit ? language('시간 내 성공', 'On time') : language('최종 성공', 'Passed')],
    ['late', language('시간 초과 후 성공', 'Passed later')],
    ['', language('실패', 'Failed')],
  ]
  $('legend').replaceChildren(
    ...descriptions
      .filter(([k]) => limit || k !== 'late')
      .map(([cls, s]) => {
        const label = el('span')
        label.append(el('i', null, cls), s)
        return label
      })
  )
  for (const [i, b] of [...$('limits').children].entries())
    b.setAttribute('aria-pressed', String(times[i] === limit))
}
function state(id) {
  const a = passed(lookup(id, 'genlet')),
    b = passed(lookup(id, other))
  return a && b ? 'both' : a ? 'win' : b ? 'loss' : 'neither'
}
function pairLabels() {
  return {
    win: ['D', language('Daero만', 'Daero only')],
    loss: ['R', names[other] + language('만', ' only')],
    both: ['✓', language('양쪽 성공', 'Both passed')],
    neither: ['–', language('양쪽 실패', 'Neither passed')],
  }
}
function labelAudit(id, study) {
  const visible = !!study?.newlyAdmitted
  $(id).hidden = !visible
  if (!visible) return
  const { additionalPasses, finalWithQuotedLabels, total } = study
  text(
    id,
    language(
      '명칭에 단위 기호와 문장부호를 허용하면 OpenUI는 ' +
        additionalPasses.length +
        '개가 더 통과해 최종 ' +
        finalWithQuotedLabels +
        '/' +
        total +
        '입니다. 이 답들은 원래 조작 시간이 없어 시간별 점수에 넣지 않았습니다.',
      'Allowing units and punctuation in OpenUI labels gave ' +
        additionalPasses.length +
        ' extra passes, ' +
        finalWithQuotedLabels +
        '/' +
        total +
        ' in total. Their original edit times are unknown. Timed counts stay as recorded.'
    )
  )
}
function counts() {
  const labels = pairLabels()
  const entries = Object.entries(labels).map(([key, [symbol, desc]]) => {
    const n = data.goals.filter((g) => state(g.id) === key).length
    const item = el('div', symbol + '  ' + desc, 'stat ' + key)
    item.append(el('strong', n))
    return item
  })
  $('pair-counts').replaceChildren(...entries)
  labelAudit('pair-gate', data.labels)
  const n = data.goals.length
  text(
    'pair-rule',
    language(
      '전체 ' + n + '건 · ' + range(limit) + ' 기준입니다. 아래 필터는 문항 목록에만 적용됩니다.',
      n + ' matched goals · ' + range(limit) + '. The filter below changes the grid only.'
    )
  )
  const pair = data.qwen.pairs[other]
  const p = pair.holmP < 0.001 ? '< 0.001' : '= ' + pair.holmP.toFixed(3)
  const gap = pair.within30.gap
  const value = (gap > 0 ? '+' : '') + gap
  const note = pair.supported
    ? language('사전 기준 충족', 'Pre-specified criteria met')
    : language('우위 판정 보류', 'No superiority claim')
  text(
    'pair-test',
    language(
      '30초 안에 성공한 건수의 차이(Daero − ' +
        names[other] +
        ')는 ' +
        value +
        '건입니다. Holm 보정 p ' +
        p +
        ' · ' +
        note,
      'At 30 s, Daero minus ' + names[other] + ' is ' + value + ' cases. Holm p ' + p + ' · ' + note
    )
  )
}
function matrix() {
  const option = $('group').querySelector('option[value="different"]')
  option.disabled = !data.goals.some(different)
  if (option.disabled && group === 'different') {
    group = 'all'
    $('group').value = group
  }
  const reset = !goals().some((g) => g.id === selected)
  if (reset) selected = goals()[0].id
  const labels = pairLabels()
  const title = categories()
  const items = goals().map((g) => {
    const s = state(g.id)
    const [symbol, desc] = labels[s]
    const b = el('button', null, s)
    b.type = 'button'
    b.dataset.id = g.id
    b.append(el('span', symbol), el('span', g.id))
    b.title = g.text
    b.setAttribute('aria-label', g.id + ' · ' + title[g.category] + ' · ' + desc + ' · ' + g.text)
    b.onclick = () => {
      selected = g.id
      details()
    }
    return b
  })
  $('matrix').replaceChildren(...items)
  if (reset) details()
}
function mark() {
  for (const b of $('matrix').children)
    b.setAttribute('aria-pressed', String(selected === b.dataset.id))
}
function entry(g, arm) {
  const r = lookup(g.id, arm)
  const item = el('details', null, 'entry')
  const summary = el('summary')
  const activation = r?.score.passed ? sec(r.actionMs) : '—'
  const ok = r?.score.passed
  summary.append(
    el('span', names[arm]),
    el(
      'span',
      r ? reasons()[r.score.reason] : language('기록 없음', 'Missing'),
      ok ? 'status good' : 'status bad'
    ),
    el('span', activation, 'elapsed')
  )
  item.append(summary)
  if (!r) return item
  const list = el('dl')
  const add = (title, v) => list.append(el('dt', title), el('dd', v))
  add(language('표시 명칭', 'Labels'), r.row.labels?.join(' · ') || '—')
  if (!direct.includes(arm)) {
    add(
      language('첫 텍스트 / 생성 완료', 'First text / done'),
      sec(r.firstMs) + ' / ' + sec(r.doneMs)
    )
    add(language('다시 센 토큰', 'Retokenized'), r.retokenized)
  }
  add(
    language('초깃값 → 표시값', 'Defaults → result'),
    fmt(r.row.initial) + ' → ' + number(r.row.initialResult)
  )
  add(language('첫 변경 직후 / 유지', 'First edit / retained'), fmt(r.row.first))
  add(language('네 번의 결과', 'Four readings'), fmt(r.row.readings))
  add(language('마지막 값 유지', 'Retained value'), number(r.row.retained))
  add(language('한 칸씩 변경', 'Single edits'), fmt(r.row.singles))
  if (r.score.byLabel && !ok)
    add(
      language('라벨 기준 재검사', 'By label'),
      language('같은 출력에서 입력 순서를 바꾸면 통과', 'Pass when inputs follow labels')
    )
  if (r.row.error) add(language('오류', 'Error'), r.row.error)
  const votes = data.reviews[arm]?.[g.id]
  if (votes) {
    const key = {
      Y: language('적절', 'Yes'),
      N: language('부적절', 'No'),
      U: language('보류', 'Unsure'),
    }
    add(
      language('명칭만 본 AI 두 명', 'Two AI label reviews'),
      [...votes].map((x) => key[x]).join(' · ')
    )
  }
  const audit = arm === 'openui' && data.labels?.observations.find((x) => x.id === g.id)
  if (audit) {
    add(
      language('표시 문자 추가 허용 시', 'With extra label symbols'),
      reasons()[audit.score.reason]
    )
    add(language('재실행 결과', 'Replay values'), fmt(audit.row.readings))
  }
  item.append(list, el('pre', r.raw || language('생성된 명세 없음', 'No generated spec')))
  return item
}
function details() {
  mark()
  const g = ids.get(selected)
  text('prompt-id', g.id)
  text('question-type', categories()[g.category] + '  /  ' + g.family)
  text('prompt', g.text)
  const f = g.firstEdit
  $('answer').replaceChildren(
    el('code', g.formula),
    el(
      'span',
      'a = ' + g.inputs[0] + ' · b = ' + g.inputs[1] + ' → ' + g.output + ' (' + g.units[2] + ')'
    )
  )
  const key = el('details', null, 'entry')
  key.append(el('summary', language('정답과 검사 입력', 'Reference values')))
  const values = el('dl')
  values.append(
    el('dt', '(1, 1)'),
    el('dd', number(g.initial)),
    el('dt', f.index === 0 ? '(9, 1)' : '(1, 4)'),
    el('dd', number(f.expected))
  )
  for (const [i, vec] of [
    [9, 4],
    [12, 9],
    [12, 5],
    [18, 8],
    [12, 8],
    [12, 5],
  ].entries()) {
    values.append(
      el('dt', '(' + vec.join(', ') + ')'),
      el('dd', number([...g.expected, ...g.expectedSingles][i]))
    )
  }
  key.append(values)
  $('inspector').replaceChildren(key, ...[...arms, ...direct].map((arm) => entry(g, arm)))
  const available = ['genlet', 'outline'].filter((a) => lookup(g.id, a)?.score.passed)
  $('try-block').hidden = !available.length
  const last = $('try-mode').value
  options(
    'try-mode',
    Object.fromEntries(available.map((a) => [a, names[a]])),
    available.includes(last) ? last : available[0]
  )
  $('try-mode').disabled = available.length < 2
  tryApp()
}
function tryApp() {
  const mode = $('try-mode').value
  replay($('try-host'), mode ? lookup(selected, mode) : null)
  configureSave('try', !mode)
}
function configureSave(prefix, disabled) {
  const id = prefix + '-save'
  const button = $(id)
  button.disabled = disabled
  text(id, language('계산기 HTML 저장', 'Save calculator as HTML'))
  text(
    id + '-note',
    disabled
      ? language(
          '정상 예시를 선택하거나 식을 수정하세요.',
          'Select a passing example or edit the expression.'
        )
      : language(
          '계산기만 저장합니다. 입력값은 1로 시작합니다.',
          'Saves only this calculator. Inputs start at 1.'
        )
  )
  button.onclick = async () => {
    try {
      await downloadApp($(prefix + '-host'))
    } catch {
      text(id + '-note', language('파일을 만들지 못했습니다.', 'Could not create the file.'))
    }
  }
}
function showCode() {
  text('source-code', exportSpec($('compact-line').value, $('emit').value))
}
function compactPreview() {
  const field = $('compact-line')
  const sample = data.transfer?.goals.find((g) => g.id === $('compact-case').value)
  text('example-question', sample?.text ?? '')
  const failed = !!sample && sample.reason !== 'pass'
  $('example-note').classList.toggle('wrong', failed)
  if (sample) {
    text(
      'example-note',
      language('정답 식 ', 'Reference ') +
        sample.key +
        ' · ' +
        (failed
          ? language('실패 원인 ', 'Failed on ') + reasons()[sample.reason]
          : language('전체 검사 통과', 'All checks passed')) +
        language(' · 편집하면 내 예시로 바뀝니다.', ' · Edits switch to a custom example.')
    )
  } else text('example-note', '')
  const interrupted = sample && sample.finish !== 'stop'
  const ok = preview($('compact-host'), interrupted ? '' : field.value)
  configureSave('compact', !ok || failed)
  field.setAttribute('aria-invalid', String(!ok))
  text(
    'compact-message',
    ok
      ? ''
      : language(
          '입력 이름과 결과 이름, 수식을 | 로 구분해 주세요. 식은 a부터 입력 수만큼 변수를 모두 사용하고 각 값이 1일 때 계산할 수 있어야 합니다.',
          'Separate names, result and formula with |. Use all input letters starting at a. The formula must be finite when each input is 1.'
        )
  )
  showCode()
}
function followup() {
  const study = data.transfer
  if (!study) return
  $('followup').hidden = false
  const active = $('compact-case').value
  text('followup-title', language('추가 실험 · 입력 세 칸', 'Follow-up · Three inputs'))
  text(
    'followup-info',
    language(
      '새 요청 24개를 네 형식으로 한 번씩 생성했습니다. 15초 통과 수는 참고 지표입니다. 목표는 Daero program 대비 최종 통과 수를 유지하면서 생성 시간 중앙값을 20% 이상 줄이는 것입니다.',
      'Four formats, 24 new goals, one attempt each. The 15 s counts are exploratory. The target is a 20% lower median generation time than Daero program with at least as many final passes.'
    ) +
      ' ' +
      (study.met
        ? language('목표를 달성했습니다.', 'Target met.')
        : language('목표에 미달했습니다.', 'Target missed.'))
  )
  const card = (values, primary = false) => {
    const row = el('div', null, 'chart-row')
    row.append(...values.map((s) => el('span', s, primary ? 'main' : '')))
    return row
  }
  const title = card([
    language('형식', 'Format'),
    language('15초 내', 'By 15 s'),
    language('최종', 'Final'),
    language('생성 p50', 'Gen. p50'),
  ])
  $('followup-rows').replaceChildren(
    title,
    ...['genlet', 'openui', 'outline', 'compact'].map((k) => {
      const r = study.stats[k]
      return card(
        [names[k], r.within['15'] + ' / 24', r.final + ' / 24', sec(r.doneMs.p50)],
        k === 'compact'
      )
    })
  )
  const ports = study.portable
  const results = Object.entries(ports.passed).map(
    ([a, ids]) => names[a] + ' ' + ids.length + '/24'
  )
  text(
    'ports',
    language(
      '이식성 · compact 원문 24개 중 ' +
        ports.compiled.length +
        '개가 컴파일됐습니다. 같은 원문을 각 실행기용으로 변환해 조작한 결과입니다. ',
      'Portability · ' +
        ports.compiled.length +
        ' of 24 compact answers compiled. We converted the same replies and checked each renderer separately. '
    ) + results.join(' · ')
  )
  labelAudit('three-gate', study.labels)
  text('example-title', language('모델이 만든 compact 답 보기', 'Explore compact replies'))
  const opts = { '': language('직접 입력', 'Custom input') }
  for (const g of study.goals)
    opts[g.id] =
      g.id + ' · ' + (g.reason === 'pass' ? language('통과', 'Pass') : language('실패', 'Fail'))
  options('compact-case', opts, active)
}
function smallTable() {
  const table = $('small')
  const header = el('div', null, 'chart-row')
  header.append(
    ...[
      language('모델', 'Model'),
      language('1초 내', 'By 1 s'),
      language('최종', 'Final'),
      language('계산만', 'Numeric'),
      language('거절', 'Declined'),
    ].map((t) => el('span', t))
  )
  table.replaceChildren(header)
  for (const arm of direct) {
    const s = data.small.arms[arm]
    const row = el('div', null, 'chart-row')
    row.append(
      el('span', names[arm], 'strong'),
      ...[s.within['1'], s.final, s.numerical, s.reason.declined ?? 0].map((n) =>
        el('span', n + ' / ' + s.n)
      )
    )
    table.append(row)
  }
}
function step(change) {
  const list = goals()
  const current = list.findIndex((g) => g.id === selected)
  selected = list[(current + change + list.length) % list.length].id
  details()
}
function update() {
  bars()
  counts()
  matrix()
  mark()
}
function render() {
  document.documentElement.lang = ko ? 'ko' : 'en'
  document.title = 'Daero · ' + language('계산 앱 비교', 'Calculator benchmark')
  text('lab', language('성능 실험', 'Benchmarks'))
  text('lab-link', language('한 줄 계산기 ↓', 'Calculator lab ↓'))
  text('language', ko ? 'English' : '한국어')
  $('language').lang = ko ? 'en' : 'ko'
  text(
    'eyebrow',
    'Qwen3-4B  /  CPU  ·  ' + data.goals.length + language('개 한국어 요청', ' Korean goals')
  )
  text(
    'headline',
    language('계산 앱은 몇 초 만에 쓸 수 있을까?', 'How soon does the calculator work?')
  )
  text(
    'intro',
    language(
      '같은 요청으로 두 입력값에 따라 결과가 바뀌는 계산기를 만들었습니다. 브라우저에서 직접 값을 바꿔 보고, 마지막 검사까지 맞은 앱만 성공으로 셌습니다.',
      'One local model generated two-input calculators in five formats. We changed values in Chromium. Only apps that passed every check count.'
    )
  )
  text('timing', language('시간 안에 작동한 앱', 'Apps working within budget'))
  const limits = $('limits')
  limits.setAttribute('aria-label', language('시간 제한', 'Time budget'))
  limits.replaceChildren(
    ...times.map((value) => {
      const b = el('button', range(value))
      b.type = 'button'
      b.onclick = () => {
        limit = value
        update()
      }
      return b
    })
  )
  text(
    'timing-rule',
    language(
      '요청을 보낸 뒤 첫 입력 변경이 올바르게 반영되고 두 프레임 더 유지될 때까지 측정했습니다.',
      'Timing runs from the request to the first correct edit remaining visible for two more animation frames.'
    )
  )
  text(
    'speed-note',
    language(
      '생성 p50은 실패도 포함한 모델 출력 완료 시간의 중앙값입니다. 모델 적재와 고정 지시문의 준비·복원 시간은 제외했습니다.',
      'Generation p50 is median completion time including failures. Model loading, fixed prompt preparation and prefix restoration are excluded.'
    )
  )
  text('pair-title', language('같은 요청에서 나란히 보기', 'Head-to-head on identical goals'))
  text('versus', 'Daero program  / ')
  options(
    'competitor',
    { openui: names.openui, jsonRender: names.jsonRender, a2ui: names.a2ui },
    other
  )
  text('grid-title', language('문항별 판정', 'Individual goals'))
  text('try-title', language('직접 값 바꿔 보기', 'Try an edit'))
  text(
    'try-caption',
    language(
      '모든 검사를 통과한 Daero 답을 그대로 실행합니다. 저장된 결과를 사용하므로 모델 대기 시간은 없습니다.',
      'Try a Daero answer that passed every check. This replays a saved answer without model generation.'
    )
  )
  options('group', categories(), group)
  $('group').setAttribute('aria-label', language('문항 필터', 'Filter goals'))
  $('matrix').setAttribute('aria-label', language('검토할 문항 선택', 'Select a goal to inspect'))
  text(
    'cell-hint',
    language(
      '문항을 선택하면 아래에서 실제 출력과 입력별 결과를 볼 수 있습니다. A와 B는 서로 다른 AI 작성자입니다.',
      'Choose a cell to inspect the answer and actual results. A and B identify two independent AI authors.'
    )
  )
  text(
    'inspect-note',
    language(
      '최종 판정과 성공한 앱의 첫 조작 시간입니다. 행을 열면 원문을 확인할 수 있습니다.',
      'Final verdict and time to first edit on passes. Expand any row for the raw output.'
    )
  )
  $('previous').setAttribute('aria-label', language('이전 문항', 'Previous goal'))
  $('next').setAttribute('aria-label', language('다음 문항', 'Next goal'))
  text('direct', language('별도 실험 · 228K 전용 모델', 'Separate run · 228K predictors'))
  text(
    'small-rule',
    language(
      '공개 Flow와 한국어 표현을 추가 학습한 시드 403 모델이 요청을 직접 처리했습니다. 일반 설계기를 호출하지 않았습니다.',
      'Published Flow and the Korean wording variant (seed 403) received only the request. No planner fallback.'
    )
  )
  text(
    'small-note',
    language(
      '‘계산만’ 열은 네 입력 쌍의 결과와 값 유지, 개별 편집을 검사합니다. 명칭·초깃값·첫 변경은 제외합니다. 모델과 출력 어휘가 달라 위 형식 비교와 분리했습니다.',
      'Numeric checks the four input pairs, retention and individual edits, ignoring labels, defaults and the first change. Model and vocabulary differ from the format comparison.'
    )
  )
  text('method-title', language('측정 방법과 한계', 'Protocol and limitations'))
  text(
    'compact-title',
    language('실험실 · 한 줄로 계산기 만들기', 'Lab · Build a calculator in one line')
  )
  text(
    'compact-note',
    language(
      '별도 실험용 Daero compact 변환기입니다. 입력칸 1~6개와 결과에 이름을 붙이고 a부터 순서대로 입력을 참조하세요. 아래 화면은 Daero에서 실행됩니다. 다른 형식은 변환된 코드로 확인할 수 있습니다. 모델을 호출하지 않습니다.',
      'Edit the separate Daero compact format. Name 1–6 fields and one result. Refer to the inputs in order from a to f. Daero runs the preview. Choose a target to inspect the converted code. No model call.'
    )
  )
  text(
    'compact-label',
    language(
      '입력 이름들 | 결과 이름 | 사칙연산 식',
      'Input names | Result name | Arithmetic expression'
    )
  )
  text('sample', language('예시 복원', 'Restore example'))
  text('emit-label', language('변환된 명세', 'Converted specification'))
  const h = data.header
  const info = [
    language(
      '연산 유형 6개를 두 AI 작성자가 독립 출제했습니다. 같은 식이 여러 문장에 쓰였고 수식군은 20개입니다. 점수를 보고 질문이나 예시를 바꾸지 않았습니다.',
      'Two AI authors provided goals in six categories. Expressions recur across prompts, forming 20 formula groups. Neither examples nor tasks changed after scoring.'
    ),
    language(
      '초깃값은 두 칸 모두 1이며 입력 순서와 이름, 출력 이름, 계산 결과를 검사합니다. 표시값의 절대 허용 오차는 0.001입니다. 형식별로 예제 하나와 응답 기회 한 번을 줬습니다.',
      'Two initial values of 1, input labels in order, output label, and correct values within 0.001 absolute tolerance are required. One example and one attempt per format.'
    ),
    language(
      '형식마다 320토큰과 240초 제한을 적용합니다. 실행기는 안전한 선언형 부분집합만 허용합니다. 허용 문법 밖의 응답은 실패이며 해당 프레임워크가 처리할 수 있는 문법은 더 넓을 수 있습니다.',
      'One answer gets 320 tokens and 240 seconds. A safety gate accepts a subset of each language. A rejection here need not imply that the framework itself would reject the response.'
    ),
    language(
      '주 비교는 Daero program과 세 외부 형식입니다. 우위 기준은 30초 내 5건 이상 앞서고 최종 정답 수가 상대 이상이며, 수식군별 평균도 높고 세 비교의 Holm 보정 p가 0.05 미만인 경우입니다.',
      'Daero program is primary. We require at least five more passes by 30 s, at least as many final passes, a positive macro gap across formula groups and Holm-adjusted p < 0.05 for the three external comparisons.'
    ),
    language(
      '고정 명칭 검사는 동의어를 놓치거나 모호한 명칭을 허용할 수 있습니다. 수치 검사를 모두 통과한 답의 명칭은 두 AI 평가자에게 따로 보여 주었습니다. 형식과 속도, 점수는 가렸고 주 판정은 바꾸지 않았습니다.',
      'The fixed name checks can miss synonyms or accept vague labels. For answers passing all numeric checks, two AI reviewers separately rated the labels without seeing formats, times or scores. Their votes did not affect the benchmark.'
    ),
    language(
      '같은 수식이 반복돼 독립 표본이라는 검정의 가정은 약합니다. 형식 순서를 순환했지만 Daero가 OpenUI보다 먼저 실행된 경우가 38건입니다. 진행 시간 추정에 쓰인 묶음 타이머가 초기화됐으나 별도 시계로 잰 240개 응답은 모두 기록됐습니다.',
      'Repeated formulas weaken the independence assumption. Rotation put Daero ahead of OpenUI in the schedule 38 times. A batch timer reset affected scheduling estimates. Separate clocks recorded all 240 attempts.'
    ),
    language(
      '한국어 계산 요청과 이 버전의 연결 방식에 한정한 결과입니다. 음성 처리와 모든 종류의 앱, 각 제품의 전체 성능은 측정하지 않았습니다.',
      'Findings apply to these Korean calculator tasks and integrations. We did not benchmark voice input, general app building or the products as a whole.'
    ),
    h.environment.cpu +
      ' · Chromium ' +
      h.environment.browser +
      ' · Qwen3-4B-Instruct-2507 Q4_K_M · 2 CPU threads · llama-cpp-python ' +
      h.version,
    language('모델 적재 ', 'Model load ') +
      sec(h.load) +
      ' · ' +
      language('지시문 준비 합계 ', 'Total prefix setup ') +
      sec(h.setup),
    'SHA-256 · ' + data.qwen.lock,
  ]
  $('method-text').replaceChildren(...info.map((line) => el('p', line)))
  text(
    'further',
    language('GitHub에서 원자료와 재현 방법 보기 ↗', 'Raw data and reproduction on GitHub ↗')
  )
  update()
  details()
  smallTable()
  followup()
  compactPreview()
}
$('try-mode').onchange = tryApp
$('compact-case').onchange = () => {
  const sample = data.transfer.goals.find((g) => g.id === $('compact-case').value)
  $('compact-line').value = sample?.raw ?? $('compact-line').defaultValue
  compactPreview()
}
$('compact-line').oninput = () => {
  $('compact-case').value = ''
  compactPreview()
}
$('emit').onchange = showCode
$('sample').onclick = () => {
  $('compact-case').value = ''
  $('compact-line').value = $('compact-line').defaultValue
  compactPreview()
}
$('competitor').onchange = (e) => {
  other = e.target.value
  counts()
  matrix()
  mark()
}
$('group').onchange = (e) => {
  group = e.target.value
  selected = goals()[0].id
  matrix()
  details()
}
$('language').onclick = () => {
  const fields = (id) => [...($(id).shadowRoot?.querySelectorAll('input') ?? [])]
  const inputs = ['try-host', 'compact-host'].map((id) => [
    id,
    fields(id).map((input) => input.value),
  ])
  const expanded = [...$('inspector').querySelectorAll('details')].map((el) => el.open)
  ko = !ko
  render()
  for (const [id, values] of inputs) {
    const next = fields(id)
    if (next.length !== values.length) continue
    for (const [i, control] of next.entries()) {
      if (control.value === values[i]) continue
      control.value = values[i]
      control.dispatchEvent(new Event('input', { bubbles: true }))
    }
  }
  $('inspector')
    .querySelectorAll('details')
    .forEach((el, i) => (el.open = expanded[i]))
}
$('previous').onclick = () => step(-1)
$('next').onclick = () => step(1)
render()
