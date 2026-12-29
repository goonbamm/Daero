import { createRenderer } from '/public/widgets.js'
import { writeKey } from '/public/program.js'
import { icon } from '/public/icons.js'
import { cues, stage, migrate } from './stage.js'
import { Endpoint } from './endpoint.js'

const $ = (id) => document.getElementById(id)
const modes = document.querySelectorAll('input[name=mode]')
const mode = () => document.querySelector('input[name=mode]:checked').value
const blockMs = 80
const blockBytes = 2560
const limit = 14000
const seconds = (ms) => (ms / 1000).toFixed(2) + '초'
const local = location.hostname === '127.0.0.1' && location.protocol === 'http:'
const checkup = local && location.pathname === '/check' ? await import('./check.js') : null
const hasAudio = local && typeof AudioContext !== 'undefined'
const hasMic = hasAudio && !!navigator.mediaDevices?.getUserMedia && !!window.AudioWorkletNode
const firstTitle = $('empty-title').textContent
let firstCopy = $('empty-copy').textContent
let hasExample = false
const meter = $('wave').getContext('2d')
const samples = new Float32Array(72)
let active = null
let shown = null
let other = null

for (const span of document.querySelectorAll('[data-icon]'))
  span.replaceWith(icon(span.dataset.icon))

function message(id, value = '') {
  $(id).hidden = !value
  if ($(id).textContent !== value) $(id).textContent = value
}

function modeChanged() {
  const text = mode() === 'text'
  $('route').textContent =
    mode() === 'staged'
      ? '인코더가 파악한 입력란을 먼저 열고, 계산 방식이 정해지면 앱으로 연결합니다.'
      : text
        ? 'Zipformer가 음성을 문장으로 바꾼 뒤 기존 텍스트 설계기가 앱을 만듭니다.'
        : 'Zipformer의 음성 특징에서 입력 항목과 계산 방식을 예측합니다.'
  $('transcription').hidden = !text
  $('transcript').textContent = text ? shown?.transcript || '입력을 기다립니다.' : ''
  message(
    'prior',
    shown && shown.mode !== mode()
      ? '지금 보이는 앱은 이전 방식으로 만들었습니다. 새 입력부터 선택한 방식이 적용됩니다.'
      : ''
  )
}

function controls(state) {
  const busy = !!active
  $('endpoint').disabled = busy || !hasMic
  for (const radio of modes) radio.disabled = busy
  for (const id of ['mic', 'example']) {
    $(id).disabled = busy || !(id === 'example' ? hasExample : hasMic)
    $(id).hidden = busy
  }
  for (const id of ['stop', 'cancel']) {
    $(id).disabled = !busy || (id === 'stop' && (!active?.listening || active.draining))
    $(id).hidden = !busy
  }
  $('reset').hidden = busy || $('metrics').hidden
  $('status').textContent = state
  $('status').classList.toggle('live', !!active?.listening)
  checkup?.controls(busy)
}

function draw(block) {
  if (block) {
    const pcm = new DataView(block)
    let peak = 0
    for (let i = 0; i < block.byteLength; i += 2)
      peak = Math.max(peak, Math.abs(pcm.getInt16(i, true)))
    samples.copyWithin(0, 1)
    samples[samples.length - 1] = Math.sqrt(peak / 32768)
  } else samples.fill(0)
  meter.clearRect(0, 0, 720, 150)
  for (let i = 0; i < samples.length; i++) {
    const h = Math.max(6, 148 * samples[i])
    meter.fillStyle = samples[i] > 0.02 ? '#3157e5' : '#c4d1f0'
    meter.beginPath()
    meter.roundRect(i * 10 + 2, 75 - h / 2, 6, h, 3)
    meter.fill()
  }
}

