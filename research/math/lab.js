import { createMachine } from '../../public/program.js'
import { portable, downloadHTML } from '../../public/portable.js'
import { unpack } from './codec.js'
import { generate } from './infer.js'
import { reduce } from './tree.js'
import { quantities } from './features.js'
import { transcript } from './speech.js'
import sample from './sample.json'

const $ = (id) => document.getElementById(id)
const weights = unpack(Uint8Array.from(atob(DAERO_WEIGHTS), (s) => s.charCodeAt(0)))
const prompt = $('prompt')
const samples = [
  [
    '컵 포장',
    '공방에서 한 상자에 컵을 8개씩 넣어 6상자 포장했어요. 그중 5개가 깨졌다면 온전한 컵은 몇 개일까요?',
  ],
  ['간식 나누기', '모임에서 사과 24개를 6명이 똑같이 나누면 한 명이 몇 개씩 먹을 수 있을까요?'],
  [
    '꽃 개수 비교',
    '정원에 해바라기가 12송이, 장미가 7송이 있어요. 해바라기가 장미보다 몇 송이 더 많을까요?',
  ],
  ['자리 수', '책상 하나에 3명씩 앉을 수 있어. 책상이 8개라면 몇 명이 앉을 수 있을까?'],
]
const symbol = { '+': '+', '-': '−', '*': '×', '/': '÷' }
const display = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 })
const show = (v) =>
  !Number.isFinite(v) ? '—' : v !== 0 && Math.abs(v) < 1e-8 ? v.toExponential(4) : display.format(v)
const label = (i) => '수_' + (i + 1)
const el = (tag, cls = '', text = '') => {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  node.textContent = text
  return node
}
const makeButton = (value, name, action) => {
  const b = el('button', '', value)
  b.setAttribute('aria-label', name)
  b.type = 'button'
  b.onclick = action
  return b
}
let app = null,
  active = 0,
  session = null
const inputs = []
const edited = new Map()
const fieldValues = () => inputs.map((input) => input.valueAsNumber)
const current = () => app?.options[active]

function redraw() {
  if (!app) return
  const values = fieldValues()
  for (const [i, node] of [...$('fields').querySelectorAll('.context b')].entries())
    node.textContent = show(values[i])
  const valid = inputs.every(
    (input) => Number.isFinite(input.valueAsNumber) && input.validity.valid
  )
  const answers = app.machines.map((machine) => {
    if (!valid) return null
    try {
      for (const [i, x] of values.entries()) if (!machine.set(label(i), x)) return null
      return machine.view.at(-1).value
    } catch {
      return null
    }
  })
  const expr = (program) =>
    reduce(
      program,
      (i) => (values[i] < 0 ? '(' + show(values[i]) + ')' : show(values[i])),
      (op, a, b) => '(' + a + ' ' + symbol[op] + ' ' + b + ')'
    ).slice(1, -1)
  const answer = answers[active]
  $('answer').textContent = show(answer)
  $('answer').toggleAttribute('data-long', $('answer').textContent.length > 9)
  $('reason').textContent = !valid
    ? '입력값을 확인하세요.'
    : answer === '—'
      ? '0으로 나눌 수 없어요.'
      : !Number.isFinite(answer)
        ? '계산 범위를 벗어났어요.'
        : ''
  $('expression').textContent = expr(current().program)
  $('source').textContent = current().source
  const steps = []
  reduce(
    current().program,
    (i) => values[i],
    (op, a, b) => {
      const result =
        op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : b === 0 ? NaN : a / b
      const step = el('li')
      step.append(
        el('span', 'badge', steps.length + 1),
        el('span', '', show(a) + ' ' + symbol[op] + ' ' + show(b) + ' = ' + show(result))
      )
      steps.push(step)
      return result
    }
  )
  $('steps').replaceChildren(...steps)
  $('steps').hidden = steps.length < 2 || !Number.isFinite(answer)
  for (const [k, btn] of [...$('options').children].entries()) {
    btn.setAttribute('aria-pressed', String(k === active))
    btn.replaceChildren(el('span', '', expr(app.options[k].program)), el('b', '', show(answers[k])))
  }
  $('reset').disabled = !edited.size
}

