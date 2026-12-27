import { programView } from '../../public/program-view.js'
import { deviceStatus, openDevice } from './device.js'
import { liveDesk } from './race.js'

const $ = (id) => document.getElementById(id)
const goal = $('goal'),
  button = $('enable'),
  languages = $('language'),
  mic = $('mic')
const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition
const currentLanguage = () => device?.language || 'ko'
let device = null,
  opening,
  recognizer,
  voiceCheck = 0,
  displayed
function mount(spec, touch) {
  const node = document.createElement('div')
  const { machine } = programView(node, spec, true)
  node.addEventListener('input', touch, true)
  node.addEventListener(
    'click',
    (event) => {
      if (event.target.closest('button')) touch()
    },
    true
  )
  node.addEventListener(
    'focusin',
    (event) => {
      if (event.target.matches('input,select')) touch()
    },
    true
  )
  return { node, machine }
}
const routeName = (route) => (route === 'local' ? '로컬 규칙' : '기기 AI')
function refresh({
  phase,
  spoken,
  shown,
  offer,
  previous,
  done,
  lastTime,
  stopReason,
  generation,
}) {
  if (displayed !== shown) {
    if (shown) $('surface').replaceChildren(shown.display.node)
    else $('surface').replaceChildren()
    displayed = shown
    $('code').textContent = shown?.spec.source || ''
    $('which').textContent = shown?.spoken || ''
    $('which').hidden = $('inspect').hidden = !shown
  }
  const different = shown && spoken && spoken !== shown.spoken
  const stale = shown && !shown.confirmed && (!spoken || stopReason || different)
  const busy = phase === 'generating' || phase === 'draft'
  $('route').textContent = shown
    ? routeName(shown.route) + (shown.confirmed ? '' : ' · 초안')
    : '대기 중'
  $('stop').hidden = done && !busy && !recognizer
  $('previous').hidden = !previous
  $('offer').hidden = !offer
  if (offer)
    $('proposal').textContent =
      routeName(offer.route) + '로 다른 설계를 완성했습니다. 이전 앱으로 돌아갈 수 있어요.'
  $('phase').textContent = offer
    ? '새 설계가 있어요'
    : busy
      ? '기기 AI가 설계 중입니다'
      : phase === 'prepared'
        ? '문장이 끝나면 확정해요'
        : stopReason === 'device' && shown?.confirmed && !different
          ? '기기 AI 결과 없음'
          : stopReason
            ? '요청을 처리하지 못했어요'
            : !done
              ? '문장을 읽는 중입니다'
              : shown?.confirmed
                ? '바로 사용할 수 있어요'
                : '요청을 입력하세요'
  $('footnote').textContent = stale
    ? '편집한 초안을 남겨 두었습니다. 최종 요청으로 검증된 앱은 아닙니다.'
    : different && stopReason
      ? '새 요청은 처리하지 못했습니다. 이전 앱과 입력한 내용을 유지하고 있어요.'
      : different
        ? '이전 앱과 입력한 내용을 유지하고 있어요. 새 요청이 완성되면 바꿀 수 있습니다.'
        : stopReason === 'local'
          ? '이 요청을 로컬 규칙으로 풀지 못했습니다. 비교할 대상이나 알고 싶은 결과를 덧붙여 보세요.'
          : stopReason === 'device'
            ? '기기 AI가 동작을 확인할 수 있는 앱을 완성하지 못했습니다.'
            : !shown
              ? '목표를 한 문장으로 입력해 보세요.'
              : !shown.confirmed
                ? '작성 중인 초안입니다. 먼저 사용하면 다음 설계는 별도로 제안합니다.'
                : shown.route === 'device'
                  ? 'AI가 작성했습니다. 숫자와 계산 규칙을 확인한 뒤 사용하세요.'
                  : '기록은 이 탭에만 남습니다. 바꾼 내용은 실행 취소로 되돌릴 수 있어요.'
  $('tally').textContent = ''
  if (
    shown &&
    shown.generation === generation &&
    shown.confirmed &&
    lastTime != null &&
    !different
  ) {
    const delta = shown.mountedAt - lastTime
    $('tally').textContent =
      '화면 구성은 문장 확정 ' +
      Math.abs(delta).toFixed(1) +
      ' ms ' +
      (delta < 0 ? '전에' : '후에') +
      ' 끝났습니다. 음성의 실제 종료 시점이나 화면이 그려진 시각은 측정하지 않습니다.'
  }
}
const desk = liveDesk({ mount, refresh })
function submit(final) {
  const text = goal.value.replace(/[\u0000-\u001f\u007f]/g, ' ')
  if (final && !text.trim()) {
    goal.focus()
    return
  }
  desk.enter(text, final)
}
function detach() {
  const instance = recognizer
  recognizer = null
  mic.setAttribute('aria-pressed', 'false')
  mic.textContent = '말하기'
  goal.readOnly = false
  try {
    instance?.abort()
  } catch {}
}
function stop() {
  detach()
  $('listening').textContent = ''
  desk.cancel()
}
goal.addEventListener('input', (event) => {
  if (!event.isComposing) submit(false)
})
goal.addEventListener('compositionend', () => submit(false))
goal.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
    event.preventDefault()
    $('request').requestSubmit()
  }
})
$('request').onsubmit = (event) => {
  event.preventDefault()
  detach()
  $('listening').textContent = ''
  submit(true)
}
$('stop').onclick = stop
$('take').onclick = () => {
  detach()
  desk.take()
}
$('previous').onclick = () => {
  detach()
  desk.back()
}
for (const example of document.querySelectorAll('[data-goal]')) {
  example.onclick = () => {
    stop()
    goal.value = example.dataset.goal
    submit(true)
  }
}

