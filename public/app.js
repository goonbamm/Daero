import { showProcess } from './process-view.js'
import { openResident, residentResponse } from './resident.js'
import { missingCapability } from './capabilities.js'
import { portable, downloadHTML } from './portable.js'
import { createSession } from './session.js'
import { encodeLine } from './lines.js'
import { createLab } from './lab.js'
import { plan } from './plan.js'
import { amountsIn, missingAmounts, trailingHypothesis } from './ground.js'
import { designGoal } from './goals.js'
import { describeQuery } from './query.js'
import {
  changedSpokenFact,
  clippedQuestion,
  competingDraft,
  confirmsDraft,
  confirmsPrice,
  preferOutline,
} from './outline-review.js'
import { readable } from './program-view.js'
import { createBook } from './book.js'
import { book as recordPlan, previewBook, preferBook } from './record-review.js'
import { valid, proposalFor } from './schema.js'
import { button, el, createRenderer } from './widgets.js'
import { createMachine, programLimit } from './program.js'
import { synthesize } from './synthesis.js'
import { answerExample } from './induce.js'
import { createPrefill } from './prefill.js'
import { aheadOfFinal, confirmedChunks } from './anticipate-stream.js'
import { speechClock } from './speech-clock.js'
import {
  directionOnly,
  fieldNames,
  preferReview,
  preferWords,
  preferCalculation,
  questionFragment,
} from './question-review.js'
import { icon } from './icons.js'

const $ = (s) => document.querySelector(s)
for (const span of document.querySelectorAll('[data-icon]'))
  span.replaceWith(icon(span.dataset.icon))
const { render, hasEditedDraft } = createRenderer($('#surface'))
const ordinaryBook = createBook({
  modal,
  close: () => dialog.close(),
  applied(aliases) {
    book.disableForRecipes?.(aliases.length > 0)
    message(
      aliases.length
        ? '내 레시피를 적용했어요. 등록한 표현 ' + aliases.length + '개를 입력하거나 말해 보세요.'
        : '내 레시피를 비웠어요.'
    )
    input.focus()
    input.select()
  },
})
const book = typeof withTransformer === 'function' ? withTransformer(ordinaryBook) : ordinaryBook
// Learn exact, successful standalone model requests only in this tab. Never
// reuse an edit against a different base. A new explicit model call bypasses
// this map. A personal recipe takes precedence over a model result.
const generated = new Map()
const cached = (text) => ($('#context').checked ? null : generated.get(text.trim().normalize()))
const planner = (text, base) =>
  book.planner(text, base) ??
  cached(text) ??
  (typeof TINY_PLANNER === 'function' ? TINY_PLANNER(text) : null)
const interimPlanner = (text, base) =>
  cached(text) ? planner(text, base) : book.interimPlanner(text, base)
const session = createSession({ planner, interimPlanner, guard: book.guard })
const lab = createLab()
const input = $('#text')
const early = createPrefill($('#early'))
const examples = [
  ['timer', '집중 타이머', '25분 집중, 5분 휴식 타이머'],
  ['checklist', '체크리스트', '장보기 체크리스트에 우유, 달걀, 빵 넣어 줘'],
  ['coins', '더치페이', '86,000원 4명이서 더치페이'],
  ['counter', '물 마시기', '물 8잔 마시기 카운터'],
  ['tracker', '지출 기록', '지출 기록 만들어 줘'],
  ['calculator', '계산기', '주문 계산기: 단가 4500원 × 수량 12개 - 쿠폰 500원'],
]
const goals = [
  ['bike', '자전거 자금', '90일 안에 자전거 살 돈 45만 원을 모으고 싶어'],
  ['bag', '여행비 정산', '친구들이랑 여행 왔는데 누가 얼마를 냈는지 너무 헷갈려.'],
  ['fridge', '냉장고', '냉장고에 있는 음식들이 자꾸 상해서 버리게 돼.'],
  ['pill', '반려견 약', '우리 강아지가 약을 먹었는지 가족끼리 자꾸 헷갈려.'],
  ['coffee', '대기 시간', '어느 카페의 평균 대기 시간이 가장 짧을까?'],
  ['calculator', '공동 주문', '단가와 수량에 배송비도 포함해서 똑같이 나누면 얼마야?'],
]
const ideas = [
  ['history', '설거지 당번', '식구들이 설거지 당번을 공평하게 맡았으면 좋겠어'],
  ['calculator', '축제 장사', '축제 때 레모네이드를 몇 잔 팔아야 본전일까?'],
  ['checklist', '빌려준 물건', '친구들에게 빌려준 물건을 자꾸 까먹어'],
  ['graph', '성장 관찰', '창가의 바질이 얼마나 자라는지 궁금해'],
  ['history', '접시 불량률', '공방별로 구운 접시 중 금이 간 비율이 가장 낮은 곳은?'],
  ['timer', '인쇄 수량', '3분에 7장씩 인쇄하면 2시간 30분 동안 몇 장?'],
  [
    'calculator',
    '컵 포장',
    '공방에서 컵을 8개씩 넣어 6상자 포장했어요. 그중 5개가 깨졌다면 온전한 컵은 몇 개일까요?',
  ],
  ['tracker', '상품 조회', '파란 제품 중 재고가 열 개 미만인 상품의 이름을 보고 싶어.'],
  ['notes', '비 오는 날', '비 오는 날에 내가 평균 몇 걸음이나 걸었을까?'],
  ['rows', '유리 공예', '재질이 유리인 컵만 제작자별로 두께 평균이랑 무게 최댓값을 보고 싶어'],
  ['wave', '온실 습도', '온실별로 습도가 가장 일정한 곳을 찾고 싶어'],
  [
    'spark',
    '유리 공방',
    '유리 공방: 유리 24개로 시작해. 성형 버튼을 누르면 유리가 3 이상일 때만 유리를 3개 쓰고 고리가 1 늘어. 매출은 고리 곱하기 4500. 유리가 6 이하면 재료 보충 표시',
  ],
  ['tracker', '빛의 패턴', '빛의 패턴: 5행 9열 격자에서 누른 칸과 상하좌우를 반전해 줘'],
  [
    'wave',
    '파도 관측',
    '파도 관측: 높이 2, 관측 버튼을 누르면 높이를 기록에 추가하고 기록을 그래프로 보여 줘',
  ],
  [
    'calculator',
    '예시로 가르치기',
    '증폭기: 가속 버튼을 누르면 세기가 1에서 3, 3에서 7, 7에서 15로 바뀌어.',
  ],
  [
    'spark',
    '거울 실험',
    '거울 실험: 동쪽 27, 북쪽 38. 그림을 누르면 동쪽과 북쪽에 좌표를 저장해. 가로 동쪽 세로 북쪽에 반지름 6인 파란 원을 그려. 가로 100 빼기 동쪽 세로 북쪽에 반지름 6인 보라색 원을 그려.',
  ],
]
let worker = false,
  resident = null,
  provider = false
