import { createMachine } from '../../public/program.js'
import { portable, downloadHTML } from '../../public/portable.js'
import { unpack } from './model.js'
import { design } from './design.js'
import { controls, journal, preview } from './journal.js'
import { microphone } from './speak.js'
import sample from './sample.json'

const $ = (id) => document.getElementById(id)
const dom = (name, text) => {
  const el = document.createElement(name)
  if (text !== undefined) el.textContent = text
  return el
}
const models = Object.fromEntries(
  Object.entries(DAERO_FIELDS).map(([lang, files]) => [
    lang,
    files.map((data) => unpack(Uint8Array.from(atob(data), (s) => s.charCodeAt(0)))),
  ])
)
const samples = [
  ['대기 시간', '서울 지점의 평균 대기 시간은?'],
  ['결제 금액', '등급이 골드인 회원의 결제 금액 합계가 궁금해'],
  ['조건 두 개', '지점이 홍대이고 수량이 10개 이상이면 매출 합계는?'],
  ['대기 건수', '계약 상태가 대기인 건이 총 몇 건이야?'],
  ['In English', 'What is the average fermentation time where the cultivar is Avanta?'],
]
const query = $('query')
const history = journal()
const fmt = new Intl.NumberFormat('ko-KR', { maximumSignificantDigits: 12 })
const show = (x) => (typeof x === 'number' ? fmt.format(x) : x)
const labels = { '=': '일치', '<': '미만', '>': '초과', '<=': '이하', '>=': '이상' }
let app = null
let fields = []
let touched = false
function identity(result) {
  if (!result) return null
  return JSON.stringify(result.query).replaceAll(' ', '').toLowerCase()
}

