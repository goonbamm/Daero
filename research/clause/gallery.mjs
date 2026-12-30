// Frozen predictions and a separate, on-device generation path share a renderer.
// node gallery.mjs /path/to/demo.html [graded.json]
import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
import { compile } from '../compact/compiler.mjs'

const items = JSON.parse(readFileSync(process.argv[3] ?? 'graded.json', 'utf8'))
if (!Array.isArray(items) || !items.length) throw Error('Predictions required')
for (const item of items) {
  item.src ??= ''
  item.runnable = false
  if (item.src.trim()) {
    try {
      compile(item.src)
      item.runnable = true
    } catch (err) {
      item.problem = String(err.message)
    }
  }
}
const shell = readFileSync('../compact/gallery.html', 'utf8')
const header = shell
  .slice(0, shell.indexOf('<main>'))
  .replace('요청과 검증', '그래프')
  .replace('앱 목록', '요청 목록')
const dialog = shell
  .slice(shell.indexOf('<dialog '), shell.indexOf('</dialog>') + 9)
  .replace('앱 목록', '요청 목록')
if (!header.includes('id="details"') || !dialog.includes('id="list"'))
  throw Error('Unexpected gallery shell')

function gallery(items, compile, programView, predict) {
  const $ = (id) => document.getElementById(id)
  const drawer = document.querySelector('dialog')
  const initial =
    items.find((item) => !item.development && item.passed === true && item.runnable) ??
    items.find((item) => item.development && item.runnable) ??
    items.find((item) => item.runnable) ??
    items[0]
  const digits = (n) => String(n).padStart(2, '0')
  const cache = new Map()
  const state = (item) =>
    !item.runnable
      ? 'fail'
      : item.development
        ? 'pending'
        : item.passed === true
          ? 'pass'
          : item.passed === false
            ? 'fail'
            : 'pending'
  const label = (item) =>
    !item.runnable
      ? '실행 불가'
      : item.development
        ? '실행 예시'
        : item.passed === true
          ? '검증 통과'
          : item.passed === false
            ? '요구 사항 미충족'
            : '미평가'
  const title = (item) =>
    item.development ? '개발 예시 · 평가 제외' : '평가 요청 ' + digits(item.id)
  const measured = items.filter((x) => !x.development)
  const tested = measured.filter((x) => typeof x.passed === 'boolean')
  const stats =
    tested.length === measured.length && tested.length
      ? '평가 ' +
        tested.length +
        '개 중 ' +
        tested.filter((x) => x.passed && x.runnable).length +
        '개 통과'
      : ''
  $('score').textContent = stats
  let index = null
  let live = null
  let savedIndex = items.indexOf(initial)
  $('total').textContent = items.length
  function drawGraph(graph, clauses) {
    const segments = $('segments')
    segments.replaceChildren()
    for (const [i, part] of (clauses ?? []).entries()) {
      const tag = document.createElement('li')
      const count = document.createElement('b')
      const words = document.createElement('span')
      count.textContent = i + 1
      words.textContent = part
      tag.append(count, words)
      segments.append(tag)
    }
    segments.hidden = !segments.childElementCount
    const body = $('info')
    body.replaceChildren()
    if (!Array.isArray(graph) || !graph.every((n) => n?.op && Array.isArray(n.inputs))) {
      body.textContent = JSON.stringify(graph ?? null, null, 2)
      return
    }
    const label = document.createElement('p')
    label.textContent = graph.length
      ? graph.length + '개 노드 · ' + graph.reduce((sum, n) => sum + n.inputs.length, 0) + '개 연결'
      : '예측한 노드가 없습니다.'
    body.append(label)
    const buttons = new Map()
    const names = new Map(graph.map((x) => [x.id, x.value || x.op]))
    const operand = (id) => '#' + id + ' ' + (names.get(id) ?? '')
    for (const { id, op, value, inputs, clause } of graph) {
      const b = document.createElement('button')
      b.className = 'node'
      b.dataset.node = id
      b.dataset.inputs = JSON.stringify(inputs)
      b.dataset.record = JSON.stringify([id, op, value, inputs, clause])
      const operator = document.createElement('strong')
      operator.textContent = '#' + id + '  ' + op
      const refs = document.createElement('span')
      refs.textContent = inputs.length ? '← ' + inputs.map(operand).join(' · ') : ''
      const word = document.createElement('span')
      word.textContent = value ?? ''
      b.append(operator, word)
      if (inputs.length) b.append(refs)
      if (Number.isInteger(clause) && clauses?.[clause] != null) {
        const tag = document.createElement('small')
        tag.textContent = '절 ' + (clause + 1)
        b.prepend(tag)
      }
      b.setAttribute('aria-pressed', 'false')
      b.onclick = () => {
        const on = b.getAttribute('aria-pressed') !== 'true'
        for (const [j, segment] of Array.from(segments.children).entries()) {
          segment.classList.toggle('focus', on && clause === j)
        }
        for (const [n, el] of buttons) {
          el.setAttribute('aria-pressed', on && n === id)
          el.classList.toggle('dependency', on && inputs.includes(n))
        }
      }
      buttons.set(id, b)
      body.append(b)
    }
    if (graph.some((n) => n.inputs.length)) {
      const help = document.createElement('p')
      help.textContent = '노드를 누르면 해당 연산의 입력이 강조됩니다.'
      body.append(help)
    }
  }
  function select() {
    const hash = location.hash.slice(1)
    const item =
      hash === 'live' && live
        ? live
        : (items.find((x) => encodeURIComponent(String(x.id)) === hash) ?? initial)
    const i = items.indexOf(item)
    if (index === i) return
    index = i
    const custom = item === live
    if (!custom) savedIndex = i
    document.title = custom ? 'Daero · 직접 생성' : 'Daero · ' + title(item)
    $('pos').hidden = custom
    $('return').hidden = !custom
    $('recent').hidden = !live || custom
    $('index').textContent = digits(i + 1)
    $('name').textContent = custom
      ? '직접 생성' + (item.ms == null ? '' : ' · 모델 추론 ' + item.ms + ' ms')
      : title(item) + '  /  저장된 결과'
    $('request').textContent = item.text
    $('note').textContent = item.note || ''
    $('note').hidden = !item.note
    $('source').textContent = item.src || '생성된 코드가 없습니다.'
    drawGraph(item.graph, item.clauses)
    if (!cache.has(i)) {
      const container = document.createElement('div')
      container.className = 'program'
      try {
        if (!item.runnable) throw Error(item.problem || '실행할 수 있는 앱을 만들지 못했습니다.')
        programView(container, { source: compile(item.src) }, true)
      } catch (e) {
        item.runnable = false
        container.className = 'pg-error'
        container.textContent = e.message
      }
      cache.set(i, container)
    }
    $('status').textContent = label(item)
    $('status').className = 'end ' + state(item)
    $('app').replaceChildren(cache.get(i))
    window.scrollTo(0, 0)
  }
  function move(i) {
    location.hash = encodeURIComponent(String(items[(i + items.length) % items.length].id))
    select()
  }
  window.addEventListener('hashchange', select)
  $('next').onclick = () => move(savedIndex + 1)
  $('prev').onclick = () => move(savedIndex - 1)
  $('return').onclick = () => move(savedIndex)
  $('recent').onclick = () => {
    location.hash = 'live'
    select()
  }
  const prompt = $('prompt')
  prompt.oninput = () => {
    $('generate').disabled = !prompt.value.trim()
  }
  prompt.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      $('generate').click()
    }
  }
  $('generate').onclick = () => {
    const text = prompt.value.trim()
    if (!text) return
    live = { text, src: '', runnable: false }
    try {
      const start = performance.now()
      const prediction = predict(text)
      live.ms = (performance.now() - start).toFixed(1)
      live.graph = prediction.graph
      live.clauses = prediction.clauses
      live.src = prediction.src ?? ''
      live.runnable = !!live.src.trim()
      live.problem = prediction.problem || prediction.error
    } catch (e) {
      live.problem = '생성 오류 · ' + e.message
    }
    cache.delete(-1)
    index = null
    if (panel && matchMedia('(max-width:920px)').matches) toggle('')
    location.hash = 'live'
    select()
  }
  let panel = ''
  function toggle(id) {
    panel = panel === id ? '' : id
    $('details').setAttribute('aria-pressed', panel === 'details')
    $('code').setAttribute('aria-pressed', panel === 'code')
    document.querySelector('aside').hidden = !panel
    document.querySelector('main').classList.toggle('split', !!panel)
    $('panelTitle').textContent = panel === 'code' ? '생성된 코드' : '예측 그래프'
    $('editor').hidden = panel !== 'code'
    $('info').hidden = panel !== 'details'
  }
  for (const id of ['details', 'code']) $(id).onclick = () => toggle(id)
  $('close').onclick = () => {
    $(panel).focus()
    toggle('')
  }
  const normalize = (s) => s.toLowerCase().replace(/\s/g, '')
  function filter() {
    const query = normalize($('search').value)
    const buttons = []
    items.forEach((x, i) => {
      if (!normalize(title(x) + ' ' + x.text + ' ' + x.src + ' ' + label(x)).includes(query)) return
      const btn = document.createElement('button')
      const n = document.createElement('span')
      n.textContent = x.development ? '개발' : digits(x.id)
      btn.className = 'result ' + state(x)
      btn.append(n, (x.development ? '[평가 제외] ' : '') + x.text)
      btn.title = title(x) + ' · ' + label(x)
      btn.setAttribute('aria-label', title(x) + ' ' + label(x) + ' ' + x.text)
      if (i === index) btn.setAttribute('aria-current', 'true')
      btn.onclick = () => {
        drawer.close()
        move(i)
      }
      buttons.push(btn)
    })
    $('count').textContent = '요청 ' + buttons.length + '개'
    $('list').replaceChildren(...buttons)
    $('list').scrollTop = 0
  }
  $('search').oninput = filter
  $('search').onkeydown = (e) => {
    if (!e.isComposing && e.key === 'Enter') $('list').firstElementChild?.click()
  }
  $('browse').onclick = () => {
    $('search').value = ''
    filter()
    drawer.showModal()
    $('list').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }
  $('dismiss').onclick = () => drawer.close()
  drawer.onclick = (e) => {
    if (e.clientX > drawer.getBoundingClientRect().right) drawer.close()
  }
  select()
}