let followUp
const reply = (value) => followUp && answerExample(followUp.text, followUp.question, value)
const privacy = () =>
  resident
    ? '이 브라우저의 모델을 사용합니다. 이 탭의 입력 기록이나 이전 대화는 모델에 전달하지 않습니다. 음성 인식은 선택한 서비스의 별도 설정을 따릅니다.'
    : $('#ai').hidden
      ? '현재 모델이 연결되지 않았습니다. 지원하는 문장과 직접 쓴 규칙은 브라우저 안에서 실행합니다.'
      : (worker
          ? '자유 요청을 제출하면 이 서버에서 실행되는 모델이 처리합니다. 별도 모델 API를 호출하지 않습니다.'
          : 'AI로 생성을 누르면 요청을 설정된 모델 API로 보냅니다.') +
        ' AI로 현재 앱 수정을 선택하면 이전 프로그램 정의도 보냅니다. 조작 중 입력한 메모나 동작 결과는 포함하지 않습니다. 이 탭에서는 AI가 새로 만든 최근 앱 20개까지 같은 요청으로 다시 열 수 있습니다.'
function resize() {
  if (CSS.supports('field-sizing', 'content')) return
  input.style.height = 'auto'
  input.style.height = Math.min(input.scrollHeight + 2, 176) + 'px'
}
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
  if (!dialog.open) {
    $('#body').replaceChildren()
    dialog.classList.remove('source-open')
  }
})
$('#help').onclick = () => {
  const personal = button('book', '내 레시피 편집', () => book.open(), 'secondary')
  const actions = el('div', 'row')
  actions.append(personal)
  modal('사용 가이드', actions, $('#guide').content.cloneNode(true))
  $('#ai-privacy').textContent = privacy()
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
    el(
      'p',
      null,
      '이 탭에서 확정한 최근 요청을 다시 엽니다. 문장 계산기와 기록장은 요청별로 입력값을 따로 유지합니다.'
    ),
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
let lastSpeech,
  micTurn = 0
function soundDetails() {
  if (!lastSpeech) return []
  const relative = (value) =>
    value === 0
      ? '동시'
      : Math.abs(value).toLocaleString('ko-KR') + 'ms ' + (value < 0 ? '전' : '후')
  const times = [
    ['첫 조작 가능', lastSpeech.first],
    ['최종 규칙으로 조작 가능', lastSpeech.stable],
    ['음성 확정', lastSpeech.confirmed],
  ]
  return [
    el('h3', null, '최근 음성 요청 · 마지막 소리 기준'),
    ...times.map(([name, value]) => el('p', 'voice-reading', name + ' · ' + relative(value))),
    el(
      'p',
      null,
      '브라우저가 마지막으로 받은 큰 소리를 말끝으로 추정합니다. 배경 소음과 기기 지연에 따라 달라져요. 두 번째 화면 갱신에서 입력란이나 버튼이 활성화됐는지 확인하며, 제목을 뺀 규칙이 바뀌면 최종 시점을 다시 잽니다. 계산이 맞는지는 직접 확인하세요.'
    ),
  ]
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
      '위 시간은 음성 인식과 초기 페이지 로딩 시간을 제외합니다. AI로 생성할 때는 첫 구성 요소가 도착하기까지의 대기 시간도 포함합니다.'
    ),
    ...soundDetails()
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
  if (request) {
    clearInterval(request.progress)
    $('#generation-elapsed').hidden = true
    $('#ai').replaceChildren(icon('spark'), 'AI로 생성')
    $('#context').disabled = false
  }
  request = null
  const previous = speech
  speech = null
  clearTimeout(previous?.genletTimer)
  previous?.ahead?.cancel()
  previous?.abort()
  $('#continuous').disabled = false
  $('#prefill').disabled = false
  $('#ahead').disabled = false
  $('#speech-language').disabled = false
  $('#prompt').classList.remove('listening')
  $('#mic').setAttribute('aria-pressed', false)
  message()
}
// Inspect the same in-memory proposal as the renderer. Switching views
// must not re-plan a goal or replace a user's current VM and inputs.
const processView = $('#process-view')
let displayedRequest = ''
function refreshProcess() {
  if (processView.hidden) return
  showProcess(processView, current, displayedRequest, session.state.phase)
}
function inspect(enabled) {
  processView.hidden = !enabled
  $('#live-view').hidden = enabled
  $('#live').setAttribute('aria-pressed', String(!enabled))
  $('#process').setAttribute('aria-pressed', String(enabled))
  if (enabled) refreshProcess()
}
$('#live').onclick = () => inspect(false)
$('#process').onclick = () => inspect(true)
let lastGoal
function paint(specs, start = performance.now(), measure = true) {
  const pg = specs.find((s) => s.type === 'program')
  const design = proposalFor(specs)
  const inferred = !!design
  const sameTurn = !!inferred && lastGoal === session.state.id
  render(specs, session.state.committed, { sameTurn, turn: session.state })
  lastGoal = inferred && session.state.phase === 'preview' ? session.state.id : null
  current = specs
  // A failed revision discards its preview and brings back the committed app.
  displayedRequest =
    specs === saved.specs || ['waiting', 'unrecognized'].includes(session.state.phase)
      ? saved.text
      : input.value
  refreshProcess()
  $('#empty').hidden = specs.length !== 0
  $('#context-option').hidden =
    !!resident || $('#ai').hidden || !saved.specs.some((s) => s.type === 'program')
  $('#route').hidden = !pg
  if (pg)
    $('#route').textContent = design?.features.includes('both')
      ? session.state.phase === 'preview'
        ? '비교 방향 확인 중 · 기록 가능'
        : '비교 방향 미확정 · 양쪽 표시'
      : inferred
        ? session.state.phase === 'preview'
          ? '목적을 읽는 중 · 사용 가능'
          : '목적에서 설계'
        : /^section (?:예시에서 추정한 식|Inferred from examples)/m.test(pg.source)
          ? '예시에서 추정 · 다른 값도 확인하세요'
          : '내 규칙'
  const quantities = design?.features.includes('learned:quantities')
  if (quantities)
    $('#route').textContent = design.features.includes('quantity:whole')
      ? '묶음 수 계산 · 올림과 버림 확인'
      : '추정한 계산식 · 확인 필요'
  if (typeof withTransformer === 'function' && design?.features.includes('transformer'))
    $('#route').textContent = 'Transformer · 결과 확인'
  if (
    typeof GRAPH_BUILD !== 'undefined' &&
    GRAPH_BUILD &&
    design?.features.includes('decomposition')
  )
    $('#route').textContent = 'Graph Transformer · 결과 확인'
  if (typeof WIRING_BUILD !== 'undefined' && design?.features.includes('wiring'))
    $('#route').textContent = 'Wiring Transformer · 결과 확인'
  if (typeof FLOW_BUILD !== 'undefined' && design?.features.includes('flow'))
    $('#route').textContent = 'Flow Transformer · 결과 확인'
  if (design?.features.includes('tiny-lm')) $('#route').textContent = '실험 모델 · 결과 확인'
  if (design?.features.includes('learned:composition'))
    $('#route').textContent = '기기에서 설계 · 계산 방식 확인'
  const records = design?.features.includes('learned:records')
  if (records) $('#route').textContent = '직접 입력하는 기록장 · 조건 확인'
  const interpretation = $('#interpretation')
  const notes = design?.interpretation ?? []
  interpretation.hidden = !notes.length
  if (notes.length)
    interpretation.replaceChildren(
      el('strong', null, '처음 해석한 조건'),
      ...notes.map((line) => el('span', null, line))
    )
  else interpretation.replaceChildren()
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
  const first = pg?.source.match(/^num (\S+)\s*=/m)?.[1]
  const xy = pg?.source.match(/^draw 그림 = .+ => (\S+) = px; (\S+) = py$/m)
  const mirror = xy
    ? '가로 ' + xy[1] + ' 세로 100 빼기 ' + xy[2] + '에 반지름 4인 주황색 원을 그려'
    : null
  const suggestion =
    mirror && !pg.source.includes('"orange"')
      ? mirror
      : first && !pg.source.includes('button 보충 ')
        ? '보충 버튼을 누르면 ' + first + ' 6 증가'
        : add
  $('#follow').replaceChildren('“' + suggestion + '”', icon('enter'))
  $('#follow').onclick = () => execute(suggestion, plan(suggestion, current))
  $('#hint').textContent = '이어서 요청해 보세요'
  if (inferred) {
    $('#hint').textContent = design.examples.length
      ? '예시 값은 직접 바꿀 수 있어요'
      : '목적에 맞춰 화면과 동작을 만들었어요'
    if (records) $('#hint').textContent = '행을 기록한 뒤 검색 조건을 바꿔 보세요'
    if (quantities) $('#hint').textContent = '다른 식을 골라도 입력한 수는 유지돼요'
    $('#follow').replaceChildren('설계 보기', icon('expand'))
    $('#follow').onclick = () => explainGoal(design)
  }
  for (const b of document.querySelectorAll('[data-idea]')) {
    b.setAttribute('aria-pressed', String(input.value === b.dataset.idea))
  }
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
  followUp = null
  draft = false
  saved = { text, specs }
  $('#context').checked = false
  $('#context-option').hidden =
    !!resident || $('#ai').hidden || !specs.some((s) => s.type === 'program')
  history = [saved, ...history.filter((h) => h.text !== text)].slice(0, 20)
}
function execute(text, specs) {
  followUp = null
  const start = performance.now()
  stop()
  early.clear()
  input.value = text
  resize()
  const next = specs ?? ordinaryBook.planner(text, [])
  if (!next) {
    session.cancel()
    draft = true
    message('이 요청은 아직 이해하지 못했어요. 다른 표현으로 목적을 알려 주세요.')
    return
  }
  paint(session.replace(next).visible, start)
  remember(text, current)
}
function restore() {
  followUp = null
  stop()
  early.clear()
  session.cancel()
  input.value = saved.text
  resize()
  draft = false
  paint(saved.specs)
}
function showQuestion(start) {
  paint([{ type: 'program', source: followUp.source }], start, false)
  $('#tip').hidden = true
  $('#route').textContent = '예시를 더 기다리는 중'
}
function askAgain(start) {
  early.clear()
  session.cancel()
  draft = true
  showQuestion(start)
  message(followUp.message + ' ')
  $('#message').append(button(null, '질문 취소', restore, 'cancel-question'))
  input.select()
}
function update(commit = false, prefetched = false, meter, prepared) {
  const start = performance.now()
  const extended = reply(input.value)
  const prompt = followUp?.message
  // A misheard answer stays in this question. It cannot accidentally
  // trigger an automatic model request, even with the worker enabled.
  if (prompt && commit && !extended && !planner(input.value, saved.specs)) return askAgain(start)
  if (commit) {
    if (extended) input.value = extended
    followUp = null
  }
  resize()
  const text = extended || input.value.trim()
  const turn = session.active || session.begin({ policy: 'eager' })
  const result = commit ? turn.commit(text) : turn.preview(text)
  draft = true
  const pending = result.phase === 'waiting' || result.phase === 'unrecognized'
  if (followUp && !extended && pending) showQuestion(start)
  else paint(result.visible, start, result.phase === 'committed' || result.phase === 'preview')
  meter?.show(pending ? null : result.visible, commit)
  if (prompt && !commit && !speech && !extended) message(prompt)
  const unavailable = pending && missingCapability(text)
  if (pending && !unavailable && !$('#ai').hidden && !$('#context').checked) early.offer(text)
  else if (!pending && result.visible.some((s) => s.type === 'program'))
    early.transfer($('#surface'), commit)
  else early.clear()
  const repeat = cached(text)
  if (repeat && repeat[0].source === result.visible[0]?.source) {
    $('#route').textContent = '이 탭에서 다시 열기'
    message('같은 요청으로 만든 앱을 바로 열었습니다. AI로 생성을 누르면 새로 만듭니다.')
  }
  if (result.phase === 'unrecognized') {
    if (proposalFor(result.visible)?.isolated) $('#route').textContent = '이전 질문의 결과'
    if (unavailable) {
      message(unavailable + (result.visible.length ? ' 이전 화면을 유지했어요.' : ''))
      return
    }
    const rejected = synthesize(text, saved.specs.find((v) => v.type === 'program')?.source)
    if (rejected?.needsExamples && !$('#context').checked) {
      if (rejected.question) {
        const { action, names, values } = rejected.question
        followUp = {
          text,
          question: rejected.question,
          message: rejected.needsExamples,
          // Show the exact counterfactual as a read-only reference. The
          // demonstration's original input state may be quite different.
          source: [
            'app ' + action + ' 버튼을 누르기 전',
            ...names.map((n, i) => 'show ' + n + ' = ' + values[i]),
          ].join('\n'),
        }
        return askAgain(start)
      }
      message(rejected.needsExamples)
      return
    }
    if ((worker || resident) && text) {
      startModel(prefetched, false, meter, prepared)
      return
    }
    const missing = rejected?.unparsed?.[0]
    const detail = missing
      ? '“' + missing.slice(0, 48) + '” 부분을 이해하지 못했어요. '
      : '아직 이 문장을 해석하지 못했어요. '
    message(
      detail +
        ($('#ai').hidden
          ? '다른 표현으로 목적을 말해 보세요. 서버 모델을 연결하면 더 다양한 요청을 시도할 수 있어요.'
          : 'AI로 생성을 눌러 더 자유로운 표현을 시도하세요.')
    )
  } else if (commit) remember(text, result.visible)
}
for (const [name, label, example] of [...goals, ...ideas]) {
  const chip = button(name, label, () => execute(example), 'secondary')
  chip.dataset.idea = example
  if (goals.some((x) => x[2] === example)) $('#other').before(chip)
  else $('#rules').append(chip)
}
$('#other').onclick = () => {
  $('#examples').hidden = !$('#examples').hidden
  $('#rules').hidden = $('#examples').hidden
  $('#other').setAttribute('aria-expanded', String(!$('#examples').hidden))
}
input.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    $('#prompt').requestSubmit()
  }
}
window.addEventListener('resize', resize)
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
const language = $('#speech-language')
language.onchange = () => {
  $('#speech-note').hidden = language.value !== 'server'
}
let recordDrafts = localVoice && document.documentElement.hasAttribute('data-record-preview')
function addSpeechProvider(speech) {
  if (!speech || localVoice || !['ko', 'en'].includes(speech.language)) return
  const script = document.createElement('script')
  script.src = new URL('local.js', document.baseURI).href
  script.onload = () => {
    const label = speech.language === 'ko' ? '한국어' : 'English'
    recordDrafts = speech.drafts === true
    language.add(new Option('서버 ' + label + ' · 음성 전송', 'server'))
  }
  document.head.append(script)
}
$('#speech-option').hidden = localVoice
if (localVoice) $('#status').lastChild.textContent = '기기 내 음성'
window.addEventListener('pagehide', () => {
  if (speech || request) restore()
})