// Keep the renderer and edited form separate for incompatible plans. No
// preview can migrate rows from a different request, even on a title match.
function revise(old, packet) {
  const { source, slots } = packet
  const spec = Object.freeze([Object.freeze({ type: 'program', source })])
  let view = old
  if (!view) {
    const node = document.createElement('div')
    const renderer = createRenderer(node, { language: 'ko' })
    view = { node, renderer, edited: false, mode: mode() }
    const mark = () => {
      view.edited = true
    }
    node.addEventListener('input', mark, true)
    node.addEventListener('change', mark, true)
    node.addEventListener(
      'click',
      (e) => {
        if (e.target.closest('button')) mark()
      },
      true
    )
  }
  // An empty committed snapshot keeps the latest value when a prior
  // projection reappears. Guard compatibility before asking the VM to fork.
  if (view.source !== source) view.renderer.render(spec, [], { sameTurn: !!old })
  Object.assign(view, { source, slots, final: packet.final })
  if (view.mode === 'text' && typeof packet.transcript === 'string')
    view.transcript = packet.transcript
  return view
}

function show() {
  $('empty').hidden = !!shown
  $('surface').hidden = !shown
  $('inspect').hidden = !shown || !!shown.staging
  if (shown) {
    if ($('surface').firstChild !== shown.node) $('surface').replaceChildren(shown.node)
    if (shown.refocus) {
      shown.refocus.focus({ preventScroll: true })
      delete shown.refocus
    }
    $('source').textContent = shown.source ?? ''
    const slots = shown.slots ?? []
    $('slots').hidden = $('slot-heading').hidden = !slots.length
    $('slots').textContent = slots.map((row, i) => i + '  ' + JSON.stringify(row)).join('\n')
    message(
      'phase',
      shown.final ? '확정' : other ? '입력한 초안' : shown.staging ? '입력 준비' : '초안'
    )
  } else {
    $('surface').replaceChildren()
    $('source').textContent = $('slots').textContent = ''
    message('phase', '결과 대기')
  }
  message('alternate', other ? (other.final ? '새 최종 앱 보기' : '입력한 초안 보기') : '')
}

function proposal(run, packet) {
  const { source, final, partial } = packet
  if (source && typeof source !== 'string') throw Error('Invalid program')
  if (run.mode === 'staged') {
    const chips = cues(partial)
    $('cues').hidden = !chips.length
    $('cues').replaceChildren(
      ...chips.map((t) => {
        const s = document.createElement('span')
        s.textContent = t
        return s
      })
    )
    if (
      !final &&
      !source &&
      (partial?.team || partial?.field) &&
      (!shown || shown.staging || !shown.edited)
    ) {
      if (shown && !shown.staging) {
        shown.renderer.destroy()
        shown = null
      }
      shown = stage(shown, partial)
      run.lastSource = null
      show()
      return
    }
  }
  if (source && shown?.staging) {
    const next = revise(null, packet)
    if (migrate(shown, next)) {
      shown.renderer.destroy()
      shown = next
      message('notice')
    } else {
      next.renderer.destroy()
      if (final) other = revise(null, packet)
      message(
        'notice',
        final
          ? '입력한 값은 이 초안에 보관했습니다. 최종 앱은 따로 열어 보세요.'
          : '편집 중인 초안을 유지하고 있습니다.'
      )
    }
  } else if (source && (!shown || writeKey(shown.source, true) === writeKey(source, true))) {
    shown = revise(shown, packet)
    message('notice')
  } else if (shown?.edited) {
    if (source && final) {
      other = revise(null, packet)
      message(
        'notice',
        '입력 항목이나 저장 방식이 달라졌습니다. 두 앱을 따로 열고 입력값을 그대로 두었습니다.'
      )
    } else {
      message(
        'notice',
        final
          ? '최종 설계를 확정하지 못해 입력한 초안을 유지했습니다.'
          : '입력한 초안을 유지하며 다음 음성을 기다립니다.'
      )
    }
  } else {
    const next = source ? revise(null, packet) : null
    shown?.renderer.destroy()
    shown = next
  }
  if (source && source !== run.lastSource) $('changes').textContent = ++run.changes + '회'
  run.lastSource = source
  if (final && shown?.staging) {
    shown.hint.textContent = other
      ? '입력값을 확인한 뒤 최종 앱에 옮겨 주세요. 자동으로 기록되지 않습니다.'
      : '설계를 확정하지 못했습니다. 입력한 값은 이 화면에만 남아 있습니다.'
  }
  show()
  if (final && !source) $('phase').textContent = '보류'
}