const { outputFiles } = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
 import {predict} from './predict.mjs'
 import {compile} from '../compact/compiler.mjs'
 import {programView} from '../../public/program-view.js'
 const items=JSON.parse(${JSON.stringify(JSON.stringify(items))})
 ;(${gallery.toString()})(items,compile,programView,predict)
 `,
  },
  platform: 'browser',
  format: 'iife',
  bundle: true,
  target: 'es2020',
  charset: 'utf8',
  minify: true,
  write: false,
})
const style = `
 main{margin-top:24px}
 #composer{margin:0 auto 24px;padding:12px 14px;width:min(900px,94%);background:#fff;box-shadow:0 5px 17px #2139630a;border-radius:18px;border:1px solid var(--line)}
 #composer:focus-within{border-color:#91a4ed}
 #composer label{font-weight:650;color:var(--blue);font-size:13px}
 #composer .row{gap:10px}
 #composer small{color:var(--muted);font-size:12px}
 #recent,#return{font-size:13px;color:var(--blue);padding:4px 8px}
 #prompt{line-height:1.5;resize:vertical;max-height:35vh;min-height:52px;padding:6px 0 0;border:0;border-radius:0}
 #prompt:focus-visible{outline:none}
 #generate{flex:none}
 @media(max-width:600px){#generate{padding:8px 12px}#generate svg,#composer small{display:none}#prompt{min-height:76px}}

 #request{overflow-wrap:anywhere;font-size:clamp(16px,2vw,20px);font-weight:600;letter-spacing:-.03em;line-height:1.65;margin:0 4px 18px;white-space:pre-wrap}
 #score{font-size:12px;font-weight:600;color:var(--muted)}
 #segments{list-style:none;display:flex;flex-wrap:wrap;gap:6px;margin:-5px 4px 18px;padding:0}
 #segments li{max-width:100%;overflow-wrap:anywhere;display:flex;align-items:center;gap:7px;padding:5px 10px 5px 6px;font-size:13px;border:1px solid var(--line);background:#fff;border-radius:10px}
 #segments b{font:600 11px var(--mono);color:var(--blue);background:var(--tint);padding:4px 6px;border-radius:6px}
 #segments .focus{background:var(--tint);border-color:var(--blue)}
 #note{margin:14px 5px;line-height:1.65}
 #status.pending:before,.result.pending:after{background:#8192af;box-shadow:0 0 0 3px #e6eaf1}
 #source,#info{border-radius:13px;padding:16px;max-height:62vh;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.7 var(--mono);background:#172039;color:#e2ecff;margin:16px 0 0;resize:none;height:auto}
 #info{background:var(--surface);color:var(--ink);padding:10px}
 #info p{font:13px/1.5 system-ui;color:var(--muted);margin:4px 5px 10px}
 .node{display:grid;grid-template-columns:1fr auto;width:100%;font:13px/1.55 var(--mono);text-align:left;padding:10px 8px;margin:6px 0;background:white;border:1px solid var(--line)}
 .node span{color:var(--muted);white-space:pre-wrap}
 .node span:nth-of-type(2){grid-column:1/-1}
 .node small{grid-column:1/-1;font:600 11px system-ui;color:var(--blue)}
 .node[aria-pressed=true]{border-color:var(--blue)}
 .node.dependency{border-color:#099e74;background:#ddf5ed}
 .result{font-weight:500;line-height:1.6}
 footer{font-size:12px;color:var(--muted);margin:20px 5px 0}
 @media(max-width:920px){#source,#info{max-height:32vh}}
`
const html =
  header
    .replace('</style>', style + '</style>')
    .replace('<span id="pos">', '<button id="return" hidden>저장본 보기</button><span id="pos">') +
  `
 <div id="composer" style="margin-top:24px">
   <div class="row">
     <label for="prompt">직접 만들어 보기</label>
     <small>기기에서 실행 · Ctrl / ⌘ + Enter</small>
     <button id="recent" class="end" hidden>내 앱 다시 열기</button>
   </div>
   <div class="row">
     <textarea id="prompt" rows="2" maxlength="1024" spellcheck="false" placeholder="어떤 앱이 필요한가요? 원하는 기능과 숫자를 적어 보세요."></textarea>
     <button class="primary" id="generate" disabled>앱 생성<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button>
   </div>
 </div>
 <main>
  <section aria-label="모델 생성 결과">
   <div class="row meta" aria-live="polite"><span id="name"></span><span id="status" class="end"></span></div>
   <p id="request"></p>
   <ol id="segments" aria-label="요청을 나눈 의미 단위"></ol>
   <div id="app"></div>
   <p id="note"></p>
   <footer><span id="score"></span> 직접 생성한 앱은 이 브라우저에서만 실행됩니다. 새로고침하면 입력과 변경 사항이 사라집니다.</footer>
  </section>
  <aside hidden>
    <div class="row">
     <h2 id="panelTitle"></h2>
     <button class="square end" id="close" aria-label="패널 닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
    </div>
    <div id="info" hidden></div>
    <div id="editor" hidden><pre id="source"></pre></div>
  </aside>
 </main>
 ${dialog}
 <script>${outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')}</script>
 </html>`
writeFileSync(process.argv[2] ?? 'Daero-Clause.html', html)
