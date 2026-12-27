import { portable, downloadHTML } from './portable.js'
import { createSession } from './session.js'
import { encodeLine } from './lines.js'
import { createLab } from './lab.js'
import { plan } from './plan.js'
import { createBook } from './book.js'
import { valid } from './schema.js'
import { button, el, createRenderer } from './widgets.js'
import { icon } from './icons.js'

const $ = (s) => document.querySelector(s)
for (const span of document.querySelectorAll('[data-icon]'))
  span.replaceWith(icon(span.dataset.icon))
const { render } = createRenderer($('#surface'))
const book = createBook({
  modal,
  close: () => dialog.close(),
  applied(aliases) {
    message(
      aliases.length
        ? '내 레시피를 적용했어요. 등록한 표현 ' + aliases.length + '개를 입력하거나 말해 보세요.'
        : '내 레시피를 비웠어요.'
    )
    input.focus()
    input.select()
  },
})
const session = createSession({ planner: book.planner, guard: book.guard })
const lab = createLab()
const input = $('#text')
const examples = [
  ['timer', '집중 타이머', '25분 집중, 5분 휴식 타이머'],
  ['checklist', '체크리스트', '장보기 체크리스트에 우유, 달걀, 빵 넣어 줘'],
  ['coins', '더치페이', '86,000원 4명이서 더치페이'],
  ['counter', '물 마시기', '물 8잔 마시기 카운터'],
  ['tracker', '지출 기록', '지출 기록 만들어 줘'],
  ['calculator', '계산기', '주문 계산기: 단가 4500원 × 수량 12개 - 쿠폰 500원'],
]
let saved = { text: '', specs: [] }
let current = [],
  history = [],
  draft = false
let request,
  speech,
  revision = 0
const dialog = $('dialog')
function modal(title, ...children) {
  $('.dialog-head h2').textContent = title
  $('#body').replaceChildren(...children)
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
$('#close').onclick = () => dialog.close()
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close()
}
dialog.addEventListener('close', () => {
  if (!dialog.open) $('#body').replaceChildren()
})
$('#help').onclick = () => {
  const personal = button('book', '내 레시피 편집', () => book.open(), 'secondary')
  const actions = el('div', 'row')
  actions.append(personal)
  modal('사용 가이드', actions, $('#guide').content.cloneNode(true))
}
$('#history').onclick = () => {
  const entries = history.map((entry) =>
    button(
      'history',
      entry.text,
      () => {
        dialog.close()
        execute(entry.text, entry.specs)
      },
      'history-item'
    )
  )
  modal(
    '요청 기록',
    el('p', null, '이 탭에서 확정한 최근 요청을 다시 엽니다. 도구의 입력값은 공유됩니다.'),
    ...entries
  )
}
$('#code').onclick = () => {
  const shown = current
  const pre = el('pre', null, JSON.stringify(shown, null, 2))
  const format = button('code', '짧은 형식 보기', () => {
    const concise = format.textContent === '짧은 형식 보기'
    pre.textContent = concise ? shown.map(encodeLine).join('\n') : JSON.stringify(shown, null, 2)
    format.textContent = concise ? 'JSON 보기' : '짧은 형식 보기'
    copy.textContent = '복사'
  })
  const copy = button(
    null,
    '복사',
    async () => {
      try {
        await navigator.clipboard.writeText(pre.textContent)
        copy.textContent = '복사 완료'
      } catch {
        window.getSelection().selectAllChildren(pre)
        copy.textContent = '선택한 내용을 복사해 주세요'
      }
    },
    'secondary'
  )
  const open = button(
    'expand',
    '앱만 열기',
    () => {
      const url = new URL(location.href)
      url.hash = 'app=' + encodeURIComponent(JSON.stringify(shown))
      window.open(url, '_blank', 'noopener,noreferrer')
    },
    'secondary'
  )
  const buttons = el('div', 'row')
  const save = button(
    'download',
    'HTML 저장',
    async () => {
      save.disabled = true
      try {
        downloadHTML(await portable(shown))
        save.textContent = 'HTML 다운로드 완료'
      } catch {
        save.textContent = '다시 시도'
      } finally {
        save.disabled = false
      }
    },
    'secondary'
  )
  buttons.append(copy, open, format)
  if (shown.length)
    buttons.append(
      save,
      button('book', '레시피 만들기', () => book.open(shown), 'secondary')
    )
  modal(
    '앱 명세',
    el(
      'p',
      null,
      '새 탭에서 앱만 열고 북마크할 수 있어요. URL에 아래 구성과 초기 항목이 포함됩니다. HTML 파일은 서버 없이 열 수 있습니다. 두 방식 모두 도구에서 직접 입력한 데이터는 옮기지 않습니다.'
    ),
    pre,
    buttons
  )
}
$('#metric').onclick = () =>
  modal(
    '화면 반영 시간',
    el(
      'p',
      null,
      '최근에 해석한 입력을 처리하기 시작한 시점부터 화면을 갱신하고 두 번째 애니메이션 프레임에 도달하기까지의 시간입니다. 화면 표시 시점의 근삿값입니다.'
    ),
    el(
      'p',
      null,
      '음성 인식, 초기 페이지 로딩, 이미지 디코딩 완료는 측정하지 않습니다. AI로 생성할 때는 첫 구성 요소가 도착하기까지의 대기 시간도 포함합니다.'
    )
  )