function describe(context, i) {
  const left = app.segments[i]
    .trimEnd()
    .split(/[\s,.?!]/)
    .at(-1)
    .slice(-6)
  const [word, after] = app.segments[i + 1].trimStart().split(/[\s,.?!]+/)
  const right = word.slice(0, 8)
  const lead = after && /^(?:그중|중|넣어|담아|묶어|그리고|또|이후|다시)$/.test(left)
  context.replaceChildren(
    left && !lead ? left + ' ' : '',
    el('b', '', app.values[i]),
    right + (lead ? ' ' + after.slice(0, 6) : '')
  )
}
function fields() {
  const boxes = []
  inputs.length = 0
  for (const [i, x] of app.values.entries()) {
    const item = el('div', 'field')
    const name = el('label')
    const context = el('span', 'context')
    describe(context, i)
    name.append(el('span', 'badge', i + 1), context)
    const field = el('input')
    name.htmlFor = field.id = 'value-' + i
    field.type = 'number'
    field.step = 'any'
    field.inputMode = 'decimal'
    field.min = '-99999999'
    field.max = '99999999'
    field.value = edited.get(i) ?? x
    field.oninput = () => {
      if (field.valueAsNumber === x) edited.delete(i)
      else edited.set(i, field.value)
      redraw()
    }
    inputs.push(field)
    const bump = (step) => {
      const value = field.valueAsNumber
      field.value = Number.isFinite(value)
        ? Math.min(99999999, Math.max(-99999999, Number((value + step).toFixed(8))))
        : x
      field.oninput()
    }
    const buttons = el('div', 'stepper')
    buttons.append(
      makeButton('−', '수 ' + (i + 1) + ' 줄이기', () => bump(-1)),
      field,
      makeButton('+', '수 ' + (i + 1) + ' 늘리기', () => bump(1))
    )
    item.append(name, buttons)
    boxes.push(item)
  }
  $('fields').replaceChildren(...boxes)
}

