import { local } from './route.mjs'
import { compile } from '../compact/compiler.mjs'
import { programView } from '../../public/program-view.js'

const $ = (id) => document.getElementById(id)
let active, voice, timer, started
function render(src) {
  const view = document.createElement('div')
  view.className = 'program'
  programView(view, { source: compile(src) }, true)
  return view
}
function cancel() {
  clearTimeout(timer)
  active?.abort.abort()
  active = undefined
  $('preview').replaceChildren()
  $('app').hidden = false
  $('code').textContent = $('app').dataset.source || ''
}
function commit(job) {
  if (job !== active || !job.done || !job.final) return
  const view = render(job.done)
  $('app').replaceChildren(view)
  $('app').dataset.source = job.done
  $('code').textContent = job.done
  $('preview').replaceChildren()
  $('app').hidden = false
  $('status').textContent =
    (job.local ? '기기 내 계산' : 'GPT') +
    ' · 사용 가능 · 텍스트 확정 후 ' +
    Math.round(performance.now() - job.final) +
    ' ms'
  active = undefined
}
async function start(text, final) {
  cancel()
  if (!text) return
  const job = (active = { text, abort: new AbortController(), final })
  $('status').textContent = final ? '생성 중' : '발화 중 미리 생성하고 있습니다'
  try {
    const simple = local(text)
    if (simple) {
      job.done = simple
      job.local = true
      commit(job)
      return
    }
    const res = await fetch('/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: job.abort.signal,
    })
    if (!res.ok) throw Error('서버 연결 실패')
    let pending = '',
      src = '',
      last = ''
    for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
      if (active !== job) return
      const rows = (pending + chunk).split('\n')
      pending = rows.pop()
      for (const row of rows) {
        const e = JSON.parse(row)
        if (e.error) throw Error(e.error)
        if (e.src) {
          if (e.src !== src) throw Error('불완전한 응답')
          job.done = e.src
          commit(job)
          return
        }
        src += e.delta
        $('code').textContent = src
        const cut = src.lastIndexOf('\n')
        if (cut < 0 || last === src.slice(0, cut)) continue
        last = src.slice(0, cut)
        try {
          const view = render(last)
          if (!view.querySelector('input,button.pg-action,output,select,textarea')) continue
          $('preview').replaceChildren(view)
          $('app').hidden = true
          $('status').textContent = '생성 중 · 미리보기'
        } catch {
          /* incomplete declaration, wait for next line */
        }
      }
    }
    throw Error('응답 중단')
  } catch (e) {
    if (active !== job) return
    cancel()
    $('status').textContent = e.message
  }
}
function finish() {
  clearTimeout(timer)
  const text = $('goal').value.trim(),
    now = performance.now()
  if (active && active.text === text) {
    active.final = now
    try {
      commit(active)
    } catch {
      cancel()
      $('status').textContent = '컴파일 실패'
    }
  } else start(text, now)
}
function stop() {
  const r = voice
  voice = null
  r?.abort()
  cancel()
  $('status').textContent = '중단됨'
}
$('goal').oninput = stop
$('cancel').onclick = stop
$('make').onclick = () => {
  if (voice) stop()
  finish()
}
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
$('voice').disabled = !Recognition
$('voice').onclick = () => {
  stop()
  const r = (voice = new Recognition())
  started = false
  r.lang = 'ko-KR'
  r.interimResults = true
  $('status').textContent = '듣고 있습니다'
  r.onresult = (e) => {
    if (r !== voice) return
    const parts = Array.from(e.results)
    const text = parts
      .map((x) => x[0].transcript)
      .join(' ')
      .trim()
    $('goal').value = text
    clearTimeout(timer)
    if (active && active.text !== text) cancel()
    if (parts.every((x) => x.isFinal)) {
      voice = null
      finish()
    } else if (!started && $('early').checked && text.length >= 12) {
      timer = setTimeout(() => {
        if (voice === r && $('early').checked) {
          started = true
          start(text, null)
        }
      }, 350)
    }
  }
  r.onerror = r.onend = () => {
    if (r === voice) {
      stop()
      $('status').textContent = '발화 확정 실패 · 텍스트를 확인해 주세요'
    }
  }
  r.start()
}