// Send at most one stable word prefix per recording, only with explicit
// opt-in to a resident worker. A provider API never sees this route.
function maybePrepare(rec, text) {
  if (
    followUp ||
    !worker ||
    $('#prefill-option').hidden ||
    !$('#prefill').checked ||
    $('#context').checked ||
    rec.prefetched
  )
    return
  const words = text.trim().split(/\s+/)
  const old = rec.words ?? []
  rec.words = words
  let end = 0
  while (end < old.length && old[end] === words[end]) end++
  if (end < 4) return
  const partial = words.slice(0, end).join(' ')
  if (partial.length < 12 || partial.length > 256 || planner(partial, saved.specs)) return
  rec.prefetched = true
  fetch('./prepare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: partial }),
  }).catch(() => {})
}

$('#mic').onclick = () => {
  if (speech) {
    speech.stop()
    return
  }
  stop()
  const hosted = language.value === 'server'
  const API =
    localVoice || hosted
      ? window.GenletLocalSpeech
      : window.SpeechRecognition || window.webkitSpeechRecognition
  if (!API)
    return message(
      '이 브라우저는 음성 인식을 지원하지 않아요. 키보드로 입력하거나 Chrome에서 열어 주세요.'
    )
  session.begin({ policy: 'guarded' })
  early.clear()
  paint(saved.specs, performance.now(), false)
  const rec = new API()
  lastSpeech = null
  const turnId = ++micTurn
  const meter =
    localVoice || hosted
      ? speechClock($('#surface'), (result) => {
          if (turnId === micTurn) lastSpeech = result
        })
      : null
  if (meter) rec.onblock = meter.block
  if (hosted) rec.hosted = true
  else rec.lang = language.value
  $('#speech-language').disabled = true
  rec.interimResults = true
  rec.continuous = $('#continuous').checked
  $('#continuous').disabled = true
  $('#prefill').disabled = true
  $('#ahead').disabled = true
  if (
    (worker || resident) &&
    !$('#ahead-option').hidden &&
    $('#ahead').checked &&
    !followUp &&
    !rec.continuous &&
    !$('#context').checked
  ) {
    rec.ahead = aheadOfFinal({
      allowed: (text) =>
        rec === speech &&
        !request &&
        !followUp &&
        !$('#context').checked &&
        !hasEditedDraft() &&
        !resident?.unavailable(text) &&
        !missingCapability(text) &&
        !planner(text, saved.specs) &&
        !synthesize(text, saved.specs.find((s) => s.type === 'program')?.source)?.needsExamples,
      begin: (text, signal) =>
        fetchProgram(
          {
            text,
            previous: [],
            speculative: true,
            ...(rec.prefetched ? { reuse: true } : {}),
          },
          signal
        ),
    })
  }
  let heard = false,
    finalText = ''
  const readyMessage = rec.continuous
    ? '이어서 말하세요. 마이크를 다시 누르면 끝납니다. 최대 20초.'
    : '듣고 있어요.'
  const listen = () => {
    if (speech !== rec) return
    if (rec.continuous)
      rec.genletTimer = setTimeout(() => {
        if (speech === rec) rec.stop()
      }, 20_000)
    message(
      (followUp?.message ?? readyMessage) +
        (hosted
          ? ' 선택한 서버로 음성을 전송 중입니다.'
          : localVoice
            ? ' 이 기기에서만 처리합니다.'
            : ' 브라우저의 인식 서비스로 음성이 전송될 수 있어요.')
    )
  }
  // A person can type before the end of a question. Preserve an edited
  // provisional book on this turn even if recognition later fails or the
  // last reading asks for different columns. Never send its rows back.
  const editedBook = () =>
    !rec.continuous &&
    !followUp &&
    !!rec.lastHypothesis &&
    session.active &&
    session.state.phase === 'preview' &&
    recordPlan(session.state.design) &&
    hasEditedDraft()
  const keepBook = (final = '') => {
    if (!editedBook()) return false
    const next = final ? book.planner(final, saved.specs) : null
    if (next?.length === 1 && next[0].source === session.state.design.source) return false
    stop()
    early.clear()
    input.value = rec.lastHypothesis
    resize()
    const held = session.active.finish(session.state.visible)
    paint(held.visible)
    remember(input.value, held.visible)
    const canOpen = recordPlan(proposalFor(next))
    message(
      final
        ? '편집한 기록장을 유지했어요. 마지막으로 들은 문장 “' + final.slice(0, 160) + '” '
        : '음성 인식이 끝나기 전에 중단됐습니다. 편집한 기록장은 그대로 유지했어요.'
    )
    if (canOpen)
      $('#message').append(
        button(null, '새 기록장 열기', () => execute(final, next), 'cancel-question')
      )
    return true
  }
  rec.onstart = listen
  speech = rec
  rec.onresult = (e) => {
    if (speech !== rec) return
    const results = Array.from(e.results)
    input.value = results
      .map((r) => r[0].transcript)
      .join(rec.continuous ? '. ' : ' ')
      .trim()
    heard = Boolean(input.value)
    finalText = results
      .filter((r) => r.isFinal)
      .map((r) => r[0].transcript)
      .join('. ')
      .trim()
    resize()
    if (!rec.continuous && results.length && results.every((r) => r.isFinal)) {
      meter?.confirm()
      if (keepBook(input.value)) return
      const prepared = rec.ahead?.take(input.value)
      stop()
      try {
        update(true, rec.prefetched, meter, prepared)
      } finally {
        // A local app or a follow-up question may still win the request.
        if (prepared && request !== prepared.controller) prepared.controller.abort()
      }
      warnAboutReview(rec)
    } else {
      if (editedBook()) return
      rec.ahead?.observe(input.value)
      // An acoustic restart can leave only a short question fragment.
      // Wait for the next replacement, preserving the complete preview.
      // Apply every correction and final transcript without this shortcut.
      if (
        (localVoice || hosted) &&
        !rec.continuous &&
        !followUp &&
        session.state.phase === 'preview' &&
        ((performance.now() - (rec.lastCalculation ?? -Infinity) < 2200 &&
          (questionFragment(input.value, session.state.design) ||
            clippedQuestion(rec.lastHypothesis, input.value, session.state.design))) ||
          (performance.now() - (rec.lastCalculation ?? -Infinity) < 3000 &&
            competingDraft(rec.lastHypothesis, input.value, session.state.design, () =>
              proposalFor(interimPlanner(input.value, saved.specs))
            )))
      )
        return
      update(false, false, meter)
      rec.lastCalculation = performance.now()
      rec.lastHypothesis = input.value
      maybePrepare(rec, input.value)
    }
  }
  rec.onerror = (e) => {
    if (speech !== rec || keepBook()) return
    restore()
    message(
      ['not-allowed', 'service-not-allowed'].includes(e.error)
        ? '마이크 권한을 확인해 주세요. 미리 보기에서는 음성 인식이 제한될 수 있어요.'
        : '음성을 인식하지 못했어요. 마이크와 연결을 확인하거나 직접 입력해 주세요.'
    )
  }
  rec.onend = () => {
    if (speech !== rec || keepBook()) return
    if (rec.continuous && heard && finalText) {
      input.value = finalText
      meter?.confirm()
      stop()
      update(true, rec.prefetched, meter)
      warnAboutReview(rec)
    } else restore()
  }
  $('#prompt').classList.add('listening')
  $('#mic').setAttribute('aria-pressed', true)
  if (localVoice || hosted) {
    message(hosted ? '서버 음성 인식을 준비 중이에요.' : '기기 내 음성 인식을 준비 중이에요.')
    rec.accept = (text) => Boolean(reply(text) || planner(text, saved.specs))
    rec.hold = (draft, primary) => trailingHypothesis(draft, primary) && !rec.accept(primary)
    const readBooks = (hosted || localVoice) && recordDrafts && !rec.continuous && !followUp
    if (readBooks) rec.liveReview = true
    const observedOutlines = new Set()
    const evidence = (proposal, interim) => ({
      interim,
      visible: session.state.design,
      edited: hasEditedDraft(),
      confirmed: !!proposal?.outline && observedOutlines.has(proposal.outline),
    })
    const observe = (d) => {
      if (d?.outline && observedOutlines.size < 16) observedOutlines.add(d.outline)
    }
    rec.tail = (partial, primary) => {
      if (
        followUp ||
        rec.continuous ||
        !primary ||
        !partial ||
        (session.state.phase !== 'preview' && session.state.phase !== 'waiting')
      )
        return false
      const key = (text) => text.replace(/[\s.,!?。]/g, '')
      const extendsText = key(partial).startsWith(key(primary))
      if ((!readBooks && !extendsText) || key(partial) === key(primary)) return false
      const candidate = interimPlanner(partial, saved.specs)
      if (!candidate || !book.guard(partial, candidate, saved.specs)) return false
      const design = proposalFor(candidate)
      const current = session.state.phase === 'preview' ? session.state.design : null
      if (readBooks && recordPlan(design))
        return previewBook(primary, partial, design, current, hasEditedDraft())
      if (!extendsText) return false
      const accepted =
        directionOnly(current, design) ||
        preferOutline(primary, partial, current, design, evidence(design, true))
      observe(design)
      return accepted
    }
    const earlyFields = new Set()
    const calculationKeys = new Set()
    rec.suggest = (partial, primary) => {
      if (followUp || rec.continuous || !partial) return false
      const candidate = interimPlanner(partial, saved.specs)
      const proposal = proposalFor(candidate)
      const accepted = (proposal?.score ?? 0) >= 0.75 && book.guard(partial, candidate, saved.specs)
      const math =
        accepted &&
        proposal.features.some((f) =>
          /^(geometry|motion|intensity|arithmetic|batches|durations|money):/.test(f)
        )
      if (math && calculationKeys.size < 12) calculationKeys.add(fieldNames(proposal))
      const prior = planner(primary, saved.specs)
      if (accepted && readBooks && recordPlan(proposal))
        return previewBook(primary, partial, proposal, session.state.design, hasEditedDraft())
      if (accepted && proposal.outline) {
        const preferred = preferOutline(
          primary,
          partial,
          proposalFor(prior),
          proposal,
          evidence(proposal, true)
        )
        observe(proposal)
        if (preferred) return true
      }
      if (prior) {
        if (!math || hasEditedDraft()) return false
        const current = proposalFor(prior)
        return !!current && preferCalculation(primary, partial, current, proposal, true)
      }
      if (accepted && proposal.features.includes('groupBy') && earlyFields.size < 12)
        earlyFields.add(fieldNames(proposal))
      return accepted
    }
    rec.review = (first, second, wordChoice = false) => {
      // Check whole alternate transcripts for missing directions, a prior
      // agreement on a field, changed quantities or a failed stream.
      const revised = planner(second, saved.specs)
      if (!reply(second) && !revised) return false
      const primary = planner(first, saved.specs)
      const a = proposalFor(primary)
      const b = proposalFor(revised)
      if (readBooks && (recordPlan(a) || recordPlan(b))) {
        const visible = session.state.phase === 'preview' ? session.state.design : null
        rec.bookChanged = preferBook(first, second, a, b, visible, hasEditedDraft())
        return rec.bookChanged
      }
      if (!rec.continuous && !followUp) {
        if (primary && (a?.outline || b?.outline) && changedSpokenFact(first, second)) return false
        if (
          session.state.phase === 'preview' &&
          confirmsDraft(rec.lastHypothesis, first, second, a, b, session.state.design)
        ) {
          rec.draftConfirmed = true
          return true
        }
        if (confirmsPrice(first, second, a, b, session.state.design)) return true
        if (preferOutline(first, second, a, b, evidence(b, false))) {
          rec.outlineChanged = true
          return true
        }
        if (
          preferCalculation(first, second, a, b, b && calculationKeys.has(fieldNames(b))) &&
          (!hasEditedDraft() ||
            (session.state.design && fieldNames(session.state.design) === fieldNames(b)))
        )
          return true
      }
      if (wordChoice && !rec.continuous && !followUp && !hasEditedDraft()) {
        if (preferWords(first, second, a, b)) {
          rec.wordChanged = true
          return true
        }
      }
      // An early observation and a full-utterance review sometimes agree
      // on a field name while the streaming decoder revises one noun.
      // Never splice transcripts or use this signal to alter a quantity.
      if (earlyFields.size || /(?:가장|제일)[.?!]?$/.test(first.trim())) {
        if (preferReview(a, b, earlyFields)) {
          if (a.features.includes('both') && !b.features.includes('both')) rec.orderChanged = true
          else rec.fieldChanged = true
          return true
        }
      }
      const numbers = (text, inferred) => {
        const proposal = inferred ?? designGoal(text)
        if (!proposal) return null
        // Compare grounded facts only. Alternative labels and guessed
        // default values are not evidence of a changed spoken quantity.
        return [...proposal.source.matchAll(/^num (\S+) = (.+)$/gm)]
          .filter((m) => !proposal.examples.includes(m[1]))
          .map((m) => m[2])
      }
      const before = numbers(first, a),
        after = numbers(second, b)
      rec.quantityChanged = !!(
        after?.length &&
        before &&
        JSON.stringify(before) !== JSON.stringify(after)
      )
      return rec.quantityChanged || !(reply(first) || primary)
    }
    rec.onrefine = () => {
      if (speech === rec)
        message(
          '녹음은 끝났어요. ' +
            (hosted ? '서버' : '이 기기') +
            '에서 한 번 더 인식하고 있습니다. Esc로 취소할 수 있어요.'
        )
    }
  } else message('듣고 있어요. 음성은 브라우저의 인식 서비스로 전송될 수 있어요.')
  try {
    rec.start()
  } catch {
    restore()
    message('음성 인식을 시작할 수 없어요.')
  }
}

