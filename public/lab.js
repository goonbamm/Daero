import { mount } from './browser.js'
import { icon } from './icons.js'
import traces from './traces.js'

const times = (n) => (n / 1000).toFixed(2) + '초'

// The session only sees events up to the playhead. Reference targets are used
// to annotate the display; they are never passed to the planner.
export function createLab() {
  const $ = (s) => document.getElementById(s)
  const scenario = $('scenario'),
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
  titles.forEach((title, i) => scenario.add(new Option(title, i)))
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
    const view = mount($(id + '-view'), { policy: mode })
    const turn = view.session.begin()
    empty.hidden = false
    empty.replaceChildren(
      icon('wave'),
      mode === 'final' ? '최종 결과를 기다리는 중' : '단어를 기다리는 중'
    )
    phase.textContent = '대기'
    phase.className = ''
    let first = null
    function push([at, text], final) {
      const { visible } = final ? turn.commit(text) : turn.preview(text)
      const ready = visible.length > 0
      empty.hidden = ready
      const fits =
        ready &&
        visible.every((s) => trace.target.some((t) => JSON.stringify(s) === JSON.stringify(t)))
      if (!fits) first = null
      else if (first === null) first = at
      if (ready) {
        phase.textContent = fits ? times(first) + '에 표시' : '목표와 다름'
        phase.className = fits ? 'ok' : 'miss'
        if (final && id === 'a') {
          const lead = at - first
          $('lab-note').textContent = !fits
            ? '인식한 문장이 원문과 달라 원하는 구성을 만들지 못했습니다. 도구의 값과 원문을 비교해 보세요.'
            : lead > 0
              ? '첫 도구가 최종 인식보다 ' +
                times(lead) +
                ' 먼저 준비됐습니다. 전사 시각을 기준으로 계산한 값입니다.'
              : '첫 도구가 최종 인식과 동시에 준비됐습니다.'
        }
      } else {
        phase.textContent = final ? '미인식' : '대기'
        phase.className = ''
        empty.replaceChildren(
          icon('wave'),
          final
            ? '인식하지 못했어요'
            : mode === 'final'
              ? '최종 결과를 기다리는 중'
              : '단서를 기다리는 중'
        )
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
    trace = traces[Number(scenario.value)]
    seek.max = trace.events.at(-1)[0]
    $('reference').textContent = '원문  ·  ' + trace.text
    $('speech-end').textContent = '발화 끝 ' + times(trace.speechEnd)
    $('endpoint').textContent = '인식 확정 ' + times(Number(seek.max))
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
      $('transcript').textContent = event[1] || '인식 중'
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
