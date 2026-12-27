import { programView } from '../../public/program-view.js'

const $ = (q) => document.querySelector(q)
const studies = JSON.parse($('#reports').textContent)
const groupNames = {
  arithmetic: '계산',
  journal: '기록',
  schedule: '일정',
  management: '관리',
  comparison: '비교',
  decision: '의사결정',
}
let current,
  index = 0,
  which = 'after',
  input = 'voice',
  tab = 'use'

function element(tag, cls, text) {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  if (text != null) n.textContent = text
  return n
}
const round = (n) => Math.round(n * 10) / 10
const stamp = (n) => {
  if (n == null) return '실패'
  const sign = n < 0 ? '−' : n > 0 ? '+' : ''
  const ms = Math.abs(n)
  return sign + (ms >= 10000 ? round(ms / 1000) + 's' : Math.abs(round(n)) + 'ms')
}
const category = (n) => (n == null ? 'miss' : n <= 250 ? 'fast' : n <= 2000 ? 'near' : 'late')
const lag = (n) => element('span', 'lag ' + category(n), stamp(n))
const colorKey = (n) =>
  ({ fast: '250ms 이내', near: '2초 이내', late: '2초 초과', miss: '실패' })[category(n)]

function choices(container, options, onpick) {
  container.replaceChildren(
    ...options.map(([key, title]) => {
      const b = element('button', '', title)
      b.type = 'button'
      b.dataset.id = key
      b.onclick = () => onpick(key)
      return b
    })
  )
}
function select(container, key) {
  for (const b of container.querySelectorAll('button'))
    b.setAttribute('aria-pressed', String(b.dataset.id === String(key)))
}

function summary() {
  const study = studies[index]
  const { rows, legacy } = study
  const count = (which, max) =>
    rows.filter((r) => r[which].lag != null && r[which].lag <= max).length
  $('#scope').textContent = study.note
  $('#foot').textContent =
    'Chromium ' +
    study.chrome +
    ' · 한국어 합성 음성 4종 · 개선판 ' +
    study.revision.slice(0, 7) +
    ' · 기존판 ba62183'
  select($('#runs'), index)
  $('#score').replaceChildren(
    ...[
      ['250ms 이내', count('before', 250), count('after', 250), 20, rows.length],
      ['2초 이내', count('before', 2000), count('after', 2000), 32, rows.length],
      ['기존 250ms', legacy.before, legacy.after, 15, 16],
    ].map(([title, before, after, target, total]) => {
      const card = element('div', 'stat')
      const head = element('header')
      const ok = after >= target
      head.append(
        element('h2', '', title),
        element('span', ok ? 'tag pass' : 'tag', ok ? '목표 달성' : '목표 미달')
      )
      const metric = element('div', 'metric')
      metric.append(
        element('strong', '', after),
        element('span', '', '/ ' + total + '건'),
        element('small', '', round((after / total) * 100) + '%')
      )
      const track = element('div', 'track')
      track.setAttribute('aria-hidden', 'true')
      const length = element('i')
      const line = element('b')
      length.style.width = (after / total) * 100 + '%'
      line.style.left = (target / total) * 100 + '%'
      track.append(length, line)
      const note = element('p')
      note.append('v0.6 ', element('b', '', before + '건'), ' · 목표 ' + target + '건')
      card.append(head, metric, track, note)
      return card
    })
  )
}

function history(row, result) {
  const content = $('#timeline')
  const field = element('dl')
  function pair(name, value) {
    field.append(element('dt', '', name), element('dd', '', value))
  }
  const speech = input === 'voice'
  content.replaceChildren(element('h3', '', speech ? '시간별 인식 문장' : '원문을 글로 넣은 결과'))
  const events = result.events
  if (!speech) {
    content.append(element('p', 'live', row.request))
  } else if (events?.length) {
    const live = element('p', 'live')
    const range = element('input')
    const axis = element('div', 'axis')
    const when = element('span')
    const pos = element('span')
    range.type = 'range'
    range.min = 0
    range.max = events.length - 1
    range.step = 1
    range.value = range.max
    range.setAttribute('aria-label', '음성 인식 단계')
    const show = () => {
      const n = range.valueAsNumber
      live.textContent = events[n][1] || '인식 대기'
      when.textContent = stamp(events[n][0]) + (n === events.length - 1 ? ' · 최종 인식' : '')
      pos.textContent = n + 1 + ' / ' + events.length
      range.setAttribute('aria-valuetext', when.textContent + ' ' + live.textContent)
    }
    range.oninput = show
    show()
    axis.append(when, pos)
    content.append(live, range, axis)
  } else content.append(element('p', '', '저장된 인식 결과가 없습니다.'))
  pair('평가 상황', row.meaning)
  if (speech) {
    pair('음성 길이', result.duration == null ? '—' : result.duration + 'ms')
    pair('최종 인식', result.finalLag == null ? '—' : stamp(result.finalLag))
    pair('보존된 조작', result.lag == null ? '실패' : stamp(result.lag))
    pair('사라진 결과', (result.lost ?? 0) + '회')
  } else pair('같은 원문 음성', stamp(row[which].lag))
  pair('글 입력 검사', row[which].typed ? '통과' : '실패')
  if (result.review) pair('검토 메모', result.review)
  if (result.error) pair('오류', result.error)
  content.append(field)
  if (result.steps?.length) {
    const list = element('ol', 'history')
    for (const action of result.steps) list.append(element('li', '', action))
    content.append(element('h3', '', '자동 조작 순서'), list)
  }
  if (result.readings?.length) {
    const values = element('ul', 'history')
    for (const text of result.readings) values.append(element('li', '', text))
    content.append(element('h3', '', '종료 시점 화면'), values)
  }
}

