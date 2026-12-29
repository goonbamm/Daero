// Only imported by the opt-in /check page. The microphone sends ordinary PCM
// and the stop signal. Reference objectives never leave this browser.
import { grade } from './grade.mjs'

const goals = [
  [
    '팀별 점수 합계',
    '각 팀이 얻은 점수를 모두 더한 결과가 필요합니다.',
    ['점수', true, 'sum', 'none', 0],
  ],
  [
    '건당 평균 지출',
    '전체 지출을 기록할 때 한 번에 쓴 금액의 평균이 궁금합니다.',
    ['금액', false, 'mean', 'none', 0],
  ],
  [
    '중간에 있는 점수',
    '점수를 작은 순서로 정렬했을 때 가운데 오는 값인 중앙값이 필요합니다.',
    null,
  ],
  [
    '가장 무거운 짐',
    '20kg 이상인 짐만 골라 각 팀에서 가장 무거운 짐의 무게를 알고 싶습니다.',
    ['무게', true, 'high', 'ge', 20],
  ],
  [
    '긴 작업의 평균 시간',
    '10분을 넘긴 작업만 모아 평균 시간을 알고 싶습니다. 10분은 뺍니다.',
    ['시간', false, 'mean', 'gt', 10],
  ],
  ['다음 주 산책', '다음 주 비가 오지 않는 날에 맞춰 반려견 산책 일정을 짜고 싶습니다.', null],
  [
    '큰 금액만 합산',
    '20원을 넘는 건만 골라 총액을 알고 싶습니다. 20원은 뺍니다.',
    ['금액', false, 'sum', 'gt', 20],
  ],
  [
    '팀별 평균 점수',
    '10점 이상을 받은 사람만 모아 팀별 평균 점수를 알고 싶습니다.',
    ['점수', true, 'mean', 'ge', 10],
  ],
  ['팀마다 다른 두 값', '각 팀에서 가장 긴 시간과 가장 짧은 시간의 차이가 궁금합니다.', null],
  [
    '최장 소요 시간',
    '모든 기록 중 시간이 가장 오래 걸린 경우의 소요 시간을 알고 싶습니다.',
    ['시간', false, 'high', 'none', 0],
  ],
  [
    '팀별 짐 무게',
    '짐을 나눠 들었을 때 팀마다 배정된 무게가 총 얼마인지 알고 싶습니다.',
    ['무게', true, 'sum', 'none', 0],
  ],
  ['마지막 세 경기', '팀마다 가장 최근 세 경기에 한정해 평균 점수를 알고 싶습니다.', null],
]
const methods = { scope: '새 직접', agreement: '직전 직접', text: '전사 후 설계' }
const labels = {
  solved: '통과',
  wrong: '오답',
  held: '보류',
  outside: '잘못 실행',
  other: '별도 제안',
}
const totals = Object.fromEntries(
  Object.keys(methods).map((name) => [
    name,
    {
      solved: 0,
      wrong: 0,
      held: 0,
      outsideApps: 0,
      alternative: 0,
    },
  ])
)
const $ = (id) => document.getElementById(id)
let position = 0,
  answered = false,
  busy = false
const summary = () => {
  const n = position + Number(answered)
  const supported = goals.slice(0, n).filter((x) => x[2]).length
  return { format: 'daero-local-check-1', n, supported, outside: n - supported, methods: totals }
}
const node = (tag, id, content) => {
  const el = document.createElement(tag)
  if (id) el.id = id
  if (content) el.textContent = content
  return el
}

export function complete() {
  return answered
}

function displayCard() {
  const [title, goal] = goals[position]
  $('goal-number').textContent = '목표 ' + (position + 1) + ' / ' + goals.length
  $('goal-name').textContent = title
  $('goal-detail').textContent = goal
  const markers = [...$('check-progress').children]
  markers.forEach(
    (x, i) =>
      (x.className =
        i < position || (i === position && answered) ? 'done' : i === position ? 'now' : '')
  )
}

export function controls(running) {
  busy = running
  $('example').hidden = true
  $('reset').hidden = true
  if (answered) $('mic').hidden = true
  // controls() also runs before the optional panel has been constructed.
  if ($('check-next')) {
    $('check-next').hidden = running || !answered || position === goals.length - 1
    $('check-save').disabled = running
  }
}