function resize() {
  prompt.style.height = 'auto'
  prompt.style.height = prompt.scrollHeight + 'px'
}
window.addEventListener('resize', resize)
function design(text, continuing = false) {
  if (!continuing) edited.clear()
  const started = performance.now()
  const spelled = !/[0-9]/.test(text) && /[가-힣]/.test(text)
  const next = generate(weights, spelled ? transcript(text) : text)
  if (next) next.machines = next.options.map(({ source }) => createMachine(source))
  const elapsed = performance.now() - started
  for (const [i] of edited) if (next?.values[i] !== app?.values[i]) edited.delete(i)
  const unchanged =
    next &&
    app &&
    continuing &&
    next.values.length === app.values.length &&
    next.values.every((x, i) => x === app.values[i])
  const reuse = unchanged ? next.options.findIndex((o) => o.source === current().source) : -1
  // Follow the highest-scoring live interpretation until a person interacts.
  active = unchanged && (edited.size || app.chosen) && reuse >= 0 ? reuse : 0
  if (next) next.chosen = Boolean(unchanged && app.chosen && reuse >= 0)
  app = next
  $('generated').hidden = !app
  $('waiting').hidden = !!app
  $('help').hidden = !!app
  resize()
  for (const [i, b] of [...$('samples').querySelectorAll('button:not(#replay)')].entries())
    b.setAttribute('aria-pressed', String(text === samples[i][1]))
  if (!app) {
    $('fields').replaceChildren()
    $('options').replaceChildren()
    $('source').textContent = ''
    $('answer').textContent = ''
    $('expression').textContent = ''
    $('steps').replaceChildren()
    $('waiting').textContent = text.trim()
      ? '계산할 숫자를 찾고 있어요. 입력 형식을 확인하세요.'
      : '질문을 입력하거나 예시를 선택하세요.'
    return
  }
  $('latency').textContent = '식 생성 ' + (elapsed < 0.1 ? '< 0.1' : elapsed.toFixed(1)) + ' ms'
  if (!unchanged) fields()
  else $('fields').querySelectorAll('.context').forEach(describe)
  if (!continuing || !unchanged) expand(false)
  $('change').hidden = app.options.length < 2
  const options = app.options.map((_, i) => {
    const btn = el('button')
    btn.onclick = () => {
      app.chosen = true
      active = i
      redraw()
    }
    return btn
  })
  $('options').replaceChildren(...options)
  redraw()
}
function expand(open) {
  $('change').setAttribute('aria-expanded', String(open))
  $('change').textContent = open ? '다른 식 닫기' : '다른 식 보기'
  $('options').hidden = !open
}
function update(text, continuing = false) {
  prompt.value = text
  design(text, continuing)
}
function stopped() {
  session = null
  $('talk').setAttribute('aria-pressed', 'false')
  $('talk').querySelector('span').textContent = '말하기'
  $('voice-state').textContent = ''
}
// Numeric cues omit unfamiliar words. Never present them as a verbatim
// transcript. Keep the unmodified streaming words available for correction.
function showCues(assisted = false, words = '') {
  $('cue-label').hidden = !assisted
  prompt.setAttribute('aria-describedby', assisted ? 'help cue-label' : 'help')
  $('words').textContent = words
  $('ordinary').hidden = !assisted || !words
  if (!assisted) $('ordinary').open = false
}
$('use-words').onclick = () => {
  const words = $('words').textContent
  if (!words) return
  cancel()
  update(transcript(words))
  prompt.focus()
}
function cancel() {
  stopSample()
  showCues()
  const running = session
  stopped()
  running?.abort()
}
for (const [title, text] of samples) {
  $('samples').append(
    makeButton(title, title, () => {
      cancel()
      update(text)
    })
  )
}
// Replay only an audio recording and the recognizer's timed strings.
// The user's browser recomputes the whole app at every stage. Never
// borrow a saved answer or ask for microphone access during playback.
const replay = el('button', '', '음성 예시 재생')
replay.id = 'replay'
replay.setAttribute('aria-pressed', 'false')
$('samples').append(replay)
let playing = null
function stopSample() {
  if (!playing) return
  playing.pause()
  playing = null
  replay.setAttribute('aria-pressed', 'false')
  replay.textContent = '음성 예시 재생'
  $('voice-state').textContent = ''
}
replay.onclick = async () => {
  if (playing) return stopSample()
  cancel()
  const audio = new Audio('data:audio/mpeg;base64,' + DAERO_VOICE)
  playing = audio
  let next = 0,
    end = null
  replay.setAttribute('aria-pressed', 'true')
  replay.textContent = '재생 중지'
  $('voice-state').textContent = '인식 기록 재생 중'
  update('')
  function step() {
    if (playing !== audio) return
    if (audio.ended) end ??= performance.now()
    const time = end == null ? audio.currentTime * 1000 : sample.duration + performance.now() - end
    while (next < sample.events.length && sample.events[next].time <= time) {
      const event = sample.events[next++]
      update(transcript(event.raw), next > 1)
    }
    if (next >= sample.events.length) stopSample()
    else requestAnimationFrame(step)
  }
  try {
    await audio.play()
    step()
  } catch {
    if (playing === audio) {
      stopSample()
      $('voice-state').textContent = '재생할 수 없어요'
    }
  }
}
$('clear').onclick = () => {
  cancel()
  update('')
  prompt.focus()
}
$('reset').onclick = () => {
  edited.clear()
  inputs.forEach((f, i) => (f.value = app.values[i]))
  redraw()
}
$('change').onclick = () => expand($('options').hidden)
$('info').onclick = () => $('about').showModal()
$('inspect').onclick = () => $('code').showModal()
$('save').onclick = async () => {
  if (!current()) return
  downloadHTML(await portable([{ type: 'program', source: current().source }]))
}
prompt.oninput = () => {
  cancel()
  design(prompt.value)
}
window.addEventListener('pagehide', cancel)

