import { createRenderer, el } from '../../public/widgets.js'
const $ = (id) => document.getElementById(id)
const { rows, total, targets } = JSON.parse($('data').textContent)
const names = { standard: '기본 인식', drafts: '초안 인식', typed: '글 입력', example: '정답 예시' }
const arms = ['standard', 'drafts']
const labels = {
  context: '상황 설명',
  measurement: '수치 조건',
  multiple: '여러 조건',
  implicit: '생략된 항목',
}
const ops = { list: '목록', count: '건수', sum: '합계', min: '최솟값', max: '최댓값', mean: '평균' }
const reasons = {
  controls: '기록장 없음',
  target: '결과 항목 오류',
  conditions: '조건 오류',
  operation: '집계 오류',
  defaults: '초깃값 오류',
  'other app': '다른 화면',
  'no response': '응답 없음',
  'DOM action': '동작 오류',
  'actual program': '규칙 불일치',
}
const clock = (t) =>
  t == null ? '미통과' : (t > 0 ? '+' : '') + Math.round(t).toLocaleString('ko-KR') + 'ms'
const condition = (q) => q.where.map((c) => c.column + ' ' + c.cmp + ' ' + c.value).join(' · ')
const number = (r) => r.id.split('-')[1]
const fallback = (reason) => reasons[reason] ?? '미통과'
const groups = [
  ['모든 요청', () => true],
  ['말끝에서 차이', (r) => r.standard.usable[0] !== r.drafts.usable[0]],
  ['250ms 초안만 통과', (r) => r.drafts.usable[1] && !r.standard.usable[1]],
  ['250ms 기본만 통과', (r) => !r.drafts.usable[1] && r.standard.usable[1]],
  ['글만 성공', (r) => !r.typed.reason && arms.every((k) => r[k].reason)],
  ['세 방식 모두 실패', (r) => r.typed.reason && arms.every((k) => r[k].reason)],
  ...Object.entries(labels).map(([key, label]) => [label, (r) => r.stratum === key]),
]
  .map(([label, test]) => [label, rows.filter(test)])
  .filter(([, rs]) => rs.length)
$('lead').textContent =
  '말끝에 바로 쓸 수 있던 앱은 기본 ' +
  total.standard[0] +
  '개, 초안 ' +
  total.drafts[0] +
  '개였습니다.'
for (const k of arms) {
  const tr = el('tr'),
    th = el('th', '', names[k])
  th.scope = 'row'
  tr.append(th, ...total[k].map((n) => el('td', '', String(n))))
  $('counts').append(tr)
}
const { wins, losses } = total.paired[1]
$('difference').textContent =
  '말끝 250ms 뒤 초안만 통과한 요청 ' +
  wins +
  '개 · 기본만 통과한 요청 ' +
  losses +
  '개. 글로 입력하면 ' +
  total.typed +
  '개가 통과했습니다. ' +
  (Object.values(targets).every(Boolean)
    ? '네 가지 목표를 달성했습니다.'
    : '네 가지 목표 중 ' + Object.values(targets).filter(Boolean).length + '가지를 달성했습니다.')
const options = (name, entries) =>
  $(name).replaceChildren(...entries.map(([value, title]) => new Option(title, value)))
