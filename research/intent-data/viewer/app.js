import { icon } from '../../../public/icons.js'
import { programView, readable } from '../../../public/program-view.js'
import { createMachine } from '../../../public/program.js'
import { validateReview } from './review.js'
const $ = (id) => document.getElementById(id)
const all = (s) => [...document.querySelectorAll(s)]
const { pairs, review, choices, experiments, report, originals } = JSON.parse(
  $('corpus').textContent
)
const find = (id) => pairs.find((x) => x.id === id)
const labels = ['A', 'B']
const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 })
const shown = (v) =>
  typeof v === 'number' ? number.format(v) : typeof v === 'boolean' ? (v ? '예' : '아니요') : v
const valueWithUnit = (v, u) => String(shown(v)) + (u ? (/^[a-z]/i.test(u) ? ' ' : '') + u : '')
const field = ([, name, unit]) => (unit ? name + '_' + unit : name)
function el(tag, cls = '', text) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text != null) node.textContent = text
  return node
}
function button(text, fn, cls = 'control') {
  const b = el('button', cls, text)
  b.type = 'button'
  b.onclick = fn
  return b
}
function mode(id, value, onSet) {
  for (const [i, b] of [...$(id).children].entries()) {
    b.setAttribute('aria-pressed', i === value)
    b.onclick = () => {
      if (value !== i) {
        mode(id, i, onSet)
        onSet(i)
      }
    }
  }
}
function decorate() {
  for (const b of all('.close')) {
    b.append(icon('x'))
    b.onclick = () => b.closest('dialog').close()
  }
  for (const b of all('.next')) b.append(icon('down'))
  for (const b of all('.back')) b.prepend(icon('down'))
  for (const d of all('dialog'))
    d.onclick = (e) => {
      const rect = d.getBoundingClientRect()
      if (
        e.target === d &&
        (e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom)
      )
        d.close()
    }
  $('choose').append(icon('down'))
  $('about').onclick = () => $('info').showModal()
}
let page = 'compare',
  item = find('D05'),
  log = 0,
  cursor = 3,
  listenItem = item
