import { build } from 'esbuild'
import fs from 'node:fs'
import { cases } from './cases.mjs'
const items = JSON.parse(fs.readFileSync('items.json'))
const steps = []
for (const x of items) {
  const c = cases.find((c) => c.id === x.id)
  x.src = JSON.stringify(c.plan, null, 2)
  steps.push({ id: x.id, src: x.src, steps: c.steps })
}
fs.writeFileSync('scenarios.json', JSON.stringify(steps) + '\n')
const { outputFiles } = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
 import {synthesize,structure} from './synth.mjs'
 const compile=src=>synthesize(structure(JSON.parse(src))).program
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
  .readFileSync('../compact/gallery.html', 'utf8')
  .replace('|| 84', '|| 21')
  .replace('앱 갤러리', '의미 구조 실험')
  .replaceAll('앱 갤러리', '직접 작성한 의미 구조')
  .replace('>코드', '>설계')
  .replace('코드 편집', '의미 구조 편집')
  .replace('앱 소스 코드', '의미 구조 JSON')
  .replace(
    '<div id="app">',
    '<p id="goal" style="line-height:1.6;margin:0 0 20px"></p><div id="app">'
  )
  .replace(
    "$('request').textContent = item.text",
    "$('goal').textContent = $('request').textContent = item.text"
  )
  .replace('/*BUNDLE*/', () => outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script'))
fs.writeFileSync(process.argv[2] ?? 'Daero-Oracle.html', html)
