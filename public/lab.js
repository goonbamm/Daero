import { mount } from './browser.js'
import { icon } from './icons.js'
import traces from './traces.js'
import measured from './validation.js'
import { createJudge } from './judge.js'

const times = (n) => (n / 1000).toFixed(2) + '초'

// The session only sees events up to the playhead. Reference targets are used
// to annotate the display; they are never passed to the planner.
export function createLab() {
  const $ = (s) => document.getElementById(s)
  const timing = $('timing'),
    scenario = $('scenario'),
    policy = $('policy'),
    run = $('run'),
    seek = $('seek')
  const titles = [
    '집중과 휴식',
    '두 도구 조합',
    '숫자가 늦게 도착할 때',
    '말을 고칠 때',
    '인식이 틀린 경우',
  ]
  const explanations = {
    examples:
      '중간 전사를 활용할 때와 최종 인식을 기다릴 때를 비교해 보세요. 합성 음성의 전사문만 재생하며 소리는 나지 않아요.',
    audio:
      '인식기에 입력한 음성의 진행 시각입니다. 같은 문장에서 브라우저 실측으로 전환해 인식과 화면 처리에 걸린 시간을 확인해 보세요.',
    browser:
      '합성 음성을 재생하고 단서 확인 방식으로 화면이 바뀐 시각입니다. 다른 정책도 이 시각에 맞춰 재생합니다. 마이크 준비 시간은 제외했습니다.',
  }
  function choices() {
    const old = scenario.value
    const paired = scenario.options.length === measured.length
    scenario.replaceChildren()
    if (timing.value === 'examples')
      titles.forEach((title, i) => scenario.add(new Option(title, i)))
    else {
      measured.forEach(({ id, text }, i) =>
        scenario.add(new Option(id.slice(-2) + ' · ' + text, i))
      )
      if (paired) scenario.value = old
    }
    $('explain').textContent = explanations[timing.value]
  }
  choices()
  let a,
    b,
    trace,
    frame,
    playing = false,
    previous = 0,
    position = 0,
    step = 0
  const descriptions = {
    guarded: '도구 이름이나 숫자 같은 단서가 보일 때 표시합니다.',
    eager: '문장을 해석할 수 있을 때마다 바로 표시합니다.',
    confirmed: '서로 다른 두 인식 결과가 같은 구성일 때 표시합니다.',
  }

  function panel(id, mode) {
    const phase = $(id + '-phase'),
      empty = $(id + '-empty')
    const initial = trace.initial ?? []
    const view = mount($(id + '-view'), { policy: mode, initial })
    const turn = view.session.begin()
    const judge = createJudge(initial, trace.target)
    const waiting = mode === 'final' ? '최종 결과를 기다리는 중' : '단서를 기다리는 중'
    empty.hidden = initial.length > 0
    empty.replaceChildren(icon('wave'), waiting)
    phase.textContent = initial.length ? '이전 앱' : '대기'
    phase.className = ''
    let first = null
    function push([at, text], final) {
      const event = final ? turn.commit(text) : turn.preview(text)
      const { actionable, wrong, complete } = judge(event.visible)
      const declined = event.phase === 'unrecognized'
      const match = trace.target === null ? declined : complete && !declined
      empty.hidden = event.visible.length > 0
      if (!actionable) first = null
      else if (first === null) first = at

      if (!empty.hidden)
        empty.replaceChildren(
          icon('wave'),
          final ? (match ? '앱을 만들지 않았어요' : '인식하지 못했어요') : waiting
        )
      if ((final && !match) || wrong) {
        phase.textContent = declined ? '미인식' : '목표와 다름'
        phase.className = 'miss'
      } else if (final && declined) {
        phase.textContent = '생성 안 함'
        phase.className = 'ok'
      } else if (first !== null) {
        phase.textContent = times(first) + '에 표시'
        phase.className = 'ok'
      } else {
        phase.textContent = event.visible.length ? '이전 앱' : '대기'
        phase.className = ''
      }
      if (final && id === 'a') {
        const lead = at - first
        const detail = !match
          ? '원하는 구성을 만들지 못했습니다. 인식한 단어와 도구의 값을 원문과 비교해 보세요.'
          : declined
            ? '앱을 만들지 않는 것이 목표인 문장입니다. 마지막에는 앱을 만들지 않았습니다.'
            : lead > 0
              ? '첫 변경이 최종 인식보다 ' + times(lead) + ' 먼저 준비됐습니다.'
              : '첫 변경이 최종 인식과 동시에 준비됐습니다.'
        $('lab-note').textContent =
          detail + (trace.speechEnd > at ? ' 음성이 끝나기 전에 인식이 끊겼습니다.' : '')
      }
    }
    return { push, destroy: view.destroy }
  }

  function pause() {
    cancelAnimationFrame(frame)
    playing = false
    run.replaceChildren(icon(position >= Number(seek.max) ? 'reset' : 'play'))
    run.setAttribute('aria-label', position >= Number(seek.max) ? '다시 재생' : '재생')
  }
  function reset() {
    a?.destroy()
    b?.destroy()
    const i = Number(scenario.value)
    trace =
      timing.value === 'examples' ? traces[i] : { ...measured[i], ...measured[i][timing.value] }
    seek.max = trace.events.at(-1)[0]
    $('reference').textContent = '원문  ·  ' + trace.text
    $('speech-end').textContent = '발화 끝 ' + times(trace.speechEnd)
    $('endpoint').textContent =
      (trace.stop === 'flush' ? '수동 종료 ' : '인식 확정 ') + times(Number(seek.max))
    $('lab-note').textContent =
      descriptions[policy.value] +
      ' 표시 시간은 전사 이벤트 기준입니다. 마이크, 추론, 화면 렌더링 속도는 기기마다 달라집니다.'
    a = panel('a', policy.value)
    b = panel('b', 'final')
    position = 0
    step = 0
    $('transcript').textContent = '인식 시작 전'
  }
  function show(at) {
    if (at < position) reset()
    position = Math.min(at, Number(seek.max))
    while (step < trace.events.length && trace.events[step][0] <= position) {
      const event = trace.events[step++]
      const final = step === trace.events.length
      $('transcript').textContent = event[1] || (final ? '인식 결과 없음' : '인식 중')
      a.push(event, final)
      b.push(event, final)
    }
    seek.value = Math.round(position)
    seek.setAttribute('aria-valuetext', times(position))
    $('elapsed').textContent = times(position)
    if (position >= Number(seek.max)) pause()
  }
  function advance(now) {
    if (!playing) return
    show(position + Math.max(0, now - previous) * Number($('speed').value))
    previous = now
    if (playing) frame = requestAnimationFrame(advance)
  }
  function play() {
    if (position >= Number(seek.max)) {
      reset()
      show(0)
    }
    playing = true
    previous = performance.now()
    run.replaceChildren(icon('pause'))
    run.setAttribute('aria-label', '일시정지')
    frame = requestAnimationFrame(advance)
  }
  run.onclick = () => (playing ? pause() : play())
  seek.oninput = () => {
    show(Number(seek.value))
    pause()
  }
  scenario.onchange = () => {
    pause()
    reset()
    show(0)
    play()
  }
  timing.onchange = () => {
    choices()
    scenario.onchange()
  }
  policy.onchange = () => {
    const at = position,
      resume = playing
    pause()
    reset()
    show(at)
    if (resume) play()
  }
  return {
    open() {
      reset()
      show(0)
      play()
    },
    close() {
      pause()
      a?.destroy()
      b?.destroy()
    },
  }
}