const history = () => item.logs[log]
function machine(pair, side, rows) {
  const app = pair.apps[side]
  const m = createMachine(app.source)
  for (const row of rows) {
    pair.fields.forEach((f, i) => m.set(field(f), row[i]))
    if (!m.press(app.submit)) throw Error('unavailable submit')
  }
  return m
}
function titleFor(node, pair, side) {
  const app = pair.apps[side]
  const headers = node.headers.map((t, i) =>
    /^값\d+$/.test(t) ? (i === 0 ? '항목' : pair.id === 'D05' ? '환급액' : '결과') : readable(t)
  )
  if (app.unit) headers[1] += ' (' + app.unit + ')'
  return headers
}
function renderProgram(parent, pair, side, rows, prior) {
  parent.replaceChildren()
  const { source } = pair.apps[side]
  const { machine: m } = programView(parent, { source }, true, prior || machine(pair, side, rows))
  const n = m.view.find((x) => x.label === '결과')
  if (n?.kind === 'table') {
    const headers = titleFor(n, pair, side)
    parent.querySelectorAll('.pg-table th').forEach((th, i) => {
      if (headers[i]) th.textContent = headers[i]
    })
  }
  return m
}
function openApp(pair, side, rows) {
  $('active-title').textContent = '기준 앱 실행 · ' + pair.apps[side].name
  $('active-goal').textContent = pair.goals[side]
  $('source').textContent = pair.apps[side].source
  $('active').querySelector('details').open = false
  renderProgram($('live'), pair, side, rows)
  $('active').showModal()
  $('active').scrollTop = 0
}
function action(pair, side, rows) {
  const open = button('직접 실행', () => openApp(pair, side, rows), 'launch control')
  open.prepend(icon('play'))
  open.setAttribute('aria-label', pair.apps[side].name + ' 직접 실행')
  open.setAttribute('aria-haspopup', 'dialog')
  return open
}
function navigation(next) {
  page = next
  for (const b of all('nav button')) {
    const selected = next === b.dataset.view
    if (selected) b.setAttribute('aria-current', 'page')
    else b.removeAttribute('aria-current')
    $(b.dataset.view).hidden = !selected
  }
  $('case-strip').hidden = !['compare', 'listen'].includes(next)
  if (next === 'review') displayReview()
  if (next === 'compare' || next === 'listen') showScene()
  window.scrollTo(0, 0)
}
function choose(pair) {
  if (page === 'listen') listenItem = pair
  else {
    item = pair
    cursor = history().distinct[0]
    if (experiments[pair.id]) listenItem = pair
  }
  showScene()
}
function showScene() {
  const listening = page === 'listen'
  const pair = listening ? listenItem : item
  $('split').textContent = (experiments[pair.id] ? '개발 자료' : '학습 자료') + '  /  ' + pair.id
  $('title').textContent = pair.title
  const bank = listening ? pairs.filter((p) => experiments[p.id]) : pairs
  const move = (by) => choose(bank[(bank.indexOf(pair) + by + bank.length) % bank.length])
  $('prev').onclick = () => move(-1)
  $('next').onclick = () => move(1)
  if (listening) startVoice()
  else compare(true)
}
let group = 0
function search() {
  const query = $('query').value.toLowerCase().replace(/\s/g, '')
  const candidates = pairs.filter((pair) => {
    if ((page === 'listen' || group === 1) && !experiments[pair.id]) return false
    if (group === 2 && experiments[pair.id]) return false
    return [pair.id, pair.title, ...pair.goals, ...pair.apps.map((x) => x.name)]
      .join(' ')
      .toLowerCase()
      .replace(/\s/g, '')
      .includes(query)
  })
  $('matches').textContent = candidates.length + '개'
  const buttons = candidates.map((pair) => {
    const b = button(
      '',
      () => {
        $('search').close()
        choose(pair)
      },
      'found-row'
    )
    b.append(
      el('span', 'code', pair.id),
      el('b', '', pair.title),
      el('span', 'minor', pair.apps.map((x) => x.name).join(' / '))
    )
    return b
  })
  if (buttons.length === 0)
    buttons.push(el('p', 'empty', '일치하는 상황이 없습니다. 다른 단어로 찾아보세요.'))
  $('found').replaceChildren(...buttons)
  $('found').scrollTop = 0
}
$('choose').onclick = () => {
  group = page === 'listen' ? 1 : 0
  $('groups').hidden = page === 'listen'
  mode('groups', group, (i) => {
    group = i
    search()
  })
  $('query').value = ''
  search()
  $('search').showModal()
  $('query').focus()
}
$('query').oninput = search
$('query').onkeydown = (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault()
    $('found').querySelector('button')?.click()
  }
}
function entryName(pair, row) {
  return row.map((x, i) => valueWithUnit(x, pair.fields[i][2])).join(' · ')
}
function buildEntries() {
  const rows = history().rows
  const entries = rows.map((row, i) => {
    const b = button('', () => step(i + 1), 'entry')
    const mini = row.length <= 2
    b.append(el('span', 'point', i + 1))
    if (mini) {
      if (row.length === 2) b.append(el('span', 'entry-key', shown(row[0])))
      b.append(el('b', 'entry-amount', valueWithUnit(row.at(-1), item.fields.at(-1)[2])))
    } else b.append(el('span', 'entry-title', entryName(item, row)))
    b.setAttribute('aria-label', i + 1 + '번째 입력까지 적용 · ' + entryName(item, row))
    return b
  })
  const fieldNames = item.fields.map((f) => readable(f[1])).join(' · ')
  $('entries').replaceChildren(el('p', 'cols', fieldNames), ...entries)
}
function step(i) {
  cursor = Math.min(Math.max(i, 1), history().rows.length)
  compare(false)
}
function panel(app, side, rows) {
  const card = el('article', 'panel intent side' + side)
  const caption = el('div', 'intent-title')
  caption.append(el('span', 'letter', labels[side]), el('h2', '', app.name))
  const original = el('p', 'quote', item.goals[side])
  const slot = el('div', 'output')
  const base = el('div', 'card-actions')
  const run = action(item, side, rows)
  base.append(el('span', 'minor', app.write === 'append' ? '기록 누적' : '같은 항목 교체'), run)
  card.append(caption, original, slot, base)
  return card
}
function result(slot, node, pair, side, other) {
  const { kind, value } = node,
    unit = pair.apps[side].unit
  if (kind === 'show') {
    slot.append(el('strong', 'measure', valueWithUnit(value, unit)))
    return
  }
  if (!value.length) {
    slot.append(el('p', 'empty', '해당하는 항목이 없습니다.'))
    return
  }
  if (kind === 'list') {
    const list = el('ul', 'chips')
    const remaining = other.kind === 'list' ? [...other.value] : []
    for (const v of value) {
      const i = remaining.indexOf(v)
      list.append(el('li', i >= 0 ? '' : 'diff', shown(v)))
      if (i >= 0) remaining.splice(i, 1)
    }
    slot.append(list)
    return
  }
  const table = el('table', 'readout')
  table.setAttribute('aria-label', pair.apps[side].name)
  const tr = table.createTHead().insertRow()
  for (const h of titleFor(node, pair, side)) {
    const th = el('th', '', h)
    th.scope = 'col'
    tr.append(th)
  }
  const body = table.createTBody()
  const rest = other.kind === 'table' ? [...other.value] : []
  for (const [key, v] of value) {
    const at = rest.findIndex(([k, x]) => k === key && v === x)
    const row = body.insertRow()
    if (at < 0) row.className = 'diff'
    else rest.splice(at, 1)
    const h = el('th', '', shown(key))
    h.scope = 'row'
    row.append(h, el('td', '', shown(v)))
  }
  slot.append(table)
}
function compare(rebuild) {
  if (rebuild) buildEntries()
  const { rows, distinct } = history()
  const active = rows.slice(0, cursor)
  const differs = distinct.includes(cursor)
  $('difference').textContent = '처음 결과가 달라지는 지점은 ' + distinct[0] + '번째 입력입니다.'
  $('step-count').textContent = cursor + ' / ' + rows.length
  all('.entry').forEach((b, i) => {
    b.classList.toggle('applied', i < cursor)
    b.setAttribute('aria-pressed', i + 1 === cursor)
    b.dataset.step = i + 1 === cursor ? 'now' : i + 1 < cursor ? 'done' : 'future'
  })
  $('less').disabled = cursor === 1
  $('more').disabled = cursor === rows.length
  const cards = item.apps.map((app, i) => panel(app, i, active))
  const outputs = item.apps.map((_, i) =>
    machine(item, i, active).view.find((n) => n.label === '결과')
  )
  cards.forEach((card, i) =>
    result(card.querySelector('.output'), outputs[i], item, i, outputs[1 - i])
  )
  $('compare-cards').replaceChildren(...cards)
  const detail = el(
    'span',
    '',
    differs ? '두 요청이 서로 다른 결과를 냅니다.' : '지금까지는 두 결과가 같습니다.'
  )
  if (differs) {
    const [a, b] = outputs
    const [l, r] = item.apps
    let values, subject
    if (a.kind === 'show' && b.kind === 'show') values = [a.value, b.value]
    if (a.kind === 'table' && b.kind === 'table') {
      const keys = new Set([...a.value, ...b.value].map((row) => row[0]))
      for (const key of keys) {
        const one = a.value.filter((row) => row[0] === key),
          two = b.value.filter((row) => row[0] === key)
        if (one.length === 1 && two.length === 1 && one[0][1] !== two[0][1]) {
          values = [one[0][1], two[0][1]]
          subject = key
          break
        }
      }
    }
    if (values) {
      const subjectLabel =
        subject != null
          ? (item.id === 'D05' ? '직원 ‘' + subject + '’의 환급액' : '‘' + subject + '’ 결과') +
            '  ·  '
          : ''
      detail.replaceChildren(
        subjectLabel,
        el('b', '', 'A  ' + valueWithUnit(values[0], l.unit)),
        '  /  ',
        el('b', '', 'B  ' + valueWithUnit(values[1], r.unit))
      )
    }
    if (a.kind === 'list' && b.kind === 'list') {
      const firstDifference = (x, y) => {
        const rest = y.slice()
        for (const v of x) {
          const i = rest.indexOf(v)
          if (i === -1) return v
          rest.splice(i, 1)
        }
      }
      const x = firstDifference(a.value, b.value),
        y = firstDifference(b.value, a.value)
      const unique = x ?? y
      if (unique !== undefined) {
        const times = outputs.map((n) => n.value.filter((v) => v === unique).length)
        detail.textContent =
          '‘' + shown(unique) + '’ 표시 횟수  ·  A ' + times[0] + '회  /  B ' + times[1] + '회'
      }
    }
  }
  const lead = el('strong', '', cursor + '번째 입력')
  $('insight').replaceChildren(icon('flow'), lead, detail)
  $('outcomes').replaceChildren()
  const data = experiments[item.id]
  if (data) {
    const evaluation = el('details', 'under')
    evaluation.append(el('summary', '', '기존 설계기는 두 요청을 해결했을까?'))
    evaluation.append(
      summaryTable(
        ['기준 원문', '공개판', '연구판'],
        item.apps.map((app, i) => [app.name, ...data.outcomes[i]])
      ),
      el(
        'p',
        'note',
        '기본 기록과 변형 기록에서 입력·출력 동작을 검사한 결과입니다. 위 기준 앱은 사람이 검수하기 전의 AI 작성 정답입니다.'
      )
    )
    $('outcomes').append(evaluation)
  }
}
$('less').onclick = () => step(cursor - 1)
$('more').onclick = () => step(cursor + 1)
mode('series', log, (i) => {
  log = i
  cursor = history().distinct[0]
  compare(true)
})
function summaryTable(head, rows) {
  const table = el('table', 'summary-table')
  const row = table.createTHead().insertRow()
  for (const t of head) {
    const cell = el('th', '', t)
    cell.scope = 'col'
    row.append(cell)
  }
  const body = table.createTBody()
  for (const cells of rows) {
    const tr = body.insertRow()
    const th = el('th', '', cells[0])
    th.scope = 'row'
    tr.append(th)
    for (const v of cells.slice(1)) tr.append(el('td', '', v))
  }
  return table
}
const status = {
  none: '제안 없음',
  miss: '불일치',
  hit: '통과',
  partial: '입력 누락',
  other: '다른 형식',
}
let voiceMode = 0,
  timbre = 0,
  side = 0