$('#expand').onclick = () => {
  const big = document.body.classList.toggle('big')
  const b = $('#expand')
  b.replaceChildren(icon(big ? 'shrink' : 'expand'))
  b.title = big ? '원래 크기로' : '크게 보기'
  b.setAttribute('aria-label', b.title)
  window.scrollTo(0, 0)
}
function message(text = '') {
  $('#message').textContent = text
  $('#message').hidden = !text
}
function stop() {
  request?.abort()
  if (request) $('#ai').textContent = 'AI로 생성'
  request = null
  const previous = speech
  speech = null
  previous?.abort()
  $('#prompt').classList.remove('listening')
  $('#mic').setAttribute('aria-pressed', false)
  message()
}
function paint(specs, start = performance.now(), measure = true) {
  render(specs, session.state.committed)
  current = specs
  $('#empty').hidden = specs.length !== 0
  const ledger = specs.find((s) => s.type === 'tracker')
  const canLink = ledger?.fields.some(
    (f) => f.label === '금액' && f.kind === 'number' && (!f.unit || f.unit === '원')
  )
  const add =
    canLink && !specs.some((s) => s.type === 'split')
      ? '금액 합계를 4명이서 정산해 줘'
      : !specs.some((s) => s.type === 'checklist')
        ? '체크리스트도 추가해 줘'
        : !specs.some((s) => s.type === 'notes')
          ? '메모장도 추가해 줘'
          : specs.some((s) => s.type === 'timer')
            ? '10분으로 바꿔 줘'
            : '10분 타이머도 추가해 줘'
  $('#follow').replaceChildren('“' + add + '”', icon('enter'))
  $('#follow').onclick = () => execute(add, plan(add, current))
  $('#tip').hidden = !specs.length
  for (const [i, b] of [...$('#examples').children].entries()) {
    const type = examples[i][0] === 'coins' ? 'split' : examples[i][0]
    b.setAttribute(
      'aria-pressed',
      specs.some((s) => s.type === type)
    )
  }
  if (!measure) return
  const seq = ++revision
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (seq === revision) $('#ms').textContent = Math.round(performance.now() - start) + ' ms'
    })
  )
}
function remember(text, specs) {
  draft = false
  saved = { text, specs }
  history = [saved, ...history.filter((h) => h.text !== text)].slice(0, 20)
}
function execute(text, specs) {
  const start = performance.now()
  stop()
  input.value = text
  paint(session.replace(specs ?? plan(text, [])).visible, start)
  remember(text, current)
}
function restore() {
  stop()
  session.cancel()
  input.value = saved.text
  draft = false
  paint(saved.specs)
}
function update(commit = false) {
  const start = performance.now()
  const text = input.value.trim()
  const turn = session.active || session.begin({ policy: 'eager' })
  const result = commit ? turn.commit(text) : turn.preview(text)
  draft = true
  paint(result.visible, start, result.phase === 'committed' || result.phase === 'preview')
  if (result.phase === 'unrecognized') {
    message('이 요청은 로컬 규칙으로 해석하지 못했어요. 가이드의 예시를 확인해 주세요.')
  } else if (commit) remember(text, result.visible)
}
for (const [name, label, text] of examples) {
  $('#examples').append(button(name, label, () => execute(text), name))
}
input.onfocus = () => {
  if (!draft) input.select()
}
input.oninput = () => {
  if (speech || request) session.cancel()
  stop()
  update()
}
$('#prompt').onsubmit = (e) => {
  e.preventDefault()
  stop()
  if (!draft && saved.text === input.value) {
    session.cancel()
    paint(saved.specs)
  } else update(true)
  input.select()
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || dialog.open || e.isComposing) return
  if (!$('#lab').hidden) $('#back').click()
  else if (document.body.classList.contains('big')) $('#expand').click()
  else restore()
})

const localVoice = document.documentElement.hasAttribute('data-local-voice')
if (localVoice) $('#status').lastChild.textContent = '기기 내 음성'
window.addEventListener('pagehide', () => {
  if (speech || request) restore()
})