function warnAboutReview(rec) {
  if (request) return
  if (rec.bookChanged)
    message('전체 음성을 다시 읽어 기록장을 만들었습니다. 항목과 조건이 맞는지 확인해 주세요.')
  else if (rec.draftConfirmed)
    message(
      '두 인식 결과 중 먼저 뜬 계산식과 일치하는 문장을 골랐어요. 입력값과 식을 확인해 주세요.'
    )
  else if (rec.outlineChanged)
    message('두 인식 결과 중 더 긴 문장으로 설계했어요. 입력 항목과 계산 방식을 확인해 주세요.')
  else if (rec.wordChanged)
    message(
      '두 인식 문장 중 비교 질문을 더 자연스럽게 읽은 쪽을 골랐습니다. 항목 이름을 확인해 주세요.'
    )
  else if (rec.orderChanged)
    message('전체 음성을 다시 들은 뒤 비교 방향을 확인했어요. 순위를 확인해 주세요.')
  else if (rec.fieldChanged)
    message(
      '두 인식 결과의 항목 이름이 달라요. 앞에서 들은 이름을 전체 음성으로 다시 확인했습니다. 입력칸을 확인해 주세요.'
    )
  else if (rec.quantityChanged)
    message(
      '두 음성 인식 결과에서 숫자가 달랐어요. 전체 발화를 다시 인식한 값을 적용했으니 확인해 주세요.'
    )
}