function startVoice() {
  const box = $('speech-body')
  const pair = listenItem
  const experiment = experiments[pair.id]
  const menu = el('div', 'controls')
  const switches = (id, items, current, onSelect) => {
    const group = el('div', 'switch')
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', id === 'tone' ? '합성 음색' : '비교할 요청')
    group.id = id
    group.append(...items.map((t) => el('button', '', t)))
    menu.append(group)
    mode(id, current, onSelect)
  }
  const response = el('div', 'voice-detail')
  const section = el('div', 'panel voice-panel')
  section.append(menu, response)
  box.replaceChildren(section)
  switches('which', voiceMode ? ['A → B', 'B → A'] : ['요청 A', '요청 B'], side, (n) => {
    side = n
    paint()
  })
  if (!voiceMode)
    switches('tone', ['음색 F5', '음색 M5'], timbre, (n) => {
      timbre = n
      paint()
    })
  function paint() {
    response.replaceChildren()
    if (voiceMode) repair(response, pair, experiment)
    else playback(response, pair, experiment)
  }
  paint()
}
function playback(parent, pair, ex) {
  const clip = ex.captures.find((x) => x.side === side && x.voice === ['F5', 'M5'][timbre])
  const steps = [...clip.changes, [clip.ms, clip.last]]
  const stage = el('div', 'transcript')
  const text = el('p', 'utterance'),
    now = el('span', 'clock'),
    label = el('b')
  const timeline = el('input', 'range')
  const header = el('div', 'tools')
  header.append(label, now)
  Object.assign(timeline, {
    type: 'range',
    min: 0,
    max: steps.length - 1,
    value: steps.length - 1,
    step: 1,
    id: 'timeline',
  })
  timeline.setAttribute('aria-label', '인식 변경 단계를 선택하세요')
  const redraw = () => {
    const i = Number(timeline.value)
    const [ms, raw] = steps[i]
    label.textContent =
      i === steps.length - 1
        ? '종료 후 인식문'
        : '중간 인식문 ' + (i + 1) + ' / ' + clip.changes.length
    now.textContent = (ms / 1000).toFixed(2) + '초'
    text.textContent = raw || '아직 인식된 말이 없습니다.'
    timeline.setAttribute('aria-valuetext', label.textContent + ' · ' + now.textContent)
  }
  timeline.oninput = redraw
  redraw()
  stage.append(
    header,
    text,
    timeline,
    el('p', 'minor', '슬라이더를 움직여 인식문이 바뀐 순서를 확인하세요.')
  )
  const truth = el('div', 'original')
  truth.append(el('h2', '', pair.apps[side].name), el('p', 'quote', pair.goals[side]))
  const results = el('div', 'voice-trace')
  const table = summaryTable(
    ['최종 동작', '공개판', '연구판', '음향 직접'],
    [['종료 후', ...clip.marks.map((k) => status[k])]]
  )
  results.append(truth, table)
  const columns = el('div', 'speech-grid')
  columns.append(stage, results)
  parent.append(
    columns,
    el(
      'p',
      'note',
      'Supertonic 2 합성 발화를 Zipformer에 80ms씩 넣은 기록입니다. 음성 파일은 포함하지 않았습니다. 각 경로의 판정은 종료 후의 앱에만 해당합니다.'
    )
  )
}
function repair(parent, pair, ex) {
  const next = 1 - side
  const events = [ex.shared, ex.tails[side], '아, 아니야.', ex.tails[next]]
  const kinds = ['공통 상황', '첫 번째 조건', '말 고침', '마지막 조건']
  const controls = el('div', 'repair-nav')
  const phrase = el('blockquote', 'utterance')
  const verdict = el('p', 'note')
  const study = el('div', 'genlet')
  study.id = 'draft'
  let m = createMachine(ex.draft)
  pair.fields.forEach((f, i) => m.set(field(f), pair.logs[0].rows[0][i]))
  const progress = el('div', 'transcript')
  progress.append(controls, phrase, verdict)
  const table = summaryTable(
    ['종료 시점', '공개판', '연구판'],
    ['plain', 'replace', 'repair'].map((kind, j) => {
      const row = ex.trials.find((x) => x.mode === kind && x.finalSide === next)
      return [
        ['바로 말함', '마지막 구절 교체', '말로 정정'][j],
        ...[row.release, row.research].map((x) =>
          x.hit ? '통과' : x.offered ? '불일치' : '제안 없음'
        ),
      ]
    })
  )
  const pairGrid = el('div', 'speech-grid')
  const guide = el('div')
  guide.append(progress, el('h2', 'subheading', '기존 설계기 결과'), table)
  const demo = el('div')
  demo.append(
    el('h2', 'subheading', '입력 보존 시연'),
    el(
      'p',
      'minor',
      '기준 앱의 예시 값을 직접 고칠 수 있습니다. 마지막 조건을 들은 뒤에만 기록합니다.'
    ),
    study
  )
  pairGrid.append(guide, demo)
  parent.append(
    pairGrid,
    el(
      'p',
      'note',
      '말 고침은 따로 작성한 모의 전사입니다. 기준 앱을 교체하는 시연과 기존 설계기의 실제 결과는 구분해 보세요. 앞 단계로 돌아가면 저장 전의 입력만 남습니다.'
    )
  )
  function jump(i) {
    if (m.view.some((x) => x.label === '결과')) m = m.fork(ex.draft)
    if (i === 3) m = renderProgram(study, pair, next, [], m)
    else {
      study.replaceChildren()
      m = programView(study, { source: ex.draft }, true, m).machine
    }
    const stage = Array.from(controls.children)
    stage.forEach((b, j) => b.setAttribute('aria-pressed', j === i))
    const prefix = events.slice(0, i).join(' ')
    phrase.replaceChildren(el('span', 'heard', prefix + (i ? ' ' : '')), el('b', '', events[i]))
    verdict.textContent = [
      '아직 계산을 정하지 않습니다.',
      '잠정 목표 · ' + pair.apps[side].name,
      '앞선 해석을 철회하고 입력을 유지합니다.',
      '확정한 목표 · ' + pair.apps[next].name,
    ][i]
  }
  kinds.forEach((t, i) => controls.append(button(t, () => jump(i), 'control')))
  jump(0)
}
mode('speech-mode', 0, (i) => {
  voiceMode = i
  startVoice()
})
const decisions = { pass: '일치', revise: '수정 필요', hold: '보류' }
let current = 0,
  dirty = false
