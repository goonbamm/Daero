// Offline inspection of archived worker answers. The same bounded machine
// handles edits and playback. Treat all generated text, including errors, as data.
import { programView, readable } from '../../public/program-view.js'
import { createMachine } from '../../public/program.js'

const $ = (id) => document.getElementById(id)
const { runs, license } = JSON.parse($('runs').textContent)
const make = (tag, cls, text) => {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  if (text != null) n.textContent = text
  return n
}
function button(text, onpick) {
  const b = make('button', '', text)
  b.type = 'button'
  b.onclick = onpick
  return b
}
const pressed = (b, flag) => b.setAttribute('aria-pressed', String(flag))
const ms = (value) =>
  value == null
    ? '없음'
    : value < 1000
      ? Math.round(value) + 'ms'
      : (value / 1000).toFixed(2) + '초'
const budget = () => Number($('budget').value) * 1000
const status = (item) => (!item.ok ? 'miss' : item.elapsed <= budget() ? 'within' : 'late')
const meaning = { miss: '실패', within: '시간 안에 통과', late: '늦게 통과' }
const option = (title, value) => new Option(title, value)
let run,
  current,
  arm = 1,
  view = 'direct',
  saved = []
const item = () => current.items[arm]

function totals() {
  $('budget-value').textContent = $('budget').value + '초'
  $('budget').setAttribute('aria-valuetext', $('budget-value').textContent)
  for (const b of $('presets').children) pressed(b, Number(b.value) === budget())
  $('summary').replaceChildren(
    ...run.arms.map(({ label, median }, i) => {
      const items = run.cases.map((c) => c.items[i])
      const count = items.filter((r) => status(r) === 'within').length
      const all = items.filter((r) => r.ok).length
      const box = make('div', 'metric')
      const score = make('div', 'score')
      score.append(
        make('h2', '', label),
        make('strong', '', count),
        make('span', '', '/ ' + items.length + '건')
      )
      const bar = make('div', 'bar')
      bar.setAttribute('aria-hidden', 'true')
      for (const [cls, n] of [
        ['within', count],
        ['late', all - count],
      ]) {
        const span = make('span', cls)
        span.style.width = (n / items.length) * 100 + '%'
        bar.append(span)
      }
      const line = make('p', 'timing')
      line.append(
        make('span', '', '최종 통과 ' + all + '건'),
        make('span', '', '응답 중앙값 ' + ms(median))
      )
      box.append(score, bar, line)
      return box
    })
  )
}

function visible(c) {
  const [a, b] = c.items
  switch ($('subset').value) {
    case 'changed':
      return a.ok !== b.ok
    case 'fast':
      return c.items.some((r) => status(r) === 'within')
    case 'late':
      return c.items.some((r) => status(r) === 'late')
    case 'miss':
      return !a.ok && !b.ok
    default:
      return true
  }
}

function describe({ items }) {
  return items.map((r, i) => run.arms[i].label + ' ' + meaning[status(r)]).join(', ')
}
function list() {
  const rows = run.cases.filter(visible)
  $('total').textContent = rows.length + ' / ' + run.cases.length
  $('small-list').replaceChildren(...rows.map((c) => option(c.id + ' · ' + c.request, c.id)))
  $('small-list').disabled = !rows.length
  $('cases').replaceChildren(
    ...rows.map((c) => {
      const b = button('', () => detail(c))
      b.dataset.id = c.id
      b.setAttribute('aria-label', c.id + ' ' + c.request + '. ' + describe(c))
      const lights = make('span', 'lights')
      lights.append(...c.items.map((r) => make('span', 'dot ' + status(r))))
      b.append(make('span', 'num', c.id), make('span', 'request', c.request), lights)
      return b
    })
  )
  detail(rows.includes(current) ? current : rows[0])
}
function detail(c) {
  $('empty').hidden = !!c
  $('detail').hidden = !c
  if (!c) return
  for (const b of $('cases').children) pressed(b, b.dataset.id === c.id)
  $('small-list').value = c.id
  if (current !== c) {
    current = c
    saved = [{}, {}]
    $('item-id').textContent = c.id
    $('quote').textContent = c.request
    arm = 1
    view = 'direct'
    switchArm()
  } else {
    indicators()
  }
}

function indicators() {
  for (const [i, b] of [...$('arms').children].entries()) {
    const r = current.items[i],
      s = status(r)
    pressed(b, i === arm)
    b.replaceChildren(
      make('strong', '', run.arms[i].label),
      make('span', s + ' label', meaning[s] + ' · ' + ms(r.elapsed))
    )
  }
}

function switchArm() {
  indicators()
  const r = item()
  // Retain an edited app only for this question, never display the
  // preceding program or its sample when the next model returns an error.
  for (const id of ['direct', 'sample', 'streams', 'stamps']) $(id).replaceChildren()
  for (const b of $('views').children) {
    b.disabled = (b.value === 'direct' && !r.source) || (b.value === 'steps' && !r.steps.length)
  }
  if (view === 'steps' && !r.steps.length) view = 'direct'
  if (view === 'direct' && !r.source) view = 'source'
  display()
}

