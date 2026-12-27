import { mount } from './browser.js'
import { icon } from './icons.js'
import traces from './traces.js'
import clips from './utterances.js'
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
    goals:
      '합성 음성과 그때의 인식 문장을 재생합니다. 브라우저는 도착한 문장만 보고 앱을 만듭니다. 앱이 보이면 바로 값을 바꿔 보세요.',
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
    const voiced = timing.value === 'goals'
    $('lab').classList.toggle('voices', voiced)
    $('engine').textContent = voiced ? 'Zipformer · 합성 음성' : 'Vosk · 합성 음성 전사'
    if (voiced) clips.forEach(({ name }, i) => scenario.add(new Option(name, i)))
    else if (timing.value === 'examples')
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
    audio,
    audioID = 0,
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
    const judge = trace.wav ? null : createJudge(initial, trace.target)
    const waiting = mode === 'final' ? '최종 결과를 기다리는 중' : '단서를 기다리는 중'
    empty.hidden = initial.length > 0
    empty.replaceChildren(icon('wave'), waiting)
    phase.textContent = initial.length ? '이전 앱' : '대기'
    phase.className = ''
    let first = null,
      body = null
    function push([at, text], final) {
      const event = final ? turn.commit(text) : turn.preview(text)
      if (trace.wav) {
        // Never award an automatic score for opening a program. Record
        // when the current rules appeared and let the user try them out.
        const source = event.visible[0]?.source
        empty.hidden = event.visible.length > 0
        if (source) {
          const identity = source.slice(source.indexOf('\n') + 1)
          if (identity !== body) {
            first = at
            body = identity
          }
          phase.textContent = final ? '인식 확정 · 직접 사용해 보세요' : '듣는 중 · 사용 가능'
          phase.className = 'ok'
        } else {
          first = null
          body = null
          phase.textContent = final ? '인식 끝' : '듣는 중'
          phase.className = ''
          empty.replaceChildren(
            icon('wave'),
            final ? '이 문장으로 앱을 만들지 못했습니다.' : waiting
          )
        }
        if (final) {
          const delta = first - trace.speechEnd
          $('lab-note').textContent =
            first == null
              ? '확정한 문장을 원문과 비교해 보세요.'
              : '최종 규칙과 같은 앱이 ' +
                (delta === 0
                  ? '말끝에'
                  : '말끝 ' + times(Math.abs(delta)) + (delta < 0 ? ' 전' : ' 후') + '에') +
                ' 나타났습니다. 인식 문장 기준입니다. 계산과 동작은 직접 확인해 주세요.'
        }
        return
      }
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
    audioID++
    audio?.pause()
    playing = false
    run.replaceChildren(icon(position >= Number(seek.max) ? 'reset' : 'play'))
    run.setAttribute('aria-label', position >= Number(seek.max) ? '다시 재생' : '재생')
  }
  function reset() {
    a?.destroy()
    b?.destroy()
    audioID++
    audio?.pause()
    audio = null
    $('playback-error').hidden = true
    const i = Number(scenario.value)
    trace =
      timing.value === 'goals'
        ? clips[i]
        : timing.value === 'examples'
          ? traces[i]
          : { ...measured[i], ...measured[i][timing.value] }
    if (trace.wav) audio = new Audio(trace.wav)
    seek.max = trace.events.at(-1)[0]
    seek.step = trace.wav ? '0.1' : '1'
    $('reference').textContent = '원문  ·  ' + trace.text
    $('speech-end').textContent = '발화 끝 ' + times(trace.speechEnd)
    $('endpoint').textContent =
      (trace.stop === 'flush' ? '수동 종료 ' : '인식 확정 ') + times(Number(seek.max))
    $('lab-note').textContent =
      descriptions[policy.value] +
      ' 표시 시간은 전사 이벤트 기준입니다. 마이크, 추론, 화면 렌더링 속도는 기기마다 달라집니다.'
    a = panel('a', policy.value)
    b = trace.wav ? null : panel('b', 'final')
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
      b?.push(event, final)
    }
    seek.value = trace.wav ? position : Math.round(position)
    seek.setAttribute('aria-valuetext', times(position))
    $('elapsed').textContent = times(position)
    if (position >= Number(seek.max)) pause()
  }
  function advance(now) {
    if (!playing) return
    // During playback use the audio clock, then let recognition finish
    // at the recorded pace after the last sample.
    const elapsed = Math.max(0, now - previous) * Number($('speed').value)
    const audible = audio && position < trace.speechEnd && !audio.ended
    show(audible ? Math.max(position, audio.currentTime * 1000) : position + elapsed)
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
    if (audio && position < trace.speechEnd) {
      const id = ++audioID
      const fail = () => {
        if (id !== audioID || !playing) return
        audio?.pause()
        audio = null
        const report = $('playback-error')
        report.hidden = false
        report.textContent = '소리를 재생할 수 없어 인식 문장만 보여 드립니다.'
      }
      try {
        audio.playbackRate = Number($('speed').value)
        audio.currentTime = position / 1000
        audio.play().catch(fail)
      } catch {
        fail()
      }
    }
    run.replaceChildren(icon('pause'))
    run.setAttribute('aria-label', '일시정지')
    frame = requestAnimationFrame(advance)
  }
  $('speed').onchange = () => {
    if (audio) audio.playbackRate = Number($('speed').value)
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing && trace?.wav) pause()
  })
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
    open(voice = false, listenNow = false) {
      pause()
      if (voice || timing.value === 'goals') {
        timing.value = voice ? 'goals' : 'examples'
        choices()
      }
      reset()
      show(0)
      if (voice && !listenNow) pause()
      else play()
    },
    close() {
      pause()
      audio = null
      a?.destroy()
      b?.destroy()
    },
  }
}