function notice(text = '') {
  $('error').textContent = text
  $('error').hidden = !text
}
function refreshHistory() {
  const list = history.list()
  $('recent').hidden = !list.length
  $('saved').replaceChildren(
    ...list.map((item) => {
      const button = dom('button')
      button.append(
        dom('span', item.question),
        dom('span', item.machine.read('_rows').length + '건')
      )
      button.onclick = () => {
        choose(item.question)
        query.focus()
      }
      return button
    })
  )
}
function save() {
  touched = true
  history.save(app)
  refreshHistory()
}
function buttonEnabled(label) {
  return app.machine.view.some(
    (part) => part.kind === 'button' && part.label === label && part.enabled
  )
}
function run(fn) {
  try {
    notice()
    fn()
  } catch {
    notice('작업을 마치지 못했습니다. 입력값과 글자 수를 확인하세요.')
  }
}
function drawResult() {
  const { machine } = app
  const result = machine.view.find((v) => v.kind === 'show' || v.kind === 'table')
  const { value } = result
  const found = machine.read('_found')
  const matching = found.length
  const length = machine.read('_rows').length
  $('tally').textContent = '일치 ' + matching + ' / ' + length + '건'
  $('matches').replaceChildren()
  $('results-bar').replaceChildren()
  if (result.kind === 'table') {
    $('result').textContent = matching + '건'
    $('matches').replaceChildren(...value.map(([name]) => dom('div', name)))
  } else {
    $('result').textContent = show(value)
    if (matching > 1 && app.query.op !== 'count') {
      const values = machine.read('_numbers').slice(-22)
      if (values.every((x) => x >= 0)) {
        const max = Math.max(...values, 1e-10)
        $('results-bar').replaceChildren(
          ...values.map((n) => {
            const bar = dom('span')
            bar.style.height = Math.max(4, (100 * n) / max) + '%'
            return bar
          })
        )
      }
    }
  }
  $('result').classList.toggle('long', $('result').textContent.length > 10)
  return new Set(found.map((x) => JSON.stringify(x)))
}
function drawRows(matched) {
  const { machine } = app
  const editing = machine.read('_edit')
  const rows = machine.read('_rows')
  $('total').textContent = rows.length + '건'
  $('placeholder').hidden = !!rows.length
  $('grid').hidden = !rows.length
  $('rows').replaceChildren(
    ...rows.map((values, i) => {
      const row = dom('tr')
      const inside = matched.has(JSON.stringify(values))
      row.classList.toggle('selected', editing === i)
      const badge = dom('span', inside ? '일치' : '제외')
      badge.className = inside ? 'badge' : 'badge excluded'
      const status = dom('td')
      status.append(badge)
      row.append(status, ...values.map((v) => dom('td', show(v))))
      const cell = dom('td')
      const button = dom('button', '수정')
      button.dataset.edit = i
      button.setAttribute('aria-label', i + 1 + '번째 기록 수정')
      button.onclick = () =>
        run(() => {
          if (!machine.press(controls(app.ko).select, i)) return
          touched = true
          redraw(true)
          fields.find((f) => !f.test).input.focus()
        })
      cell.append(button)
      row.append(cell)
      return row
    })
  )
}
function redraw(full = false, table = true) {
  const { machine } = app
  const editing = machine.read('_edit')
  const labels = controls(app.ko)
  if (full) {
    for (const { input, key } of fields) {
      input.value = machine.read(key)
      input.removeAttribute('aria-invalid')
    }
  }
  $('origin').hidden = !app.copied
  $('sample-note').hidden = $('blank').hidden = !app.preview
  $('seed').hidden = !!app.preview || machine.read('_rows').length > 0
  $('undo').disabled = !machine.canUndo
  $('cancel').hidden = $('remove').hidden = editing < 0
  $('apply').querySelector('span').textContent =
    editing < 0 ? (app.preview ? '예시 추가' : '기록 추가') : '수정 저장'
  $('action-title').textContent = editing < 0 ? '새 기록' : editing + 1 + '번째 기록 수정'
  $('apply')
    .querySelector('use')
    .setAttribute('href', editing < 0 ? '#add-icon' : '#edit-icon')
  const invalid = fields.some(({ input }) => input.getAttribute('aria-invalid') === 'true')
  $('apply').disabled = invalid || !buttonEnabled(editing < 0 ? labels.add : labels.save)
  const capacity = machine.read('_rows').length >= 100
  if (!invalid) notice(capacity ? '최대 100건입니다. 기존 기록은 수정할 수 있습니다.' : '')
  if (table) drawRows(drawResult())
}
function buildFields() {
  fields = []
  const create = (test) => (x) => {
    const key = test ? x.filter : x.key
    const label = dom('label', x.label + (test ? ' · ' + labels[x.cmp] : ''))
    const input = dom('input')
    input.type = x.kind === 'num' ? 'number' : 'text'
    input.dataset.key = key
    input.autocomplete = 'off'
    if (x.kind === 'num') {
      input.step = 'any'
      input.max = '999999999'
      input.min = '-999999999'
      input.inputMode = 'decimal'
    } else input.maxLength = 80
    input.oninput = () => {
      touched = true
      const value = input.type === 'number' ? input.valueAsNumber : input.value
      const valid =
        input.validity.valid &&
        (typeof value === 'number' ? Number.isFinite(value) : value.length <= 80)
      let accepted = false
      if (valid) {
        try {
          accepted = app.machine.set(key, value)
        } catch {
          accepted = false
        }
      }
      input.setAttribute('aria-invalid', String(!accepted))
      if (!accepted)
        notice('입력값을 확인하세요. 결과는 마지막으로 유효한 값을 기준으로 표시합니다.')
      redraw(false, test && accepted)
    }
    if (!test)
      input.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault()
          $('apply').click()
        }
      }
    fields.push({ input, key, test })
    label.append(input)
    return label
  }
  $('columns').replaceChildren(...app.columns.map(create(false)))
  $('filters').replaceChildren(...app.filters.map(create(true)))
  const head = dom('tr')
  head.append(...['조건', ...app.columns.map((x) => x.label), '편집'].map((s) => dom('th', s)))
  $('head').replaceChildren(head)
}

