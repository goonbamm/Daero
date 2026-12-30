import { build } from 'esbuild'
import fs from 'node:fs'
import { compile } from './compiler.mjs'
const items = JSON.parse(fs.readFileSync('items.json'))
const stats = JSON.parse(fs.readFileSync('stats.json'))
for (const [i, x] of items.entries()) {
  const r = stats[i]
  if (compile(x.src) !== r.program || r.id !== x.id) throw Error('Stale metrics')
  x.size =
    '원본 ' +
    r.lines +
    '줄 · ' +
    r.chars +
    '자' +
    (r.tokens ? ' · Qwen3 ' + r.tokens + ' 토큰' : '')
}
const { outputFiles } = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
 import {compile} from './compiler.mjs'
 import {programView} from '../../public/program-view.js'
 globalThis.Daero={items:${JSON.stringify(items)},compile,mount(node,src){
 const source=compile(src)
 const next=document.createElement('div')
 const {machine}=programView(next,{source},true)
 node.replaceChildren(...next.childNodes)
 return machine
 }}`,
  },
  platform: 'browser',
  format: 'iife',
  target: 'es2020',
  charset: 'utf8',
  minify: true,
  bundle: true,
  write: false,
})
const html = fs
  .readFileSync('gallery.html', 'utf8')
  .replace('/*BUNDLE*/', () => outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script'))
fs.writeFileSync(process.argv[2] ?? 'Daero-100.html', html)
