import { items, books } from 'payload'
import { program } from '../encoding/ir.mjs'
import { decode } from '../encoding/binary.mjs'
import { unpack, vocabulary } from '../encoding/codec.mjs'
import { read } from './wire.mjs'
import { restore } from './semantic.mjs'
import { programView } from '../../public/program-view.js'
const cache = new Map()
function form(item, key) {
  const [book, data] = item.payload[key]
  if (!cache.has(book)) cache.set(book, vocabulary(books[book]))
  const bytes = cache
    .get(book)
    .detokenize(unpack(Uint8Array.from(atob(data), (c) => c.charCodeAt(0))))
  return key === 'dag' || key === 'prefix' ? decode(bytes) : read(bytes, key, item.text)
}
const encode = (n) => [n.op, n.value, ...n.args.map(encode)]
function unpackFrame([op, value, ...args]) {
  return { op, value, args: args.map(unpackFrame) }
}
for (const item of items)
  item.src =
    '[\n' +
    form(item, 'frame')
      .map((n) => '  ' + JSON.stringify(encode(n)))
      .join(',\n') +
    '\n]'
function compile(src) {
  return program(restore(JSON.parse(src).map(unpackFrame), 'frame'))
}
function mount(node, src) {
  const item = items.find((x) => x.src === src)
  if (!item) return programView(node, { source: compile(src) }, true).machine
  const section = document.createElement('div'),
    legend = document.createElement('p'),
    app = document.createElement('div')
  legend.className = 'legend'
  section.className = 'formats'
  node.replaceChildren(section, legend, app)
  const labels = {
    dag: '기존 그래프',
    prefix: '전위 코드',
    frame: '의미 프레임',
    typed: '타입 그래프',
    relation: '관계형',
  }
  function select(k) {
    const input = form(item, k)
    const tree = ['dag', 'prefix'].includes(k) ? input : restore(input, k)
    const next = document.createElement('div')
    const { machine } = programView(next, { source: program(tree) }, true)
    app.replaceChildren(next)
    for (const b of section.children) b.setAttribute('aria-pressed', String(b.dataset.key === k))
    legend.textContent =
      '출력 토큰 수 · 표현을 바꾸면 앱이 초기화됩니다. 설계 탭에서 의미 프레임을 편집할 수 있습니다.'
    return machine
  }
  for (const [k, name] of Object.entries(labels)) {
    const b = document.createElement('button'),
      v = document.createElement('strong')
    b.textContent = name
    b.dataset.key = k
    v.textContent = item.payload[k][2]
    b.append(v)
    b.onclick = () => select(k)
    section.append(b)
  }
  return select('frame')
}
globalThis.Daero = { items, compile, mount }