const revealed = new Set()
const heading = () => review.rows[current]
const selectReview = (i) => {
  current = i
  displayReview()
  $('prompt').scrollIntoView({ block: 'nearest' })
}
function displayReview() {
  const r = heading(),
    choice = choices.find((c) => c.id === r.id)
  $('question-index').textContent = '표본 ' + (current + 1) + ' / ' + review.rows.length
  $('prompt').textContent = choice.text
  $('memo').value = r.note
  $('prior').disabled = current === 0
  $('later').disabled = current === review.rows.length - 1
  $('answer').hidden = !(revealed.has(r.id) || r.judgement)
  renderAnswer(choice)
  refreshProgress()
}
function renderAnswer(choice) {
  const answer = $('answer')
  $('reveal').setAttribute('aria-expanded', !answer.hidden)
  $('reveal').textContent = answer.hidden ? '기대 동작 보기' : '기대 동작 접기'
  answer.replaceChildren()
  const pair = find(choice.root)
  const reference = (side) => {
    const card = el('div', 'reference')
    const { name } = pair.apps[side]
    const row = el('div', 'tools')
    row.append(
      el('h3', '', name),
      action(pair, side, pair.logs[0].rows.slice(0, pair.logs[0].distinct[0]))
    )
    card.append(
      row,
      el('p', '', pair.goals[side]),
      el('p', 'minor', '입력 항목 · ' + pair.fields.map((f) => readable(field(f))).join(', '))
    )
    return card
  }
  answer.append(
    el(
      'h2',
      '',
      { ask: '한 가지 확인', limit: '현재 지원 범위 밖', build: '바로 설계' }[choice.action] +
        ' · ' +
        choice.root
    )
  )
  if (choice.action === 'build') answer.append(reference(choice.side))
  if (choice.action === 'ask') {
    answer.append(el('p', 'reply', choice.question))
    for (const { reply, side } of choice.branches)
      answer.append(el('p', 'spoken', '“' + reply + '”'), reference(side))
  }
  if (choice.action === 'limit')
    answer.append(
      el('p', 'reply', choice.reply),
      el('p', 'minor', '사용자가 직접 입력하기로 한 경우의 대안'),
      reference(choice.manualSide)
    )
}
function refreshProgress() {
  const stats = { pass: 0, revise: 0, hold: 0 }
  for (const r of review.rows) if (r.judgement) stats[r.judgement]++
  const n = stats.pass + stats.revise + stats.hold
  $('progress').textContent = n + ' / 60 판정'
  $('counts').textContent = Object.entries(stats)
    .map(([key, count]) => decisions[key] + ' ' + count)
    .join(' · ')
  $('unseen').disabled = n === review.rows.length
  for (const b of all('[data-judgement]')) {
    const rating = b.dataset.judgement
    const r = heading()
    b.disabled = rating ? !revealed.has(r.id) && !r.judgement : !r.judgement
    if (rating) b.setAttribute('aria-pressed', rating === r.judgement)
  }
  const buttons = all('#grid button')
  review.rows.forEach(({ judgement }, i) => {
    const b = buttons[i]
    b.dataset.rating = judgement || ''
    b.setAttribute('aria-pressed', i === current)
    b.setAttribute('aria-label', '표본 ' + (i + 1) + ' · ' + (decisions[judgement] || '미검수'))
  })
}
function changeReview() {
  dirty = true
  $('save-status').textContent = '저장하지 않은 변경 사항이 있습니다.'
}
$('grid').append(...review.rows.map((_, i) => button(i + 1, () => selectReview(i), 'grid-item')))
$('prior').onclick = () => selectReview(current - 1)
$('later').onclick = () => selectReview(current + 1)
$('unseen').onclick = () => {
  for (let i = 1; i <= review.rows.length; i++) {
    const k = (current + i) % review.rows.length
    if (!review.rows[k].judgement) {
      selectReview(k)
      return
    }
  }
}
$('reveal').onclick = () => {
  const { id } = heading()
  revealed.add(id)
  $('answer').hidden = !$('answer').hidden
  renderAnswer(choices.find((c) => c.id === id))
  refreshProgress()
}
$('memo').oninput = (e) => {
  heading().note = e.target.value
  changeReview()
}
for (const b of all('[data-judgement]'))
  b.onclick = () => {
    heading().judgement = b.dataset.judgement || null
    changeReview()
    refreshProgress()
  }