function unavailable(text) {
  cancel()
  $('voice-error').textContent = text
  if (!document.querySelector('dialog[open]')) $('offline').showModal()
}
const local =
  document.documentElement.hasAttribute('data-loopback') && location.hostname === '127.0.0.1'
const numeric = local && document.documentElement.hasAttribute('data-numbers')
if (numeric)
  $('tip').textContent = '숫자 인식 실험 중 · 마이크로 들은 계산 단서를 이 기기에서 처리합니다.'
const count = (t) => quantities(transcript(t))?.values.length ?? 0
$('talk').onclick = async () => {
  stopSample()
  if (session) {
    if (session.ready === false) cancel()
    else session.stop()
    return
  }
  const Recognizer = window.SpeechRecognition ?? window.webkitSpeechRecognition
  let rec
  try {
    if (local) rec = new window.GenletLocalSpeech()
    else {
      if (
        !Recognizer?.available ||
        !('processLocally' in Recognizer.prototype) ||
        (await Recognizer.available({ langs: ['ko-KR'], processLocally: true })) !== 'available'
      )
        return unavailable('현재 브라우저에 한국어 기기 내 인식기가 준비되어 있지 않습니다.')
      if (session) return
      rec = new Recognizer()
      rec.processLocally = true
    }
    rec.lang = 'ko-KR'
    rec.interimResults = true
    rec.continuous = false
    rec.tail = rec.suggest = (draft, prior) => count(draft) >= Math.max(2, count(prior))
    rec.review = (a, b) => {
      const before = quantities(transcript(a))?.values ?? []
      const after = quantities(transcript(b))?.values ?? []
      if (!before.length) return after.length >= 2
      return (
        after.length > before.length &&
        before.every((x) => after.includes(x)) &&
        after.some((x) => x > 1 && !before.includes(x))
      )
    }
    let nextReading = null
    let keepUntil = 0
    if (numeric) {
      rec.liveReview = true
      const select = (cues, words) => {
        if (!quantities(transcript(cues))) return false
        nextReading = { cues, words }
        return true
      }
      rec.suggest = select
      rec.review = (primary, alternative) => select(alternative, primary)
    }
    rec.accept = (t) => count(t) >= 2
    session = rec
    let fresh = true
    $('voice-state').textContent = '준비 중'
    $('talk').setAttribute('aria-pressed', 'true')
    $('talk').querySelector('span').textContent = '끝내기'
    rec.onstart = () => {
      if (session !== rec) return
      $('voice-state').textContent = '듣고 있어요'
      showCues()
      update('')
    }
    rec.onresult = (event) => {
      if (session !== rec) return
      const raw = Array.from(event.results, (r) => r[0].transcript).join(' ')
      if (numeric) {
        const selected = nextReading
        nextReading = null
        if (selected && selected.cues === raw) {
          showCues(true, selected.words)
          keepUntil = performance.now() + 1250
        } else if (!event.results[0].isFinal && performance.now() < keepUntil) {
          showCues(true, raw)
          return
        } else showCues()
      }
      const text = transcript(raw).trim()
      if (!text) return
      update(text, !fresh)
      fresh = false
    }
    rec.onerror = (e) => {
      if (session === rec)
        unavailable(
          e.error === 'not-allowed'
            ? '마이크 사용 권한을 확인하세요.'
            : '음성 입력을 마치지 못했습니다. 마이크 연결과 인식기 상태를 확인하세요.'
        )
    }
    rec.onend = () => {
      if (session === rec) stopped()
    }
    await rec.start()
  } catch {
    if (!rec || session === rec) unavailable('이 기기에서 한국어 음성 인식을 시작할 수 없습니다.')
  }
}
update(samples[0][1])