function stopAudio(run) {
  clearTimeout(run.timer)
  clearTimeout(run.deadline)
  run.audio?.getTracks().forEach((t) => t.stop())
  run.processor?.disconnect()
  run.input?.disconnect()
  if (run.ctx && run.ctx.state !== 'closed') run.ctx.close().catch(() => {})
  run.ctx = null
  run.fetcher.abort()
}

function settle(run, state, error = '') {
  if (active !== run) return
  active = null
  $('cues').hidden = true
  clearTimeout(run.timeout)
  stopAudio(run)
  run.socket?.close()
  controls(state)
  message('message', error)
}

function cancel(run, error = '') {
  if (active !== run) return
  settle(run, error ? '입력 중단' : '입력 취소', error)
  if (error && shown?.edited) {
    run.previous?.renderer.destroy()
    run.previousOther?.renderer.destroy()
    message('notice', '음성 입력은 중단되었지만 편집한 초안은 유지했습니다.')
    return
  }
  shown?.renderer.destroy()
  other?.renderer.destroy()
  shown = run.previous
  other = run.previousOther
  show()
  message('notice', shown ? '이전 실험 화면으로 돌아왔습니다.' : '')
  $('empty-title').textContent = firstTitle
  $('empty-copy').textContent = firstCopy
  modeChanged()
}

function finish(run) {
  if (active !== run || !run.listening || run.draining) return
  if (run.processor && run.sent < limit) {
    // Stop the physical input first, then drain the port before sending
    // 'stop'. Already queued blocks precede the padded tail and the ack.
    run.draining = true
    controls('마지막 음성 전송 중')
    clearTimeout(run.deadline)
    run.audio.getTracks().forEach((t) => t.stop())
    run.processor.port.postMessage('flush')
    run.deadline = setTimeout(() => cancel(run, '마지막 음성을 전송할 수 없습니다.'), 1500)
    return
  }
  endStream(run)
}

function endStream(run) {
  if (active !== run || !run.listening) return
  run.listening = false
  stopAudio(run)
  controls('마지막 결과 확인 중')
  if (run.socket.readyState !== WebSocket.OPEN) return cancel(run, '서버 연결이 끊어졌습니다.')
  run.socket.send('stop')
}

function send(run, bytes) {
  if (active !== run || !run.listening || run.sent >= limit) return
  if (run.socket.readyState !== WebSocket.OPEN || run.socket.bufferedAmount > 65536) {
    cancel(run, '음성 전송이 지연되어 중단했습니다. 다시 시작해 주세요.')
    return
  }
  draw(bytes)
  run.socket.send(bytes)
  run.sent += blockMs
  $('sent').textContent = seconds(run.sent)
  if (run.sent >= limit) finish(run)
}

function receive(run, packet) {
  if (packet.error) throw Error('Stream error')
  if (!Number.isFinite(packet.audioMs) || typeof packet.final !== 'boolean')
    throw Error('Missing stream metadata')
  $('elapsed').textContent = $('processed').textContent = seconds(packet.audioMs)
  if (run.mode === 'text' && typeof packet.transcript === 'string') {
    $('transcript').textContent = packet.transcript || '아직 인식된 문장이 없습니다.'
  }
  proposal(run, packet)
  if (!packet.final) return
  checkup?.score(packet)
  if (!packet.source && !shown) {
    $('empty-title').textContent = '앱을 확정할 수 없어요'
    $('empty-copy').textContent = '기록할 항목과 원하는 계산을 함께 말해 보세요.'
  }
  run.previous?.renderer.destroy()
  run.previousOther?.renderer.destroy()
  settle(run, packet.source ? '입력 완료' : '설계 보류')
}

