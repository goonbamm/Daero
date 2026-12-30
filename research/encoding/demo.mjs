import { compile } from '../compact/compiler.mjs'
import { programView } from '../../public/program-view.js'
import { decode } from './binary.mjs'
import { program, graph } from './ir.mjs'
import { vocabulary, unpack } from './codec.mjs'
import { items, books } from 'payload'
const formats = { original: '원문 · Qwen3', dsl: '전용 DSL', prefix: '바이트코드', dag: '그래프' }
const make = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text })
function mount(node, src) {
  const item = items.find((x) => x.src === src)
  const ui = make('div')
  if (!item) {
    const { machine } = programView(ui, { source: compile(src) }, true)
    node.replaceChildren(...ui.childNodes)
    return machine
  }
  const tabs = make('div'),
    panel = make('section'),
    details = make('details'),
    caption = make('summary'),
    raw = make('pre')
  panel.className = 'encoding'
  details.append(caption, raw)
  panel.append(tabs, details)
  for (const [key, label] of Object.entries(formats)) {
    const b = make('button', label)
    b.dataset.mode = key
    b.append(make('strong', (item.data[key]?.tokens ?? item.qwen) + ' 토큰'))
    b.onclick = () => draw(key)
    tabs.append(b)
  }
  function draw(key) {
    const data = item.data[key]
    let source,
      extra = ''
    if (!data) {
      source = compile(src)
      raw.textContent = src
      extra = '원문 ' + new TextEncoder().encode(src).length + ' B'
    } else {
      const ids = unpack(Uint8Array.from(atob(data.payload), (c) => c.charCodeAt(0)))
      const bytes = vocabulary(books[data.book]).detokenize(ids)
      extra = '압축 ' + data.packed + ' B'
      raw.textContent = 'ID · ' + ids.join(' ')
      if (key === 'dsl') source = compile(new TextDecoder().decode(bytes))
      else {
        const tree = decode(bytes)
        source = program(tree)
        if (key === 'dag') {
          const g = graph(tree)
          extra += ' · ' + g.nodes.length + '노드'
          raw.textContent =
            g.nodes
              .map(
                ({ op, value, inputs }, i) =>
                  i + '   ' + op + ' ' + value + (inputs.length ? ' ← ' + inputs.join(', ') : '')
              )
              .join('\n') +
            '\nROOTS ' +
            g.roots.join(', ') +
            '\n\n' +
            raw.textContent
        }
      }
    }
    caption.textContent = extra + ' · 표현 보기 (전환 시 앱 초기화)'
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.mode === key))
    ui.replaceChildren()
    return programView(ui, { source }, true).machine
  }
  const m = draw('prefix')
  node.replaceChildren(panel, ui)
  return m
}
globalThis.Daero = { items, compile, mount }