$('#mic').onclick = () => {
  if (speech) {
    speech.stop()
    return
  }
  stop()
  const API = localVoice
    ? window.GenletLocalSpeech
    : window.SpeechRecognition || window.webkitSpeechRecognition
  if (!API)
    return message(
      '이 브라우저는 음성 인식을 지원하지 않아요. 키보드로 입력하거나 Chrome에서 열어 주세요.'
    )
  session.begin({ policy: 'guarded' })
  paint(saved.specs, performance.now(), false)
  const rec = new API()
  rec.lang = 'ko-KR'
  rec.interimResults = true
  speech = rec
  rec.onresult = (e) => {
    if (speech !== rec) return
    const results = Array.from(e.results)
    input.value = results
      .map((r) => r[0].transcript)
      .join(' ')
      .trim()
    if (results.length && results.every((r) => r.isFinal)) {
      stop()
      update(true)
    } else update()
  }
  rec.onerror = (e) => {
    if (speech !== rec) return
    restore()
    message(
      ['not-allowed', 'service-not-allowed'].includes(e.error)
        ? '마이크 권한을 확인해 주세요. 미리 보기에서는 음성 인식이 제한될 수 있어요.'
        : '음성을 인식하지 못했어요. 마이크와 연결을 확인하거나 직접 입력해 주세요.'
    )
  }
  rec.onend = () => {
    if (speech === rec) restore()
  }
  $('#prompt').classList.add('listening')
  $('#mic').setAttribute('aria-pressed', true)
  if (localVoice) {
    message('기기 내 음성 인식을 준비 중이에요.')
    rec.onstart = () => {
      if (speech === rec) message('듣고 있어요. 이 기기에서만 음성을 처리해요.')
    }
  } else message('듣고 있어요. 음성은 브라우저의 인식 서비스로 전송될 수 있어요.')
  try {
    rec.start()
  } catch {
    restore()
    message('음성 인식을 시작할 수 없어요.')
  }
}

if (location.protocol !== 'file:' && !document.querySelector('[data-static]'))
  fetch('./config')
    .then((r) => r.json())
    .then(({ ai }) => {
      $('#ai').hidden = !ai
      if (ai) $('#status').lastChild.textContent = 'AI 사용 가능'
    })
    .catch(() => {})
$('#ai').onclick = async () => {
  if (request) return restore()
  const text = input.value.trim()
  if (!text) return message('요청을 입력해 주세요.')
  stop()
  const turn = session.begin()
  paint(saved.specs, performance.now(), false)
  const controller = new AbortController()
  request = controller
  $('#ai').textContent = '생성 취소'
  message('모델이 앱을 구성하고 있어요.')
  const start = performance.now()
  try {
    const res = await fetch('./generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, previous: saved.specs }),
      signal: controller.signal,
    })
    if (!res.ok) throw new Error()
    const specs = []
    let pending = '',
      done = false
    for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
      if (request !== controller) return
      const lines = (pending + chunk).split('\n')
      pending = lines.pop()
      for (const line of lines) {
        const packet = JSON.parse(line)
        if (done || packet.error) throw new Error()
        if (packet.done) {
          done = true
          continue
        }
        specs.push(packet.spec)
        if (!valid(specs)) throw new Error()
        paint(turn.stage(specs).visible, start, specs.length === 1)
      }
    }
    if (request !== controller) return
    if (!done || !specs.length || pending) throw new Error()
    remember(text, turn.finish(specs).visible)
    stop()
  } catch {
    if (request !== controller) return
    stop()
    turn.cancel()
    draft = true
    paint(saved.specs)
    message('생성에 실패해 직전 구성으로 돌아갔어요. 모델 설정과 연결을 확인해 주세요.')
  }
}
function navigate() {
  const showLab = location.hash === '#lab'
  if (showLab) {
    if (speech || request) restore()
    if (document.body.classList.contains('big')) $('#expand').click()
    lab.open()
  } else lab.close()
  document.body.classList.toggle('inlab', showLab)
  $('#editor').hidden = showLab
  $('#lab').hidden = !showLab
  if (showLab) $('#back').focus({ preventScroll: true })
  window.scrollTo(0, 0)
}
$('#lab-link').onclick = () => {
  location.hash = 'lab'
}
$('#back').onclick = () => {
  location.hash = ''
}
window.addEventListener('hashchange', navigate)
function boot() {
  if (location.hash.startsWith('#app=')) {
    try {
      const specs = JSON.parse(decodeURIComponent(location.hash.slice(5)))
      if (!valid(specs)) throw new Error()
      execute('저장한 앱', specs)
      $('#expand').click()
      return
    } catch {
      execute(examples[0][2])
      message('유효한 앱 구성이 아니어서 기본 예시를 열었어요.')
      return
    }
  }
  execute(examples[0][2])
  if (location.hash === '#lab') navigate()
}
boot()