// The standalone app never fetches a provider config. In the server
// build, offer a resident model only after a successful no-provider config.
// A failed or closed local session can never select a remote transport.
let settingUp
function deviceNotice(text = '') {
  $('#device-note').textContent = text
  $('#device-note').hidden = !text
}
function disconnectDevice(note = '') {
  if (!settingUp && !resident) return
  if (resident && (speech || request)) restore()
  settingUp?.abort()
  settingUp = null
  resident?.close()
  resident = null
  $('#device').checked = false
  $('#ai').hidden = true
  $('#context').checked = false
  $('#context-option').hidden = true
  $('#ahead').checked = false
  $('#ahead-option').hidden = true
  $('#ahead-note').hidden = true
  $('#status').lastChild.textContent = localVoice ? '기기 내 음성' : '로컬 모드'
  deviceNotice(note)
}
function offerDevice() {
  if (!globalThis.LanguageModel?.create || !globalThis.LanguageModel?.availability) return
  $('#device-option').hidden = false
  $('#device').checked = false
  $('#device').onchange = async () => {
    if (!$('#device').checked) return disconnectDevice()
    if (speech || request) {
      $('#device').checked = false
      deviceNotice('요청을 마친 뒤 기기 AI를 켤 수 있습니다.')
      return
    }
    const turn = (settingUp = new AbortController())
    deviceNotice('설치된 기기 AI를 확인하고 있습니다. 체크를 해제하면 중단합니다.')
    try {
      const next = await openResident(turn.signal)
      if (settingUp !== turn || turn.signal.aborted || speech || request) {
        next.close()
        if (turn === settingUp) disconnectDevice('요청을 마친 뒤 기기 AI를 다시 켜 주세요.')
        return
      }
      resident = next
      settingUp = null
      $('#context').checked = false
      $('#context-option').hidden = true
      $('#ai').hidden = false
      $('#ai').title = privacy()
      $('#ahead-option').hidden = false
      $('#ahead').onchange = () => {
        $('#ahead-note').hidden = !$('#ahead').checked
      }
      $('#status').lastChild.textContent = '기기 AI 연결'
      deviceNotice(
        (resident.korean
          ? '한국어는 이 기기에서 영어로 번역합니다.'
          : '이 기기에서는 영어 요청만 AI로 처리할 수 있어요.') +
          ' 기본 해석기가 풀지 못한 요청은 확정 후 기기 AI가 앱을 설계합니다. 영어로 표시될 수 있어요. 숫자와 계산식을 확인하세요.'
      )
    } catch {
      if (turn === settingUp)
        disconnectDevice(
          '설치된 브라우저 모델을 열 수 없습니다. 기본 해석기는 계속 사용할 수 있어요.'
        )
    }
  }
  window.addEventListener('pagehide', () => disconnectDevice())
}