$('download').onclick = () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(review, null, 2) + '\n'], { type: 'application/json;charset=utf-8' })
  )
  const a = el('a')
  a.href = url
  a.download = 'Daero-review-' + review.version.slice(0, 8) + '.json'
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  $('save-status').textContent = '다운로드를 요청했습니다. 저장된 파일을 확인하세요.'
  dirty = false
}
$('load').onclick = () => $('load-file').click()
$('load-file').onchange = async (e) => {
  const [file] = e.target.files
  e.target.value = ''
  if (!file) return
  try {
    if (file.size > 1000000) throw Error('large')
    const imported = validateReview(await file.text(), review)
    if (dirty && !window.confirm('저장하지 않은 메모와 판정을 불러온 검수본으로 교체할까요?'))
      return
    review.rows = imported.rows
    revealed.clear()
    dirty = false
    current = Math.max(
      0,
      review.rows.findIndex((x) => !x.judgement)
    )
    displayReview()
    $('save-status').textContent = '검수본을 불러왔습니다.'
  } catch {
    $('save-status').textContent =
      '이 표본과 일치하는 검수 JSON 파일만 불러올 수 있습니다. 현재 검수본은 유지됩니다.'
  }
}
window.addEventListener('beforeunload', (e) => {
  if (dirty) {
    e.preventDefault()
    e.returnValue = true
  }
})
function initialGoals() {
  const picker = $('raw-pick')
  // Use a topic, never the hidden answer or the completed program title.
  const topics = [
    '남은 배달 음식',
    '마트 주차장',
    '옆집 공사',
    '소매 뜨개질',
    '캠핑 장비',
    '가게 유리창',
    '하천 정화',
    '샤워기',
    '카페 교대',
    '보강 수업',
    '마트 행사',
    '헌책방',
    '수선집',
    '야간 근무',
    '집과 텃밭',
    '동아리 합주',
  ]
  for (const [i, x] of originals.entries()) {
    const o = el('option', '', topics[i])
    o.value = x.id
    picker.append(o)
  }
  function reveal(show) {
    $('raw-toggle').setAttribute('aria-expanded', show)
    $('raw-toggle').textContent = show ? '후속 기대와 앱 접기' : '후속 기대와 앱 보기'
    $('raw-toggle').classList.toggle('primary', !show)
    $('raw-info').hidden = show
    $('raw-follow').hidden = $('raw-work').hidden = !show
  }
  function load(i) {
    const app = originals[(i + originals.length) % originals.length]
    picker.value = app.id
    const n = picker.selectedIndex
    $('raw-index').textContent =
      '생활 목표  /  ' + String(n + 1).padStart(2, '0') + ' · ' + originals.length
    $('raw-back').onclick = () => load(n - 1)
    $('raw-next').onclick = () => load(n + 1)
    $('raw-toggle').onclick = () => reveal($('raw-work').hidden)
    $('raw-text').textContent = app.text
    $('raw-purpose').textContent = app.purpose
    $('raw-question').textContent = app.question
      ? '확인 질문  ·  ' + app.question
      : '추가 질문 없이 설계하겠다고 판단했습니다.'
    $('raw-wish').textContent = app.wish
    $('raw-after').textContent = app.after
    $('raw-kind').textContent = app.manual ? '수동 대안' : '참고 구현'
    $('raw-boundary').textContent = app.boundary
    $('raw-contract').textContent = app.contract
    $('raw-source').textContent = app.source
    for (const node of all('#original details')) node.open = false
    const rel = app.related
    $('raw-lineage').hidden = !rel
    if (rel) {
      const why = {
        changed: '동작이 달라졌습니다.',
        specified: '조건을 더 정했습니다.',
        aligned: '핵심 동작이 같습니다.',
      }
      $('raw-link-note').textContent = why[rel.relation] + ' ' + rel.note
      $('raw-link').textContent = rel.id + ' 동작 비교로 이동'
      $('raw-link').onclick = () => {
        log = 0
        navigation('compare')
        choose(find(rel.id))
      }
    }
    const m = createMachine(app.source)
    for (const row of app.events.slice(0, app.example)) {
      app.names.forEach((k, j) => m.set(k, row[j]))
      if (!m.press(app.submit)) throw Error(app.id)
    }
    const live = $('raw-live')
    live.replaceChildren()
    programView(live, { source: app.source }, true, m)
    // A filter can have no matches even with plenty of saved records.
    const emptyMessage = {
      b16: '돌려받을 장비가 없습니다.',
      b17: '현재 설정에서는 글자가 모두 들어가지 않습니다.',
      d01: '미완료 작업이 없습니다.',
      d02: '이번 주에 남는 시간이 없습니다.',
      d03: '다른 곳에서 챙길 도구가 없습니다.',
    }[app.id]
    live.onclick = () => {
      const blank = live.querySelector('.pg-blank')
      if (blank && emptyMessage && m.read('기록').length) blank.textContent = emptyMessage
    }
    live.onclick()
    if (app.headers.length === 1) {
      for (const caption of live.querySelectorAll('.pg-value span,.pg-caption')) {
        if (caption.textContent !== '결과') continue
        caption.textContent = app.headers[0]
        caption.nextElementSibling?.setAttribute('aria-label', app.headers[0])
      }
    }
    reveal(false)
  }
  picker.onchange = () => load(picker.selectedIndex)
  load(originals.findIndex((x) => x.id === 'd03'))
}
function publishResults() {
  const { train, dev, clean, audio, turns, extra, lineage, original, latency } = report
  const pane = $('results')
  const block = (heading, table, note) => {
    const container = el('article', 'panel report')
    container.append(el('h2', '', heading), table, el('p', 'note', note))
    return container
  }
  const { gate, build } = clean
  pane.append(el('span', 'kicker', '개발 자료 · CPU 진단'), el('h1', '', '검증 결과'))
  const top = el('div', 'finding')
  top.append(
    el('b', '', gate.hit.any + ' / ' + gate.denominator),
    el(
      'p',
      '',
      '관계 설계기의 최대 네 후보 중 동작이 맞은 요청입니다. 첫 선택과 같았습니다. 기준 ' +
        gate.needed +
        '건에 미달해 순위 모델 훈련과 GPU 실험을 보류했습니다.'
    )
  )
  const grid = el('div', 'report-grid')
  grid.append(
    block(
      '제작한 기준 자료',
      summaryTable(
        ['구분', '학습', '개발'],
        [
          [
            '첫 요청',
            number.format(train.counts.build + train.counts.limit + train.counts.ask),
            dev.counts.build + dev.counts.limit + dev.counts.ask,
          ],
          ['상황', train.pairs, dev.pairs],
          ['동작', train.programs, dev.programs],
          ['독립 계산 대조', number.format(train.checks), number.format(dev.checks)],
          ['추가 입력 대조', number.format(extra.train.checks), number.format(extra.dev.checks)],
          ['검출한 오답', train.wrong, dev.wrong],
        ]
      ),
      '같은 상황에서 두 동작을 비교했습니다. 오답은 각 동작에서 두 개씩 바꿔 실행한 검사입니다. 사람 검수와 별도 최종 시험은 남아 있습니다.'
    ),
    block(
      '원문으로 만든 앱',
      summaryTable(
        ['방식', '제안', '동작 통과'],
        [
          ['공개판', build.release.offered, build.release.strict],
          ['연구판', build.research.offered, build.research.strict],
          ['관계 설계기 첫 선택', build.pool, gate.hit.first],
          ['관계 설계기 후보 전체', build.pool, gate.hit.any],
          ['같은 후보의 규칙 선택', build.pool, gate.hit.rules],
        ]
      ),
      '각각 64건입니다. 빈 후보 33건, 입력 관련 문제 19건, 계산 등 불일치 5건이 있었습니다. 확인과 미지원 32건은 별도로 보관했습니다.'
    ),
    block(
      '합성 음성으로 만든 앱',
      summaryTable(
        ['방식', '마지막 통과', '중간 불일치'],
        [
          ['공개판', audio.releaseStream.hit, audio.releaseStream.wrongPreview],
          ['연구판', audio.researchStream.hit, audio.researchStream.wrongPreview],
          ['음향 직접', audio.direct.hit, audio.direct.wrongPreview],
        ]
      ),
      '64개 목표의 두 음색, 총 128건입니다. 중간 불일치는 최종 동작을 충족하지 않는 초안이 한 번이라도 보인 발화 수입니다. 합성 음성의 결과입니다.'
    ),
    block(
      '마지막 조건을 정정할 때',
      summaryTable(
        ['모의 전사', '공개판', '연구판'],
        [
          ['바로 말함', turns.release.plain.hit, turns.research.plain.hit],
          ['마지막 구절 교체', turns.release.replace.hit, turns.research.replace.hit],
          ['말로 정정', turns.release.repair.hit, turns.research.repair.hit],
        ]
      ),
      '같은 개발 목표 64개에 맞게 별도로 쓴 말투입니다. 종결 후 통과한 건수이며 합성 음성의 원문과 다릅니다.'
    )
  )
  grid.append(
    block(
      '처음 한 말과 파생 자료',
      summaryTable(
        ['분류', '건수'],
        [
          ['핵심 동작 일치', lineage.aligned],
          ['조건 구체화', lineage.specified],
          ['동작 변경', lineage.changed],
          ['첫마디만 읽고 추가 질문', original.initial.ask + ' / ' + original.goals],
          ['별도 예제의 독립 계산 대조', number.format(original.checks)],
        ]
      ),
      '생활 목표에서 파생한 80건을 후속 기대와 대조한 AI 검토입니다. 원래 첫마디에는 파생 앱을 정답으로 붙이지 않습니다. 첫마디 예제 16개 중 1개는 수동 대안입니다.'
    ),
    block(
      '종료부터 코드 준비까지',
      summaryTable(
        ['p95', '수동 종료', '자동 종료'],
        [
          ['공개판', 'release'],
          ['연구판', 'research'],
          ['음향 직접', 'direct'],
        ].map(([name, key]) => [
          name,
          Math.round(latency.full[key].latencyMs.p95) + ' ms',
          number.format(Math.round(latency.auto[key].endAfterFileMsIfComplete.p95)) + ' ms',
        ])
      ),
      '수동은 전체 128건에서 종료 신호 이후, 자동은 끝까지 받은 115건에서 파일 끝부터 무음 대기를 포함한 추정치입니다. 13건은 중간에 끊겼습니다. 실제 기기 화면 표시는 제외했습니다.'
    )
  )
  pane.append(
    top,
    grid,
    el(
      'p',
      'note',
      '기준 앱은 AI가 작성하고 Daero 실행 결과를 별도 Python 계산과 대조했습니다. 기존 설계기의 성공은 입력과 출력을 고정해 비교한 동작 기준입니다. 디자인과 사람의 만족도는 포함하지 않습니다.'
    )
  )
}
decorate()
initialGoals()
publishResults()
for (const b of all('nav button')) b.onclick = () => navigation(b.dataset.view)
navigation('compare')
