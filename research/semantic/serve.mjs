// PORT=3000 node research/semantic/serve.mjs  (Node 22+)
// The only application-specific route accepts complete replacement hypotheses.
// Do not expose model files, serve the repository or log requests.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { valid } from '../../public/schema.js'

function editor() {
  const $ = (selector) => document.querySelector(selector)
  const input = $('#text')
  const dialog = $('dialog')
  const { render } = createRenderer($('#surface'))
  const examples = [
    ['split', '점수판', '두 팀의 점수판이 필요해'],
    ['spark', '무작위 추첨', '지원자들 중에 한 명 뽑아 줘'],
    ['timer', '집중 타이머', '25분 집중, 5분 휴식 타이머'],
    ['checklist', '체크리스트', '장보기 체크리스트에 우유, 달걀, 빵 넣어 줘'],
    ['coins', '더치페이', '86,000원 4명이서 더치페이'],
  ]
  for (const node of document.querySelectorAll(
    '#lab, #lab-link, #history, .repository, .input-options, #edit-rule, #tip, #guide'
  ))
    node.remove()
  $('#ideas').replaceChildren()
  $('#mic').replaceWith(button('reset', '되돌리기', restore))
  $('#metric').remove()
  $('#route').hidden = false
  for (const span of document.querySelectorAll('[data-icon]'))
    span.replaceWith(icon(span.dataset.icon))
  const samples = examples.map(([name, label, text]) =>
    button(
      name,
      label,
      () => {
        input.value = text
        request(true)
      },
      'secondary'
    )
  )
  $('#ideas').append(...samples)
  $('#empty').hidden = false
  $('#code').disabled = true
  document.body.hidden = false

  let saved = { text: '', specs: [], path: '' }
  let shown = saved
  let phase = 'committed'
  let pending
  let timer
  function message(text = '') {
    $('#message').textContent = text
    $('#message').hidden = !text
  }
  function refresh() {
    if (!$('#process-view').hidden) showProcess($('#process-view'), shown.specs, shown.text, phase)
  }
  function display(next, mode) {
    render(next.specs, mode === 'committed' ? next.specs : saved.specs)
    shown = next
    phase = mode
    if (mode === 'committed') saved = next
    $('#empty').hidden = !!shown.specs.length
    $('#code').disabled = !shown.specs.length
    const meaning = {
      action: '동작 설계',
      record: '기록 구조 검사',
      'guard/B': '기록 모델 B',
      'guard/parallel': '병렬 설계',
      'guard/interactive': '바로 쓰는 기능',
      'guard/repair': '구조 교정',
    }
    $('#route').textContent = shown.path
      ? (phase === 'preview' ? '미리보기 · Enter로 적용' : '적용됨') +
        ' · ' +
        (meaning[shown.path] || shown.path)
      : ''
    samples.forEach((b, i) => b.setAttribute('aria-pressed', examples[i][2] === shown.text))
    refresh()
  }
  function cancel() {
    clearTimeout(timer)
    pending?.abort()
    message()
  }
  function restore() {
    cancel()
    input.value = saved.text
    display(saved, 'committed')
    input.select()
  }
  function request(commit) {
    cancel()
    const text = input.value.trim()
    if (!text) return display(saved, 'waiting')
    const controller = new AbortController()
    pending = controller
    const { signal } = controller
    async function update() {
      try {
        const response = await fetch('/plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
          redirect: 'error',
          signal,
        })
        if (!response.ok) throw new Error()
        const { specs, path } = await response.json()
        if (signal.aborted) return
        if (specs?.length) display({ text, specs, path }, commit ? 'committed' : 'preview')
        else {
          display(saved, commit ? 'unrecognized' : 'waiting')
          if (commit) message('요청을 이해하지 못했어요. 다른 표현으로 입력해 주세요.')
        }
      } catch {
        if (signal.aborted) return
        display(saved, 'waiting')
        message('앱을 만들지 못했어요. 로컬 서버를 확인하고 다시 시도해 주세요.')
      }
    }
    if (commit) update()
    else timer = setTimeout(update, 60)
  }
  input.oninput = () => request(false)
  input.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.isComposing && !event.shiftKey) {
      event.preventDefault()
      $('#prompt').requestSubmit()
    }
  }
  $('#prompt').onsubmit = (event) => {
    event.preventDefault()
    request(true)
    input.select()
  }
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || dialog.open) return
    if (document.body.classList.contains('big')) $('#expand').click()
    else restore()
  })
  for (const id of ['live', 'process']) {
    $('#' + id).onclick = () => {
      for (const view of ['live', 'process']) {
        $('#' + view).setAttribute('aria-pressed', view === id)
        $('#' + view + '-view').hidden = view !== id
      }
      refresh()
    }
  }
  $('#expand').onclick = () => {
    const big = document.body.classList.toggle('big')
    const control = $('#expand')
    control.replaceChildren(icon(big ? 'shrink' : 'expand'))
    control.title = big ? '원래 크기로' : '크게 보기'
    control.setAttribute('aria-label', control.title)
    window.scrollTo(0, 0)
  }
  function open(title, ...children) {
    $('#dialog-title').textContent = title
    $('#body').replaceChildren(...children)
    dialog.showModal()
  }
  $('#close').onclick = () => dialog.close()
  $('#help').onclick = () =>
    open(
      '로컬 실험 가이드',
      el(
        'p',
        '',
        '입력 중인 문장을 이 컴퓨터의 로컬 서버에서 해석합니다. 요청마다 새 앱을 제안합니다.'
      ),
      el(
        'p',
        '',
        '입력하면서 미리 보고 Enter로 적용하세요. Shift + Enter로 줄을 바꾸고 Esc로 마지막 적용 화면을 다시 엽니다.'
      ),
      el(
        'p',
        '',
        '생성 과정에서 동작을 확인하세요. HTML 저장은 앱의 초기 설정만 내보냅니다. 새로고침하면 입력값이 사라집니다.'
      )
    )
  $('#code').onclick = () => {
    const specs = shown.specs
    const save = button(
      'download',
      'HTML 저장',
      async () => {
        save.disabled = true
        try {
          downloadHTML(await portable(specs))
        } catch {
          save.textContent = '다시 시도'
        } finally {
          save.disabled = false
        }
      },
      'primary'
    )
    open('앱 명세', save, el('pre', '', JSON.stringify(specs, null, 2)))
  }
  samples[0].click()
}