function emit(source, prior) {
  const node = make('article', 'widget program')
  programView(node, { type: 'program', source }, true, prior, true)
  return node
}

function display() {
  const r = item()
  for (const b of $('views').children) {
    pressed(b, b.value === view)
    $(b.value).hidden = b.value !== view
  }
  const noApp = '실행 가능한 최종 앱을 받지 못했습니다. 기록된 출력을 확인하세요.'
  const note =
    view === 'steps'
      ? '저장한 검사 순서입니다. 단계를 이동하면 그 시점의 값으로 돌아갑니다.'
      : view === 'source'
        ? '최종 응답 시간에는 재시도와 오류 처리도 포함됩니다.'
        : r.ok
          ? '검사를 통과한 앱입니다. 값을 바꿔 결과를 확인해 보세요.'
          : '동작 검사에서 실패했습니다. 요청과 다른 결과가 나올 수 있습니다.'
  $('note').textContent = !r.source ? noApp : note
  $('note').classList.toggle('warn', !r.ok)
  const state = saved[arm]
  if (view === 'direct') {
    state.node ??= emit(r.source)
    $('direct').replaceChildren(state.node)
  } else if (view === 'steps') {
    $('step').max = r.steps.length
    scrub(state.index ?? r.steps.length)
  } else {
    const times = [
      ['첫 출력', r.first],
      ['첫 조작 요소', r.control],
      ['최종 응답', r.elapsed],
    ]
    $('stamps').replaceChildren(
      ...times.map(([name, value]) => {
        const d = make('div')
        d.append(make('dt', '', name), make('dd', '', ms(value)))
        return d
      })
    )
    const lines = [
      ['문법 범위', r.scope],
      ['짧은 형식', r.sketch],
      ['전체 형식', r.raw],
      ['실행 프로그램', r.source],
      ['오류', r.error],
    ].filter(([, v]) => v)
    $('streams').replaceChildren(
      ...lines.flatMap(([k, v]) => [make('h3', '', k), make('pre', '', v)])
    )
  }
}

function scrub(i) {
  const { steps, source } = item()
  const m = createMachine(source)
  let action = '시작 상태'
  for (const [op, ...args] of steps.slice(0, i)) {
    const [key, value] = args
    if (op === 'press') {
      const name = m.view.find((v) => v.id === key)?.label ?? String(key)
      const where =
        args.length > 2
          ? ' (' + args.slice(1).join(', ') + ')'
          : value == null
            ? ''
            : ' ' + (value + 1) + '번째'
      action = readable(name) + where + ' 누르기'
      m.press(...args)
    } else if (op === 'set') {
      action = readable(key) + '에 ' + JSON.stringify(value) + ' 입력'
      m.set(key, value)
    }
  }
  saved[arm].index = i
  $('step').value = i
  $('back').disabled = i === 0
  $('next').disabled = i === steps.length
  const msg = i + ' / ' + steps.length + ' · ' + action
  $('action').textContent = msg
  $('step').setAttribute('aria-valuetext', msg)
  $('sample').replaceChildren(emit(source, m))
}

function choose() {
  run = runs[Number($('model').value)]
  $('subset').value = 'all'
  $('scope').textContent =
    '모델을 미리 준비하고 요청부터 최종 응답까지 측정했습니다. 음성 인식, 화면 표시, 동작 검사 시간은 제외했습니다.'
  if (run.group === 'situations')
    $('scope').textContent += ' 이 묶음은 16건 중 15건이 주어진 정보만으로 풀기 어려운 요청입니다.'
  $('meta').textContent = run.model + ' · ' + run.file + ' · 최초 모델 준비 ' + ms(run.warm)
  totals()
  list()
  $('cases').scrollTop = 0
}
function group() {
  $('model').replaceChildren(
    ...runs.flatMap((r, i) => (r.group === $('group').value ? [option(r.title, i)] : []))
  )
  choose()
}
$('license').textContent = license
$('method').onclick = () => document.querySelector('dialog').showModal()
$('presets').replaceChildren(
  ...[250, 1000, 2000, 5000, 10000, 30000].map((n) => {
    const b = button(n === 250 ? '250ms' : n / 1000 + '초', () => {
      $('budget').value = n / 1000
      changeTime()
    })
    b.value = n
    return b
  })
)
function changeTime() {
  totals()
  list()
}
$('budget').oninput = changeTime
$('group').onchange = group
$('model').onchange = choose
$('subset').onchange = list
$('small-list').onchange = () => detail(run.cases.find((c) => c.id === $('small-list').value))
$('arms').replaceChildren(
  ...[0, 1].map((i) =>
    button('', () => {
      arm = i
      switchArm()
    })
  )
)
$('views').replaceChildren(
  ...[
    ['direct', '직접 사용'],
    ['steps', '검사 재현'],
    ['source', '모델 출력'],
  ].map(([id, title]) => {
    const b = button(title, () => {
      view = id
      display()
    })
    b.value = id
    return b
  })
)
$('step').oninput = () => scrub(Number($('step').value))
$('back').onclick = () => scrub(Number($('step').value) - 1)
$('next').onclick = () => scrub(Number($('step').value) + 1)
group()