// Pace the local example against absolute playback deadlines. Waiting a
// fresh 80 ms after every send accumulated timer and drawing overhead.
async function example(run) {
  const response = await fetch('/example.wav', { signal: run.fetcher.signal })
  if (!response.ok) throw Error('Example unavailable')
  const buffer = await response.arrayBuffer()
  if (active !== run) return
  const wav = await run.ctx.decodeAudioData(buffer)
  if (active !== run) return
  if (wav.sampleRate !== 16000 || wav.numberOfChannels !== 1 || wav.duration > limit / 1000)
    throw Error('Expected short 16 kHz mono file')
  const channel = wav.getChannelData(0)
  const player = run.ctx.createBufferSource()
  player.buffer = wav
  player.connect(run.ctx.destination)
  run.input = player
  run.start = () => {
    const audioStart = run.ctx.currentTime
    player.start()
    const started = performance.now()
    let offset = 0
    const nextMs = () => (Math.min(offset + blockBytes / 2, channel.length) * 1000) / wav.sampleRate
    function schedule() {
      const elapsed = Math.min(
        performance.now() - started,
        (run.ctx.currentTime - audioStart) * 1000
      )
      run.timer = setTimeout(transmit, Math.max(1, Math.ceil(nextMs() - elapsed)))
    }
    function transmit() {
      if (active !== run || !run.listening) return
      // Both clocks must cover these samples. Timers can fire early or the
      // audio device may be suspended. Never expose the next packet early.
      if (
        performance.now() - started < nextMs() ||
        (run.ctx.currentTime - audioStart) * 1000 < nextMs()
      )
        return schedule()
      const packet = new DataView(new ArrayBuffer(blockBytes))
      for (let i = 0; i < blockBytes / 2 && offset < channel.length; i++) {
        const sample = Math.round(channel[offset++] * 32768)
        packet.setInt16(i * 2, Math.max(-32768, Math.min(32767, sample)), true)
      }
      send(run, packet.buffer)
      if (offset === channel.length) finish(run)
      else if (active === run && run.listening) schedule()
    }
    schedule()
  }
}

async function microphone(run) {
  await run.ctx.audioWorklet.addModule('/pcm.js')
  if (active !== run) return
  const inputOptions = { channelCount: 1 }
  // A comparison must request the same capture settings after a route
  // change. Browsers may ignore this opt-in. Defaults are unchanged.
  if (new URLSearchParams(location.search).get('denoise') === 'off')
    inputOptions.noiseSuppression = { ideal: false }
  const audio = await navigator.mediaDevices.getUserMedia({ audio: inputOptions })
  if (active !== run) {
    audio.getTracks().forEach((track) => track.stop())
    return
  }
  run.audio = audio
  const input = (run.input = run.ctx.createMediaStreamSource(audio))
  const processor = (run.processor = new AudioWorkletNode(run.ctx, 'daero-pcm'))
  const endpoint = $('endpoint').checked ? new Endpoint() : null
  processor.port.onmessage = ({ data }) => {
    if (active !== run || !run.listening) return
    if (data === 'flushed') return endStream(run)
    send(run, data)
    if (!endpoint || active !== run || run.draining) return
    if (endpoint.accept(data)) return finish(run)
    const waiting = endpoint.quiet >= 32
    if (waiting !== !!run.waiting) {
      run.waiting = waiting
      $('status').textContent = waiting ? '이어 말해도 돼요' : '듣고 있습니다'
    }
  }
  processor.onprocessorerror = () => cancel(run, '음성 입력을 처리할 수 없습니다.')
  audio.getAudioTracks()[0].onended = () => finish(run)
  run.start = () => {
    input.connect(processor)
    processor.connect(run.ctx.destination)
    run.deadline = setTimeout(() => finish(run), limit)
  }
}

function connect(run) {
  const route = checkup ? 'paired' : run.mode
  const socket = (run.socket = new WebSocket('ws://' + location.host + '/stream?mode=' + route))
  socket.onclose = socket.onerror = () => cancel(run, '서버 연결을 확인하고 다시 시작해 주세요.')
  socket.onmessage = (event) => {
    if (active !== run) return
    try {
      const packet = JSON.parse(event.data)
      if (!run.ready) {
        if (!packet.ready) return cancel(run, '서버에서 음성 입력을 시작할 수 없습니다.')
        run.ready = run.listening = true
        controls(run.sample ? '예시 재생 중' : '듣고 있습니다')
        run.start()
      } else receive(run, packet)
    } catch {
      cancel(run, '설계 결과를 처리할 수 없습니다. 다시 시도해 주세요.')
    }
  }
}