// Reuse Daero's HTML and browser modules. No bundled model or browser AI.
async function assets() {
  const read = (name) => readFile(new URL('../../public/' + name, import.meta.url))
  const html = (await read('index.html'))
    .toString()
    .replace('<body>', '<body hidden>')
    .replace('maxlength="2000"', 'maxlength="512"')
    .replace('Daero · 말하는 대로 만드는 앱', 'Daero · 로컬 모델 실험')
    .replace('로컬 모드', '로컬 모델 실험')
    .replace(/<meta\s+name="description"[^>]*>/, '')
  const app = `import { button, createRenderer, el } from './widgets.js'
    import { icon } from './icons.js'
    import { showProcess } from './process-view.js'
    import { portable, downloadHTML } from './portable.js'
    ;(${editor.toString()})()`
  const files = new Map([
    ['/', html],
    ['/index.html', html],
    ['/app.js', app],
  ])
  for (const name of [
    'style.css',
    'widgets.css',
    'process.css',
    'logo.svg',
    'valley.webp',
    'widgets.js',
    'icons.js',
    'program.js',
    'program-view.js',
    'expr.js',
    'schema.js',
    'process-view.js',
    'formula.js',
    'landscape.js',
    'question-review.js',
    'query.js',
    'outline.js',
    'portable.js',
  ])
    files.set('/' + name, await read(name))
  return files
}

const mime = {
  js: 'text/javascript',
  css: 'text/css',
  webp: 'image/webp',
  svg: 'image/svg+xml',
}
export async function demoServer(planner) {
  const files = await assets()
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
    )
    const send = (code, data = '', type = 'text/plain') =>
      res.writeHead(code, { 'Content-Type': type + '; charset=utf-8' }).end(data)
    const host = '127.0.0.1:' + req.socket.localPort
    const { origin, 'sec-fetch-site': site } = req.headers
    if (
      req.headers.host !== host ||
      (origin !== undefined && origin !== 'http://' + host) ||
      (site && !['none', 'same-origin'].includes(site))
    )
      return send(403)
    if (req.method === 'GET' && files.has(req.url))
      return send(200, files.get(req.url), mime[req.url.split('.').at(-1)] ?? 'text/html')
    if (req.url !== '/plan' || req.method !== 'POST') return send(404)
    if (!origin) return send(403)
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return send(415)
    let text
    try {
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 4096) return send(413)
      }
      text = JSON.parse(body)?.text
      if (typeof text !== 'string' || !text.trim() || text.length > 512) return send(400)
    } catch {
      return send(400)
    }
    if (res.destroyed) return
    try {
      const { path, specs } = planner.inspect(text)
      if (specs != null && !valid(specs)) return send(500)
      send(200, JSON.stringify({ path, specs: specs ?? null }), 'application/json')
    } catch {
      send(500)
    }
  })
  server.once('close', () => planner.close())
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid PORT')
  const { createSemantic } = await import('./planner.mjs')
  const server = await demoServer(
    createSemantic('encoder', { overlap: process.env.OVERLAP === '1' })
  )
  server.listen(port, '127.0.0.1', () =>
    console.log('Daero http://127.0.0.1:' + server.address().port)
  )
  const stop = () => {
    server.close()
    server.closeAllConnections()
  }
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
}