if (location.protocol !== 'file:' && !document.querySelector('[data-static]'))
  fetch('./config')
    .then((r) => r.json())
    .then(({ ai, worker: local, prefill, speech }) => {
      addSpeechProvider(speech)
      worker = !!local
      provider = !!ai
      if (!provider && !worker) offerDevice()
      $('#ai').hidden = !ai
      $('#context-option').hidden = !ai || !saved.specs.some((s) => s.type === 'program')
      if (ai) $('#status').lastChild.textContent = worker ? '서버 AI 연결' : 'AI 사용 가능'
      if (worker) {
        $('#prefill-option').hidden = !prefill
        const onDevice =
          location.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(location.hostname)
        $('#ahead-option').hidden = !onDevice
        $('#ahead').onchange = () => {
          $('#ahead-note').hidden = !onDevice || !$('#ahead').checked
        }
        $('#ai').title = privacy()
        $('#worker-note').hidden = false
      }
    })
    .catch(() => {})
else offerDevice()
$('#ai').onclick = () => startModel(false, true)
function fetchProgram(data, signal) {
  if (resident) {
    if (data.previous?.length) throw new Error('No context on this device')
    return residentResponse(resident, data.text, signal)
  }
  if (!provider) throw new Error('No provider')
  return fetch('./generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...data, mode: 'program' }),
    signal,
  })
}
async function startModel(prefetched = false, full = false, meter, prepared) {
  followUp = null
  if (request) return restore()
  const text = input.value.trim()
  if (!text) return message('요청을 입력해 주세요.')
  if (!provider && !resident) return
  const unavailable = resident?.unavailable(text)
  if (unavailable) return message(unavailable)
  stop()
  const turn = session.begin()
  paint(saved.specs, performance.now(), false)
  const editing = !resident && $('#context').checked
  const claim =
    !editing && !full && (worker || resident) && prepared?.text === text.normalize()
      ? prepared
      : null
  const controller = claim?.controller ?? new AbortController()
  if (editing) early.clear()
  else early.offer(text)
  request = controller
  $('#context').disabled = true
  $('#ai').textContent = '생성 취소'
  message('동작을 작성하고 있어요. 완성된 부분부터 사용할 수 있습니다.')
  const start = performance.now()
  const clock = $('#generation-elapsed')
  clock.textContent = '0초 경과'
  clock.hidden = false
  controller.progress = setInterval(() => {
    clock.textContent = Math.floor((performance.now() - start) / 1000) + '초 경과'
  }, 1000)
  let first = true
  let checkedPrefix
  const money = editing ? [] : amountsIn(text)
  let missing = []
  try {
    let reused = false
    const chunks = confirmedChunks(
      claim,
      controller.signal,
      () =>
        fetchProgram(
          {
            text,
            previous: editing ? saved.specs.filter((s) => s.type === 'program') : [],
            ...(worker && prefetched && !editing ? { reuse: true } : {}),
            ...(worker && full ? { full: true } : {}),
          },
          controller.signal
        ),
      () => {
        reused = true
      }
    )
    const decoder = new TextDecoder('utf-8', { fatal: true })
    const specs = []
    let pending = '',
      done = false
    for await (const bytes of chunks) {
      const chunk = decoder.decode(bytes, { stream: true })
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
        if (packet.spec?.type === 'program' && specs[0]?.type === 'program') {
          if (!packet.spec.source?.startsWith(specs[0].source + '\n')) throw new Error()
          specs.length = 0
        }
        specs.push(packet.spec)
        if (!valid(specs)) throw new Error()
        if (packet.spec.type === 'program' && money.length) {
          checkedPrefix = packet.spec.source
          missing = missingAmounts(money, checkedPrefix)
          if (missing.length) continue
        }
        paint(turn.stage(specs).visible, start, first)
        meter?.show(specs)
        if (packet.spec.type === 'program') {
          checkedPrefix = packet.spec.source
          early.transfer($('#surface'))
          $('#route').textContent = 'AI · 작성 중'
          message(
            '작성 중 · ' + packet.spec.source.split('\n').length + '줄 · 지금도 조작할 수 있어요.'
          )
        }
        first = false
      }
    }
    if (request !== controller) return
    if (!done || !specs.length || pending || decoder.decode() || missing.length) throw new Error()
    remember(text, turn.finish(specs).visible)
    render(saved.specs, saved.specs)
    current = saved.specs
    displayedRequest = saved.text
    refreshProcess()
    meter?.show(saved.specs, true)
    stop()
    if (specs[0]?.type === 'program') {
      early.transfer($('#surface'), true)
      if (!editing && specs.length === 1) {
        const key = text.normalize()
        generated.delete(key)
        generated.set(key, saved.specs)
        if (generated.size > 20) generated.delete(generated.keys().next().value)
      }
      const formula = /^section (?:추정한 계산식|Estimated formula) ·/m.test(specs[0].source)
      $('#route').textContent = formula ? 'AI · 수식 추정' : 'AI 생성'
      message(
        (reused ? '미리 생성 · 인식 확정 후 ' : '전체 생성 ') +
          ((performance.now() - start) / 1000).toFixed(1) +
          (formula
            ? '초 · 계산식을 확인하세요. 다른 동작도 필요하면 AI로 생성을 누르세요.'
            : '초 · 사용 전에 규칙과 계산 결과를 확인하세요.')
      )
    } else early.clear()
  } catch {
    if (request !== controller) return
    stop()
    turn.cancel()
    draft = true
    paint(saved.specs)
    message(
      missing.length
        ? '요청한 금액 ' +
            missing.map((n) => n.toLocaleString('ko-KR')).join(', ') +
            '을 생성된 식에서 확인할 수 없어 적용을 보류했어요. 값과 단위를 확인하세요.'
        : '완전한 프로그램을 받지 못해 이전 화면으로 돌아왔어요. 같은 목적을 다른 말로 시도해 보세요.'
    )
    if (checkedPrefix) {
      const open = button('code', '미완성 초안 검토', () => editRule(checkedPrefix), 'secondary')
      $('#message').append(' ', open)
    }
  }
}
let listenNow = false
function navigate() {
  const listen = location.hash === '#listen'
  const showLab = listen || location.hash === '#lab'
  if (showLab) {
    if (speech || request) restore()
    if (document.body.classList.contains('big')) $('#expand').click()
    lab.open(listen, listenNow)
  } else lab.close()
  listenNow = false
  document.body.classList.toggle('inlab', showLab)
  $('#editor').hidden = showLab
  $('#lab').hidden = !showLab
  if (showLab) $('#back').focus({ preventScroll: true })
  if (!showLab) resize()
  window.scrollTo(0, 0)
}
$('#listen').onclick = () => {
  listenNow = true
  location.hash = 'listen'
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
  if (location.hash === '#glass' || location.hash === '#process') {
    execute(ideas.find(([, label]) => label === '유리 공예')[2])
    if (location.hash === '#process') inspect(true)
  } else execute(goals[location.hash === '#purpose' ? 1 : 0][2])
  if (location.hash === '#lab' || location.hash === '#listen') navigate()
}
boot()