export function score(packet) {
  if (answered || !packet.final || !packet.comparison) throw Error('Invalid check response')
  const target = goals[position][2]
  const input = {
    scope: packet.source,
    agreement: packet.comparison.previous,
    text: packet.comparison.text,
  }
  const verdicts = {}
  for (const [key, source] of Object.entries(input)) {
    const other = key === 'text' && packet.comparison.other
    const pass = grade(source, target).pass
    const verdict = other
      ? 'other'
      : source === null
        ? 'held'
        : !target
          ? 'outside'
          : pass
            ? 'solved'
            : 'wrong'
    const t = totals[key]
    if (target) t[verdict === 'other' ? 'held' : verdict]++
    if (verdict === 'outside') t.outsideApps++
    if (other) t.alternative++
    verdicts[key] = verdict
  }
  answered = true
  const { supported, outside } = summary()
  for (const key of Object.keys(methods)) {
    const v = verdicts[key]
    const cell = $('verdict-' + key)
    cell.textContent = labels[v]
    cell.className = v
    $('solved-' + key).textContent = supported ? totals[key].solved + ' / ' + supported : '–'
    $('outside-' + key).textContent = outside ? totals[key].outsideApps + ' / ' + outside : '–'
  }
  $('check-result').hidden = false
  const done = position === goals.length - 1
  $('check-last').textContent =
    (done ? '검사 완료 · ' : '') +
    (position + 1) +
    '번 결과 · ' +
    (target ? '지원 목표' : '지원 범위 밖')
  displayCard()
  controls(busy)
}

function table() {
  const t = node('table')
  const header = t.createTHead().insertRow()
  for (const title of ['설계 방식', '이번 결과', '지원 통과', '범위 밖 실행']) {
    const th = node('th', null, title)
    th.scope = 'col'
    header.append(th)
  }
  const body = t.createTBody()
  for (const [key, label] of Object.entries(methods)) {
    const row = body.insertRow()
    const th = node('th', null, label)
    th.scope = 'row'
    row.append(th)
    for (const name of ['verdict', 'solved', 'outside']) row.append(node('td', name + '-' + key))
  }
  return t
}

export function prepare() {
  const style = node('link')
  style.rel = 'stylesheet'
  style.href = '/check.css'
  document.head.append(style)
  document.title = 'Daero · 내 목소리로 비교'
  document.querySelector('.context').textContent = '내 목소리로 비교'
  $('headline').textContent = '한 번 말하고 세 결과 비교하기'
  document.querySelector('.intro').textContent =
    '아래 목표를 평소 쓰는 말로 부탁해 보세요. 같은 음성을 이 컴퓨터에서 전사해 비교합니다. 녹음과 인식문은 저장하지 않습니다.'
  document.querySelector('fieldset').hidden = true
  document.querySelector('.guide').hidden = true
  $('result-heading').textContent = '새 직접 모델의 실행 화면'
  $('empty-copy').textContent = '말하는 동안 열리는 입력란과 계산을 여기서 확인할 수 있습니다.'
  const card = node('section', 'check-card')
  card.setAttribute('aria-live', 'polite')
  const progress = node('div', 'check-progress')
  for (const _ of goals) progress.append(node('i'))
  card.append(
    progress,
    node('div', 'goal-number'),
    node('h2', 'goal-name'),
    node('p', 'goal-detail')
  )
  const next = node('button', 'check-next', '다음 목표 →')
  next.type = 'button'
  next.className = 'lead'
  next.onclick = () => {
    if (busy || !answered || position === goals.length - 1) return
    position++
    answered = false
    displayCard()
    controls(false)
    $('mic').hidden = false
    $('mic').disabled = false
    $('mic').focus()
  }
  document.querySelector('.actions').append(next)
  const result = node('section', 'check-result')
  result.hidden = true
  const row = node('div', 'check-heading')
  const save = node('button', 'check-save', '집계 저장')
  save.type = 'button'
  save.onclick = () => {
    const report = JSON.stringify(summary(), null, 2) + '\n'
    const url = URL.createObjectURL(new Blob([report], { type: 'application/json' }))
    const anchor = node('a')
    anchor.href = url
    anchor.download = 'daero-check.json'
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  const last = node('h2', 'check-last')
  last.setAttribute('role', 'status')
  row.append(last, save)
  result.append(
    row,
    table(),
    node(
      'p',
      null,
      '지원 통과는 실행 검사를 통과한 수입니다. 범위 밖 실행은 적을수록 좋습니다. 보류와 별도 제안은 해결로 세지 않습니다. 집계에는 건수만 담습니다.'
    )
  )
  const recorder = document.querySelector('.recorder')
  recorder.before(card)
  recorder.after(result)
  displayCard()
  controls(false)
}