async function voice() {
  const id = ++voiceCheck
  mic.hidden = true
  if (!Recognition?.available || !('processLocally' in Recognition.prototype)) return
  const lang = currentLanguage() === 'ko' ? 'ko-KR' : 'en-US'
  try {
    const support = await Recognition.available({ langs: [lang], processLocally: true })
    if (id !== voiceCheck || support !== 'available') return
    mic.hidden = false
    mic.langCode = lang
  } catch {}
}
mic.onclick = () => {
  if (recognizer) {
    stop()
    return
  }
  stop()
  const message = $('listening')
  try {
    const r = (recognizer = new Recognition())
    r.lang = mic.langCode
    r.processLocally = true
    if (r.processLocally !== true) throw new Error('Needs local recognition')
    r.interimResults = true
    r.continuous = false
    const fail = () => {
      if (recognizer !== r) return
      stop()
      message.textContent = '기기 음성 인식을 완료하지 못했습니다. 입력창에 직접 적어 주세요.'
    }
    r.onresult = (event) => {
      if (recognizer !== r) return
      const rows = Array.from(event.results)
      const value = rows
        .map((row) => row[0].transcript)
        .join(' ')
        .trim()
      if (!value || value.length > 200) {
        fail()
        return
      }
      goal.value = value
      const final = rows.every((row) => row.isFinal)
      if (final) {
        detach()
        message.textContent = ''
      }
      submit(final)
    }
    r.onerror = r.onend = fail
    r.start()
    goal.readOnly = true
    mic.textContent = '듣기 중단'
    mic.setAttribute('aria-pressed', 'true')
    message.textContent = '이 기기에서 듣고 있습니다.'
  } catch {
    stop()
    message.textContent = '이 기기에서 음성을 인식할 수 없습니다.'
  }
}

function resetDevice() {
  stop()
  opening?.abort()
  opening = null
  device = null
  desk.switchDevice(null)
  languages.disabled = false
  button.textContent = '켜기'
  button.setAttribute('aria-pressed', 'false')
  goal.lang = 'ko'
  goal.placeholder = '예를 들어, 냉장고 음식이 자꾸 상해요.'
  void voice()
}
async function discover() {
  const status = await deviceStatus()
  const note = $('aiNote')
  if (!status.en) {
    note.textContent =
      '이 브라우저에 준비된 언어 모델이 없어 한국어 규칙으로만 작동합니다. 새 모델을 다운로드하지 않습니다.'
    return
  }
  button.hidden = false
  languages.hidden = !status.ko
  languages.value = status.ko ? 'ko' : 'en'
  const info = status.ko
    ? '이 기기에 있는 모델을 사용합니다. 한국어 요청은 영어로 번역합니다.'
    : '한영 번역 모델이 없어 기기 AI에는 영어로 입력해 주세요.'
  note.textContent = info
  button.onclick = async () => {
    if (device || opening) {
      resetDevice()
      note.textContent = info
      return
    }
    stop()
    const controller = (opening = new AbortController())
    languages.disabled = true
    button.textContent = '준비 취소'
    note.textContent = '모델을 준비하고 있습니다. 기존 입력과 기록은 보내지 않습니다.'
    try {
      const ready = await openDevice({ language: languages.value, signal: controller.signal })
      if (opening !== controller) {
        ready.close()
        return
      }
      opening = null
      device = ready
      desk.switchDevice(ready)
      button.textContent = '끄기'
      button.setAttribute('aria-pressed', 'true')
      goal.lang = ready.language
      if (ready.language === 'en') goal.placeholder = 'Describe what you need in English.'
      note.textContent =
        ready.language === 'ko'
          ? '켜졌습니다. 이제 문장을 입력하거나 다시 제출하면 두 설계를 비교합니다.'
          : 'English input only. Type your goal and submit it to run the on-device model.'
      void voice()
      goal.focus()
      goal.select()
    } catch {
      if (opening !== controller) return
      resetDevice()
      note.textContent = '기기 AI를 시작하지 못했습니다. 한국어 규칙은 계속 사용할 수 있습니다.'
    }
  }
}

window.addEventListener('pagehide', resetDevice)
window.addEventListener('pageshow', (event) => {
  if (event.persisted) void discover()
})
submit(true)
void discover()
void voice()