// The editor uses an independent renderer. Trying a new rule cannot mutate
// the running app or record a history item before Apply.
$('#edit-rule').onclick = () => editRule()
function editRule(recovered) {
  if (speech || request) restore()
  const program = current.find((s) => s.type === 'program')
  const example = [
    'app 점 찍기',
    'state dots = []',
    'draw 종이 = dots => dots = append(dots, ["dot",px,py,3,"teal"])',
    'show 개수 = len(dots)',
    'button 비우기 => dots = []',
  ].join('\n')
  const editor = el('textarea', 'source')
  editor.setAttribute('aria-label', '실행 규칙')
  editor.maxLength = programLimit
  editor.spellcheck = false
  editor.value = recovered ?? program?.source ?? example
  const box = el('div', 'source-grid')
  const panel = el('div', 'source-form')
  const output = el('div', 'source-view')
  const preview = createRenderer(output, { language: 'ko' })
  const feedback = el('p', 'recipe-error')
  feedback.setAttribute('role', 'status')
  const submit = button(
    'arrow',
    '앱에 적용',
    () => {
      const source = editor.value.trim()
      if (!check()) return
      const next = { type: 'program', source }
      const specs = program && !recovered ? current.map((v) => (v === program ? next : v)) : [next]
      dialog.close()
      execute(source.split('\n')[0].slice(4).trim() + ' · 직접 편집', specs)
    },
    'primary'
  )
  const demo = button(
    'spark',
    '그리기 예시',
    () => {
      editor.value = example
      check()
      editor.focus()
    },
    'secondary'
  )
  const original = button(
    'reset',
    '원본',
    () => {
      editor.value = recovered ?? program?.source ?? example
      check()
    },
    'secondary'
  )
  const copy = button(
    null,
    '복사',
    async () => {
      try {
        await navigator.clipboard.writeText(editor.value)
        copy.textContent = '복사 완료'
      } catch {
        editor.focus()
        editor.select()
      }
    },
    'secondary'
  )
  const actions = el('div', 'row')
  actions.append(submit, copy, original, demo)
  const explain = el(
    'p',
    null,
    '값과 조건을 바꿔 보고 미리보기에서 직접 눌러 보세요. 미리보기에서 입력한 데이터는 적용되지 않습니다.'
  )
  panel.append(editor, feedback, actions)
  box.append(panel, output)
  const details = el('details', 'pg-hints')
  details.append(
    el('summary', null, '규칙 쓰는 법'),
    el(
      'p',
      null,
      'app으로 이름을 적고, num이나 text로 입력란을 만듭니다. state는 숨은 값, let은 다시 계산할 식입니다. 버튼을 누르면 => 뒤의 동작을 왼쪽부터 차례로 실행합니다.'
    )
  )
  details.append(
    el(
      'pre',
      null,
      [
        'app 나의 실험',
        'slider 폭 = 5, 1, 10',
        'state 기록 = []',
        'show 넓이 = 폭 * 폭',
        'button 저장 if 폭 > 0 => 기록 = append(기록, 폭 * 폭)',
        'chart 변화 = 기록',
        'list 기록 = 기록 => 기록 = remove(기록, i)',
      ].join('\n')
    )
  )
  function check() {
    const source = editor.value.trim()
    copy.textContent = '복사'
    try {
      createMachine(source)
      preview.render([{ type: 'program', source }])
      feedback.textContent = ''
      submit.disabled = false
      return true
    } catch (error) {
      const line = error.message.match(/at line (\d+)/)?.[1]
      feedback.textContent =
        (line ? line + '번째 줄을 확인하세요. ' : '제목, 이름, 계산 범위를 확인하세요. ') +
        '유효한 마지막 화면만 표시됩니다.'
      submit.disabled = true
      return false
    }
  }
  editor.oninput = check
  dialog.classList.add('source-open')
  dialog.addEventListener('close', () => preview.destroy(), { once: true })
  if (recovered)
    explain.textContent =
      '생성이 중단된 지점까지 검증을 통과한 규칙입니다. 빠진 조건이나 잘못된 계산이 있을 수 있어요. 검토 후 적용하면 새 앱을 엽니다.'
  modal(recovered ? '미완성 초안 검토' : '동작 규칙 편집', explain, box, details)
  check()
  editor.focus()
}

