import { build } from 'esbuild'
import fs from 'node:fs'

const items = JSON.parse(fs.readFileSync('items.json'))
const initial = items.find((x) => x.passed)?.id || 1
const { outputFiles } = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
 import {compile} from '../compact/compiler.mjs'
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
  .replace('|| 84', '|| ' + initial)
  .replace(
    '<div id="app"></div>',
    '<p id="goal" style="margin:10px 0 20px;line-height:1.65;font-weight:550"></p><div id="app"></div>'
  )
  .replace(
    "$('request').textContent = item.text",
    "$('goal').textContent = $('request').textContent = item.text"
  )
  .replace("'예시 검사 통과' : '부분 구현'", "'GPT · 2개 시나리오 통과' : '미통과'")
  .replace('/*BUNDLE*/', () => outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script'))
fs.writeFileSync(process.argv[2] ?? 'Daero-Instant.html', html)
