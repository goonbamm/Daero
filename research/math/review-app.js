import { pairedView } from './paired-app.js'
import { reduce } from './tree.js'
const $ = (id) => document.getElementById(id)
const { rows, total, qualified, voiceCount, pairs } = JSON.parse($('results').textContent)
const compared = new Set([...pairs.fresh, ...pairs.replay].map((r) => r.id))
const filter = $('filter'),
  pick = $('case'),
  time = $('time')
const types = {
  'Arithmetic calculation': '산술',
  Correspondence: '대응 관계',
  Geometry: '도형',
  Comparison: '비교',
  Possibility: '경우의 수',
}
const features = {
  all: () => true,
  new: (r) => !r.seen,
  silent: (r) => !r.cue,
  voice: (r) => !!r.voice,
  numbers: (r) => r.voice?.reason === 'quantities',
  miss: (r) => !r.learned,
  extra: (r) => r.rank > 1,
  win: (r) => !r.nearest && r.learned,
  loss: (r) => r.nearest && !r.learned,
  spokenMiss: (r) => r.voice && r.learned && r.voice.ready === null,
  spokenWin: (r) => r.voice && !r.learned && r.voice.ready !== null,
}
const symbol = { '+': '+', '-': '−', '*': '×', '/': '÷' }
const scale = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 })
function format(v) {
  if (!Number.isFinite(v)) return '—'
  return v !== 0 && Math.abs(v) < 1e-8 ? v.toExponential(4) : scale.format(v)
}
function evaluate(program, values) {
  if (!program) return ['—', '식 없음']
  const [answer, expression] = reduce(
    program,
    (i) => [values[i], values[i] < 0 ? '(' + format(values[i]) + ')' : format(values[i])],
    (op, [a, x], [b, y]) => {
      const value =
        op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : b === 0 ? NaN : a / b
      return [value, '(' + x + ' ' + symbol[op] + ' ' + y + ')']
    }
  )
  return [format(answer), expression.slice(1, -1)]
}
const median = (items) => [...items].sort((a, b) => a - b)[Math.ceil(items.length / 2) - 1]
let records, active, fields
function redraw() {
  const values = fields.map((f) => f.valueAsNumber)
  for (const f of fields) f.style.width = Math.max(5, Math.min(14, f.value.length + 2)) + 'ch'
  const valid = values.every((v) => Number.isFinite(v) && Math.abs(v) <= 99999999)
  const show = (prefix, p) => {
    const [n, expr] = evaluate(p, values)
    $(prefix + '-number').textContent = valid ? n : '—'
    $(prefix + '-expression').textContent = valid ? expr : '입력값 확인'
  }
  show('ref', active.program)
  show('near', active.found)
  show('pred', active.options[0])
  $('additional').replaceChildren()
  if (!valid) {
    $('additional').textContent = '모든 수량에 절댓값 99,999,999 이하의 값을 입력하세요.'
    return
  }
  for (const [i, p] of active.options.slice(1).entries()) {
    const line = document.createElement('div')
    const [value, expression] = evaluate(p, values)
    line.textContent =
      '후보 ' +
      (i + 2) +
      ' · ' +
      expression +
      ' = ' +
      value +
      (active.rank === i + 2 ? ' · 정답 식과 일치' : '')
    $('additional').append(line)
  }
  if (active.options.length <= 1) $('additional').textContent = '다른 후보가 없습니다.'
}
function navigate(delta) {
  pick.selectedIndex = (pick.selectedIndex + delta + records.length) % records.length
  select()
}
function speak() {
  const at = Number(time.value),
    v = active.voice
  if (!v) return
  const frame = v.frames.findLast((f) => f[0] <= at)
  const delta = Math.round((at - v.end) * 10) / 10
  $('when').textContent = (delta > 0 ? '+' : '') + delta + ' ms'
  time.setAttribute('aria-valuetext', $('when').textContent)
  $('speech-text').textContent = frame?.[1] || '아직 인식한 문장이 없습니다.'
  $('speech-data').textContent = frame?.[2]?.length
    ? '수량 ' + frame[2].join(', ') + ' · 결과 ' + frame[3]
    : '계산기가 아직 없습니다.'
}
function select() {
  const i = pick.selectedIndex
  active = records[i]
  $('position').textContent = i + 1 + ' / ' + records.length
  $('group-label').textContent =
    (types[active.category] ?? active.category) +
    ' · ' +
    (active.seen ? '학습에 있던 구조' : '학습에 없던 구조')
  const body = $('sentence')
  body.replaceChildren()
  fields = []
  for (const [k, section] of active.request.split(/[0-9]+/g).entries()) {
    if (k) {
      const f = document.createElement('input')
      f.type = 'number'
      f.step = 'any'
      f.inputMode = 'decimal'
      f.setAttribute('aria-label', k + '번째 수량')
      f.value = active.values[k - 1]
      f.oninput = redraw
      body.append(f)
      fields.push(f)
    }
    body.append(section)
  }
  for (const [key, state] of [
    ['near', active.nearest],
    ['pred', active.learned],
  ]) {
    $(key + '-mark').textContent = state ? '통과' : '실패'
    $(key + '-mark').toggleAttribute('data-miss', !state)
  }
  const message =
    active.rank === 1
      ? '모델의 첫 식이 모든 편집을 통과했습니다.'
      : active.rank
        ? '첫 결과는 틀렸고 후보 ' + active.rank + '의 식이 맞았습니다.'
        : '모델의 세 후보에서 정답과 같은 식을 찾지 못했습니다.'
  $('explain').textContent = message
  $('screen').textContent =
    '브라우저 화면 확인까지 ' +
    active.screen +
    ' ms · ' +
    (active.edits ? '입력 ' + active.edits + '회 변경 확인' : '화면 검사 실패')
  $('more').open = false
  $('compare-voice').hidden = !compared.has(active.id)
  $('voice').hidden = !active.voice
  if (active.voice) {
    const v = active.voice
    time.max = Math.max(2000 + v.end, v.frames.at(-1)?.[0] ?? 0)
    time.value = time.max
    $('v-state').textContent =
      v.ready !== null
        ? '안정적으로 동작한 시점 ' + (v.ready > 0 ? '+' : '') + v.ready + ' ms'
        : v.reason === 'quantities'
          ? '수량 불일치'
          : v.reason === 'formula'
            ? '계산식 불일치'
            : '동작 실패'
    $('v-state').toggleAttribute('data-miss', v.ready === null)
    speak()
  }
  redraw()
}
function refresh() {
  records = rows.filter(features[filter.value])
  for (const key of ['legacy', 'nearest', 'learned']) {
    $(key + '-score').textContent = records.filter((r) => r[key]).length + ' / ' + records.length
    $(key + '-time').textContent =
      '중앙 ' + median(records.flatMap((r) => r.ms[key])).toFixed(2) + ' ms'
  }
  const voices = records.flatMap((r) => (r.voice ? [r.voice] : []))
  const by = (ms) => voices.filter((v) => v.ready !== null && v.ready <= ms).length
  $('voice-summary').hidden = !voices.length
  $('voice-summary').textContent =
    '합성 음성 ' +
    voices.length +
    '건 중 말끝까지 ' +
    by(0) +
    '건 · +250ms까지 ' +
    by(250) +
    '건 · +2초까지 ' +
    by(2000) +
    '건 통과'
  pick.replaceChildren(...records.map((r) => new Option('#' + r.id, r.id)))
  select()
}
$('sample-note').textContent =
  'DMath 평가 문장 ' +
  total +
  '개 중 수량 2~6개를 각각 한 번 쓰는 ' +
  qualified +
  '개가 조건에 맞았습니다. 중복을 제외한 ' +
  rows.length +
  '개가 대조 대상이고 음성은 ' +
  voiceCount +
  '개입니다.'
for (const o of filter.options) {
  const n = rows.filter(features[o.value]).length
  o.textContent += ' · ' + n
  o.disabled = n === 0
}
$('help-open').onclick = () => $('method').showModal()
filter.onchange = refresh
pick.onchange = select
$('next').onclick = () => navigate(1)
$('prev').onclick = () => navigate(-1)
$('restore').onclick = () => {
  fields.forEach((f, i) => (f.value = active.values[i]))
  redraw()
}
time.oninput = speak
for (const [id, offset] of [
  ['end', 0],
  ['soon', 250],
  ['late', 2000],
  ['final', null],
])
  $(id).onclick = () => {
    time.value = offset === null ? time.max : active.voice.end + offset
    speak()
  }
pairedView({
  rows,
  pairs,
  evaluate,
  openText(id) {
    filter.value = 'all'
    refresh()
    pick.value = id
    select()
  },
  activeText: () => active.id,
})
refresh()