// Describe the proposed defaults without reading live fields or history.
function explainGoal(design) {
  const machine = createMachine(design.source)
  const groups = []
  const list = (title, kinds, values = false) => {
    const items = machine.view
      .filter((v) => kinds.includes(v.kind))
      .map(
        (v) =>
          readable(v.label) +
          (values && v.kind === 'num'
            ? ' ' +
              v.value.toLocaleString('ko-KR') +
              (design.examples.includes(v.label) ? ' (예시)' : '')
            : '')
      )
    if (items.length) groups.push(el('h3', null, title), el('p', null, items.join(', ')))
  }
  list('입력과 초기값', ['num', 'text', 'choice', 'check'], true)
  list('할 수 있는 일', ['button', 'list', 'grid'])
  list('자동으로 계산하는 값', ['show', 'meter', 'chart', 'table'])
  if (design.features.includes('learned:records')) {
    if (design.interpretation?.length) {
      const evidence = el('ul', 'design-steps')
      for (const note of design.interpretation) evidence.append(el('li', null, note))
      groups.push(el('h3', null, '문장에서 추정한 항목'), evidence)
    }
    const rules = el('ul', 'design-steps')
    const operators = { '=': '일치', '>': '초과', '<': '미만', '>=': '이상', '<=': '이하' }
    for (const { column, cmp, value } of design.query.where)
      rules.append(el('li', null, column + ' · ' + value + ' ' + operators[cmp]))
    groups.push(
      el('h3', null, '처음 적용한 검색 조건'),
      rules,
      el(
        'p',
        null,
        '모든 조건을 만족하는 기록만 집계합니다. 검색 조건을 바꾸면 기존 기록을 다시 계산합니다. 수치는 같은 단위로 입력해 주세요.'
      ),
      el(
        'p',
        null,
        '원본에서 행을 선택하면 내용을 고치거나 삭제할 수 있습니다. 100건까지 기록할 수 있어요.'
      )
    )
  }
  if (design.features.includes('learned:quantities')) {
    const opts = machine.view.find((v) => v.kind === 'choice')
    groups.push(
      el('h3', null, '식을 선택하는 방법'),
      el(
        'p',
        null,
        design.features.includes('quantity:whole')
          ? '전체를 모두 담으려면 올림을, 가득 채운 묶음만 세려면 버림을 선택하세요. 첫 식은 질문에서 추정한 방식입니다.'
          : '문장에 나온 수를 차례로 A, B, C로 표시합니다. 수량 사이의 관계를 학습한 작은 모델이 후보를 골랐습니다. 셋 다 틀릴 수 있어요.'
      )
    )
    const list = el('ol', 'design-steps')
    for (const expression of opts.options) list.append(el('li', null, expression))
    groups.push(list)
  }
  if (design.outline) {
    const { descriptions, suggestions } = describeQuery(design)
    if (descriptions.length) {
      const rules = el('ul', 'design-steps')
      for (const line of descriptions) rules.append(el('li', null, line))
      groups.push(el('h3', null, '계산과 기록 방식'), rules)
    }
    if (suggestions.length && proposalFor(current) === design && !draft && !speech && !request) {
      const row = el('div', 'row')
      for (const suggestion of suggestions)
        row.append(
          button(
            'history',
            suggestion,
            () => {
              const updated = plan(suggestion, current)
              if (!updated) return
              dialog.close()
              execute(suggestion, updated)
            },
            'secondary'
          )
        )
      groups.push(el('h3', null, '입력한 기록을 그대로 두고 바꾸려면'), row)
    }
    const code = el('details', 'pg-hints')
    code.append(el('summary', null, '생성된 짧은 명세'), el('pre', null, design.outline))
    groups.push(code)
  }
  modal(
    'AI가 제안한 설계',
    el(
      'p',
      null,
      design.features.includes('learned:records')
        ? '질문에서 항목과 조건을 읽어 빈 기록장을 만들었어요. 이 화면에 직접 입력한 내용만 조회할 수 있어요.'
        : '목적을 짧은 단서로 나누고 화면과 동작을 추정했어요. 말하지 않은 수치는 예시이므로 확인해 주세요.'
    ),
    ...groups,
    el(
      'p',
      null,
      (/^num (?:남은|DaysLeft|WeeksLeft|MonthsLeft)/m.test(design.source)
        ? '남은 기간은 직접 바꿔 주세요. '
        : '') + '입력한 값과 기록은 현재 화면에서만 쓰이며 새로고침하면 사라집니다.'
    ),
    button(
      'code',
      '계산식과 규칙 보기',
      () => {
        dialog.close()
        editRule()
      },
      'secondary'
    )
  )
}