options(
  'group',
  groups.map(([label, rs], i) => [i, label + ' (' + rs.length + ')'])
)
const range = $('cursor')
const stops = [...document.querySelectorAll('[data-at]')]
let row, animation, renderer
const lastTime = () => Number(range.max)
const position = (x) => (x === 'end' ? lastTime() : Number(x))
const latest = (frames, t) => frames.findLast((frame) => frame.at <= t)
let shown = {}
function paintFrame(k, t) {
  const r = row[k],
    frame = latest(r.frames, t),
    good = r.stable !== null && t >= r.stable
  const key = JSON.stringify([frame?.at, good])
  if (shown[k] === key) return
  shown[k] = key
  const flag = good
    ? '통과 유지'
    : !frame
      ? '아직 관찰 전'
      : frame.reason
        ? fallback(frame.reason)
        : '일시 일치'
  const top = el('div', 'cap')
  top.append(
    el('h3', '', names[k]),
    el('span', 'flag ' + (good ? 'ok' : frame ? 'miss' : ''), flag)
  )
  const reading = el('p', 'heard', frame?.text || '아직 인식된 문장이 없습니다.')
  const state = el('div', 'captured')
  const fields = frame?.fields.filter(([k]) => k)
  const inputs = fields
    ?.map(([name, value]) => {
      const label = name.replaceAll('_', ' ')
      return /^입력 /.test(label) || value === null || value === ''
        ? label
        : label + ' ' + String(value)
    })
    .join(' · ')
  state.append(
    el('strong', '', frame?.title || '기록장 없음'),
    el('p', '', inputs || '표시된 입력 항목 없음')
  )
  const when = r.stable === null ? '최종 ' + fallback(r.reason) : '지속 통과 ' + clock(r.stable)
  const stamp = el('p', 'usable', when + (frame ? ' · 관찰 ' + clock(frame.at) : ''))
  $(k).replaceChildren(top, reading, state, stamp)
}
function setTime(t) {
  range.value = String(t)
  t = Number(range.value)
  const stamp = t === lastTime() ? '최종' : t === 0 ? '말끝' : clock(t)
  range.setAttribute('aria-valuetext', stamp)
  $('stamp').textContent = stamp
  for (const button of stops)
    button.setAttribute('aria-pressed', String(t === position(button.dataset.at)))
  for (const k of arms) paintFrame(k, t)
}
function pause() {
  cancelAnimationFrame(animation)
  animation = undefined
  $('play').textContent = '흐름 재생'
}
function toggle() {
  if (animation !== undefined) return pause()
  $('play').textContent = '일시 정지'
  const start = performance.now()
  const base = Number(range.value) >= 0 ? Number(range.min) : Number(range.value)
  const update = (now) => {
    const value = base + Math.max(0, now - start)
    setTime(value)
    if (value >= lastTime()) pause()
    else animation = requestAnimationFrame(update)
  }
  animation = requestAnimationFrame(update)
}
function sandbox() {
  const choice = $('app').value
  const code = choice === 'example' ? row.example : row[choice].source
  $('code').textContent = code
  renderer?.destroy()
  renderer = createRenderer($('book'), { language: 'ko' })
  renderer.render([{ type: 'program', source: code }])
}
function open() {
  pause()
  shown = {}
  row = rows.find((r) => r.id === $('pick').value)
  $('meta').textContent =
    number(row) +
    ' / ' +
    rows.length +
    '　' +
    labels[row.stratum] +
    ' · 합성 음성 ' +
    row.speaker +
    ' · ' +
    (row.standard.duration / 1000).toFixed(1) +
    '초'
  $('speech').textContent = '“' + row.request + '”'
  const { op, target } = row.query
  $('reference').textContent =
    '채점 기준　' + condition(row.query) + ' → ' + (target ? target + ' ' : '') + ops[op]
  range.min = String(-row.standard.duration)
  range.max = String(
    Math.max(2400, Math.ceil(Math.max(...arms.map((k) => row[k].frames.at(-1)?.at ?? 0))) + 100)
  )
  const pct = -Number(range.min) / (Number(range.max) - Number(range.min))
  document.querySelector('.boundary').style.left =
    'calc(' + 100 * pct + '% + ' + (8 - 16 * pct) + 'px)'
  setTime(0)
  const t = row.typed
  $('typed').textContent =
    '글 입력은 ' +
    (t.reason ? fallback(t.reason) : t.passed + '개 동작 검사 통과') +
    ' · 두 번째 화면 갱신까지 ' +
    t.elapsed +
    'ms'
  options(
    'app',
    [...arms, 'typed', 'example']
      .filter((k) => k === 'example' || !row[k].reason)
      .map((k) => [k, names[k] + (k === 'example' ? ' · 채점용' : ' · 실제 통과')])
  )
  $('sample').textContent =
    (op === 'count'
      ? '검색 조건에 맞는 기록을 두 번 남긴 뒤'
      : '‘' +
        target +
        '’에 서로 다른 ' +
        (op === 'list' ? '이름' : '숫자') +
        ' 두 개를 기록한 뒤') +
    ' 검색 조건을 바꿔 보세요. 원본을 눌러 수정하거나 삭제할 수 있습니다.'
  sandbox()
}
function reset(initial = false) {
  const rs = groups[Number($('group').value)][1]
  options(
    'pick',
    rs.map((r) => [r.id, number(r) + '　' + r.request])
  )
  if (initial) {
    const r = rs.find((x) => x.drafts.usable[0] && !x.standard.usable[0])
    if (r) $('pick').value = r.id
  }
  for (const id of ['back', 'next']) $(id).disabled = rs.length === 1
  open()
}
const move = (delta) => {
  const pick = $('pick')
  pick.selectedIndex = (pick.selectedIndex + delta + pick.length) % pick.length
  open()
}
$('back').onclick = () => move(-1)
$('next').onclick = () => move(1)
$('group').onchange = () => reset()
$('pick').onchange = open
$('app').onchange = sandbox
for (const button of stops)
  button.onclick = () => {
    pause()
    setTime(position(button.dataset.at))
  }
range.oninput = () => {
  pause()
  setTime(range.value)
}
$('play').onclick = toggle
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
reset(true)