function resize() {
  query.style.height = 'auto'
  query.style.height = query.scrollHeight + 'px'
}
const build = (text) => design(models, text)
function render(text, speaking = false) {
  const start = performance.now()
  const next = build(text)
  const elapsed = performance.now() - start
  resize()
  for (const [i, el] of [...$('samples').querySelectorAll('button')].entries())
    el.setAttribute('aria-pressed', String(text === samples[i][1]))
  // Once someone starts editing a proposal, a late correction must not
  // replace the form behind their cursor. Keep the new transcript visible.
  if (speaking && app && touched && text) {
    $('pending').hidden = identity(app) === identity(next)
    return
  }
  $('pending').hidden = true
  touched = false
  $('app').hidden = !next
  $('message').hidden = !!next
  if (!next) {
    app = null
    fields = []
    for (const key of [
      'filters',
      'columns',
      'title',
      'result',
      'matches',
      'results-bar',
      'rows',
      'source',
    ])
      $(key).replaceChildren()
    $('message').textContent = text.trim()
      ? '한 가지 결과와 조건을 찾고 있습니다. 예시처럼 항목 이름과 값을 함께 적어 보세요.'
      : '질문을 쓰거나 예시를 선택하세요.'
    return
  }
  const stable = app && app.source === next.source && (speaking || app.question === next.question)
  $('elapsed').textContent = elapsed.toFixed(1) + ' ms'
  if (stable) {
    if (speaking && !app.preview && !history.list().includes(app)) app.question = next.question
    return
  }
  app = history.open(next)
  $('title').textContent = app.summary
  $('source').textContent = app.source
  notice()
  buildFields()
  redraw(true)
}
function live(text) {
  query.value = text
  render(text, true)
}
const mic = microphone(build, live, () => {
  touched = false
})
const replay = $('replay')
let audio = null
function stopSample() {
  if (!audio) return
  audio.pause()
  audio = null
  replay.setAttribute('aria-pressed', 'false')
  replay.textContent = '음성 예시 듣기'
  $('speech-status').textContent = ''
}
replay.onclick = async () => {
  if (audio) return stopSample()
  mic.cancel()
  const src = new Audio('data:audio/mpeg;base64,' + DAERO_RECORDING)
  audio = src
  let index = 0,
    end = null
  replay.setAttribute('aria-pressed', 'true')
  replay.textContent = '재생 중지'
  $('speech-status').textContent = '합성 음성 · 인식 기록 재생 중'
  live('')
  function step() {
    if (audio !== src) return
    if (src.ended) end ??= performance.now()
    const now = end === null ? src.currentTime * 1000 : sample.duration + performance.now() - end
    while (index < sample.events.length && sample.events[index].time <= now)
      live(sample.events[index++].raw)
    if (index >= sample.events.length) stopSample()
    else requestAnimationFrame(step)
  }
  try {
    await src.play()
    step()
  } catch {
    if (audio === src) {
      stopSample()
      $('speech-status').textContent = '음성을 재생할 수 없습니다.'
    }
  }
}
$('mic').addEventListener('click', stopSample, true)
window.addEventListener('pagehide', stopSample)
function choose(text) {
  stopSample()
  mic.cancel()
  query.value = text
  render(text)
}
for (const [label, text] of samples) {
  const el = dom('button', label)
  el.onclick = () => choose(text)
  $('samples').append(el)
}
$('switch').onclick = () => choose(query.value)
$('separate').onclick = () => {
  if (!app?.copied) return
  app = { ...app, copied: false, machine: createMachine(app.source) }
  save()
  redraw(true)
}
$('apply').onclick = () =>
  run(() => {
    const { machine } = app
    const { add, save: edit } = controls(app.ko)
    const editing = machine.read('_edit') >= 0
    if (!machine.press(editing ? edit : add)) return
    save()
    redraw(true)
    const first = fields[0].input
    first.focus()
    first.select()
  })
$('remove').onclick = () =>
  run(() => {
    if (app.machine.press(controls(app.ko).remove)) {
      save()
      redraw(true)
    }
  })
$('cancel').onclick = () =>
  run(() => {
    app.machine.press(controls(app.ko).cancel)
    redraw(true)
  })
$('undo').onclick = () =>
  run(() => {
    if (app.machine.undo()) {
      save()
      redraw(true)
    }
  })
$('seed').onclick = () =>
  run(() => {
    if (!app || app.preview || app.machine.read('_rows').length) return
    touched = true
    app = preview(app)
    redraw(true)
  })
$('blank').onclick = () => {
  if (!app?.preview) return
  app = app.preview
  redraw(true)
}
$('clear').onclick = () => {
  choose('')
  query.focus()
}
query.oninput = () => {
  stopSample()
  mic.cancel()
  render(query.value)
}
$('export').onclick = async () => {
  if (!app) return
  try {
    downloadHTML(await portable([{ type: 'program', source: app.source }], app.ko ? 'ko' : 'en'))
  } catch {
    notice('HTML을 저장할 수 없습니다. 코드 보기에서 규칙을 복사할 수 있습니다.')
  }
}
$('help').onclick = () => $('method').showModal()
$('inspect').onclick = () => $('code').showModal()
window.addEventListener('resize', resize)
window.addEventListener('pagehide', mic.cancel)
choose(samples[0][1])