function canDiscard() {
  return (
    !(shown?.edited || other?.edited) ||
    window.confirm('새 실험을 시작하면 현재 입력한 값이 사라집니다. 계속할까요?')
  )
}
function clearReadings() {
  $('cues').hidden = true
  draw()
  $('sent').textContent = $('elapsed').textContent = $('processed').textContent = seconds(0)
  $('changes').textContent = '0회'
  $('inspect').open = false
  message('notice')
  message('message')
  modeChanged()
}
async function begin(sample) {
  if (checkup && (sample || checkup.complete())) return
  if (active || !canDiscard()) return
  if (!(sample ? hasExample : hasMic)) return
  const run = (active = {
    sample,
    mode: mode(),
    previous: shown,
    previousOther: other,
    sent: 0,
    changes: 0,
    fetcher: new AbortController(),
  })
  shown = other = null
  clearReadings()
  show()
  $('empty-title').textContent = '첫 설계를 기다립니다'
  $('empty-copy').textContent = '충분한 단서가 모이면 계산 결과와 입력란이 나타나요.'
  $('metrics').hidden = false
  controls(sample ? '예시 준비 중' : '마이크 준비 중')
  run.timeout = setTimeout(
    () => cancel(run, '응답 대기 시간이 지났습니다. 다시 시작해 주세요.'),
    45000
  )
  try {
    run.ctx = new AudioContext({ sampleRate: 16000 })
    if (run.ctx.sampleRate !== 16000) throw Error('Unsupported sample rate')
    await run.ctx.resume()
    if (active !== run) return
    await (sample ? example(run) : microphone(run))
    if (active !== run) return
    controls('서버 연결 중')
    connect(run)
  } catch {
    cancel(
      run,
      sample
        ? '예시를 재생할 수 없습니다. 음성 파일과 브라우저를 확인해 주세요.'
        : '마이크 권한과 오디오 장치를 확인해 주세요.'
    )
  }
}

function reset() {
  if (active || !canDiscard()) return
  shown?.renderer.destroy()
  other?.renderer.destroy()
  shown = other = null
  clearReadings()
  show()
  $('metrics').hidden = true
  $('empty-title').textContent = firstTitle
  $('empty-copy').textContent = firstCopy
  controls('입력 대기 중')
}
$('alternate').onclick = () => {
  if (active || !other) return
  ;[shown, other] = [other, shown]
  show()
}
$('mic').onclick = () => begin(false)
$('example').onclick = () => begin(true)
$('stop').onclick = () => {
  if (active) finish(active)
}
$('cancel').onclick = () => {
  if (active) cancel(active)
}
$('reset').onclick = reset
for (const radio of modes) radio.onchange = modeChanged
window.addEventListener('pagehide', () => {
  if (active) cancel(active)
})
window.addEventListener('keydown', (event) => {
  if (active && event.key === 'Escape' && !event.isComposing && !shown?.composing) cancel(active)
})
if (checkup || new URLSearchParams(location.search).get('mode') === 'staged')
  document.querySelector('input[value=staged]').checked = true
$('endpoint-option').hidden = !hasMic
$('endpoint').checked = hasMic && new URLSearchParams(location.search).get('end') === 'auto'
const manualTip = $('tip').textContent
function updateTip() {
  if (hasMic)
    $('tip').textContent = $('endpoint').checked
      ? '말을 길게 쉬면 중간에 끝날 수 있어요. 최대 14초 동안 이 컴퓨터 안에서 처리합니다.'
      : manualTip
}
$('endpoint').onchange = updateTip
updateTip()
reset()
if (!hasMic)
  $('tip').textContent = local
    ? '이 브라우저에서는 실시간 마이크 입력을 사용할 수 없습니다.'
    : '로컬 서버의 127.0.0.1 주소로 열어 주세요.'
if (hasAudio && !checkup) {
  hasExample = await fetch('/example.wav', { method: 'HEAD' }).then(
    (response) => response.ok,
    () => false
  )
}
$('example').disabled = !!active || !hasExample
if (!hasExample) {
  firstCopy = hasMic
    ? '“팀별로 점수를 기록하고 합계를 보여 줘.”라고 말해 보세요.'
    : $('tip').textContent
  if (!active && !shown) $('empty-copy').textContent = firstCopy
  $('example').textContent = '예시 없음'
}
checkup?.prepare()
