import { createRenderer } from '../../public/widgets.js'

const $ = (id) => document.getElementById(id)
const prompts = JSON.parse($('data').textContent)
const timeline = $('time')
let renderer,
  run,
  shown,
  current,
  active = false,
  handle,
  last,
  position
const seconds = (ms) => (ms == null ? '—' : (ms / 1000).toFixed(1) + '초')
const shortLabel = (s) => s.replace(/^Make a live what-if.*?automatically\. /, '').slice(0, 60)
for (const [index, p] of prompts.entries())
  $('case').add(
    new Option(String(index + 1).padStart(2, '0') + '   ' + shortLabel(p.request), index)
  )

function render(position) {
  $('clock').textContent = seconds(position)
  timeline.value = position
  const frame = run.frames.findLast((row) => row.ms <= position)
  if (shown === frame) return
  shown = frame
  $('code').textContent = frame?.source ?? ''
  $('blank').hidden = Boolean(frame)
  $('blank').textContent = run.frames.length
    ? '첫 조작 요소를 기다리고 있어요.'
    : '실행 가능한 화면이 없었습니다.'
  renderer.render(frame ? [{ type: 'program', source: frame.source }] : [])
}
function pause() {
  active = false
  cancelAnimationFrame(handle)
  $('play').textContent = position >= run.doneMs ? '다시 재생' : '재생'
}
function choose() {
  run = current.runs[Number($('mode').value)]
  renderer?.destroy()
  renderer = createRenderer($('view'), { language: 'ko' })
  $('raw').textContent = run.raw
  $('first').textContent = seconds(run.firstMs)
  $('ready').textContent = seconds(run.ready)
  $('correct').textContent = seconds(run.useful)
  $('end').textContent = seconds(run.doneMs)
  $('outcome').textContent = run.pass ? '동작 통과' : run.finish ? '동작 불일치' : '완성 실패'
  $('outcome').className = run.pass ? 'success' : ''
  $('note').textContent = run.pass
    ? '마지막 규칙이 동작 검사를 통과했습니다.'
    : run.finish
      ? '실행은 되지만 요청과 다른 결과가 나왔습니다.'
      : run.frames.length
        ? '생성이 끝까지 유효하지 않았습니다. 마지막으로 실행할 수 있었던 초안만 남겼습니다.'
        : '실행 가능한 규칙을 얻지 못했습니다. 아래에서 원문을 확인할 수 있습니다.'
  timeline.max = position = run.doneMs
  shown = null
  pause()
  render(position)
  const peers = prompts.flatMap((p) => p.runs).filter((r) => r.label === run.label)
  $('counts').textContent =
    run.model +
    ' · ' +
    peers.length +
    '개 중 ' +
    peers.filter((r) => r.pass).length +
    '개 동작 통과'
}
function showPrompt() {
  const label = run?.label
  current = prompts[Number($('case').value)]
  $('request').textContent = current.request
  $('mode').replaceChildren(...current.runs.map((r, i) => new Option(r.label, i)))
  const index = current.runs.findIndex((r) => r.label === label)
  $('mode').selectedIndex = Math.max(0, index)
  choose()
}
function tick(now) {
  if (!active) return
  position = Math.min(run.doneMs, position + (now - last) * Number($('speed').value))
  last = now
  render(position)
  if (position >= run.doneMs) pause()
  else handle = requestAnimationFrame(tick)
}
$('case').onchange = showPrompt
$('mode').onchange = choose
timeline.oninput = () => {
  position = timeline.valueAsNumber
  pause()
  render(position)
}
$('play').onclick = () => {
  if (active) return pause()
  if (position >= run.doneMs) {
    position = 0
    renderer.destroy()
    renderer = createRenderer($('view'), { language: 'ko' })
    shown = null
    render(position)
  }
  active = true
  $('play').textContent = '일시 정지'
  last = performance.now()
  handle = requestAnimationFrame(tick)
}
showPrompt()