function view() {
  select($('#tabs'), tab)
  for (const section of document.querySelectorAll('.view')) section.hidden = tab !== section.id
}

function inspect() {
  $('#empty').hidden = !!current
  $('#inspector').hidden = !current
  if (!current) return
  select($('#rows'), current.id)
  select($('#which'), which)
  select($('#input-type'), input)
  const voice = current[which]
  const speech = input === 'voice'
  const picked = speech ? voice : voice.written
  const passed = speech ? picked.lag != null : voice.typed
  $('#id').textContent = [
    current.id.toUpperCase(),
    groupNames[current.group],
    speech ? current.speaker : '글 입력',
  ].join(' · ')
  $('#quote').textContent = current.request
  if (!speech) {
    $('#context').replaceChildren(
      element('span', passed ? 'lag fast' : 'lag miss', passed ? '통과' : '실패'),
      element('span', '', '글 입력 · 음성 시간 집계에서 제외')
    )
  } else
    $('#context').replaceChildren(
      lag(picked.lag),
      element(
        'span',
        '',
        colorKey(picked.lag) +
          ' · 최종 인식 ' +
          (picked.finalLag == null ? '기록 없음' : stamp(picked.finalLag))
      )
    )
  const widget = $('#widget')
  widget.replaceChildren()
  $('#notice').textContent = ''
  if (picked.source) {
    const node = element('article', 'widget program')
    widget.append(node)
    try {
      programView(node, { type: 'program', source: picked.source }, true)
      $('#notice').textContent = !passed
        ? '채점을 통과하지 못했습니다. 아래에서 당시 생성된 앱의 동작을 확인할 수 있습니다.'
        : '당시 생성된 앱을 초기 상태로 열었습니다. 값을 바꿔 보세요.'
    } catch {
      widget.replaceChildren()
      $('#notice').textContent = '이 실행기에서 명세를 열 수 없습니다.'
    }
  } else
    $('#notice').textContent =
      '조작 가능한 실행 명세가 남지 않았습니다. 인식과 채점 탭에서 기록을 확인하세요.'
  history(current, picked)
  $('#code pre').textContent = picked.source || '저장된 실행 명세가 없습니다.'
  view()
}

function matches(record, outcome) {
  if (outcome === 'textOnly') return record.lag == null && record.typed
  if (outcome === 'voiceOnly') return record.lag != null && !record.typed
  if (outcome === 'neither') return record.lag == null && !record.typed
  if (outcome === 'review') return !!(record.review || record.written.review)
  return !outcome || category(record.lag) === outcome
}

function list() {
  const group = $('#domain').value
  const outcome = $('#filter').value
  const rows = studies[index].rows.filter(
    (row) => (!group || group === row.group) && matches(row.after, outcome)
  )
  $('#count').textContent = rows.length + '건'
  const host = $('#rows')
  host.replaceChildren(
    ...rows.map((row) => {
      const b = element('button', 'line')
      b.type = 'button'
      b.dataset.id = row.id
      const caption = element('span', 'entry')
      caption.append(
        element('small', '', row.id.toUpperCase() + ' · ' + groupNames[row.group]),
        element('span', '', row.request)
      )
      b.append(caption, lag(row.before.lag), lag(row.after.lag))
      b.setAttribute(
        'aria-label',
        row.request + ' · v0.6 ' + stamp(row.before.lag) + ' · 개선판 ' + stamp(row.after.lag)
      )
      b.onclick = () => {
        current = row
        inspect()
        if (window.matchMedia('(max-width:800px)').matches)
          $('#focus').scrollIntoView({ block: 'start' })
      }
      return b
    })
  )
  host.scrollTop = 0
  current = rows[0]
  inspect()
}
for (const [key, label] of Object.entries(groupNames)) $('#domain').add(new Option(label, key))
for (const selector of ['#domain', '#filter']) $(selector).onchange = list
choices(
  $('#runs'),
  studies.map((s, i) => [i, s.label]),
  (i) => {
    index = i
    input = 'voice'
    $('#filter').value = $('#domain').value = ''
    summary()
    list()
  }
)
choices(
  $('#which'),
  [
    ['before', 'v0.6'],
    ['after', '개선판'],
  ],
  (k) => {
    which = k
    inspect()
  }
)
choices(
  $('#input-type'),
  [
    ['voice', '음성'],
    ['text', '글'],
  ],
  (k) => {
    input = k
    inspect()
  }
)
choices(
  $('#tabs'),
  [
    ['use', '앱 사용'],
    ['timeline', '인식과 채점'],
    ['code', '실행 명세'],
  ],
  (k) => {
    tab = k
    view()
  }
)
$('#about').onclick = () => $('dialog').showModal()
summary()
list()
