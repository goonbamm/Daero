import { build } from 'esbuild'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { pack } from '../encoding/codec.mjs'
const json = (x) => JSON.parse(readFileSync(x + '.json', 'utf8'))
const requests = readFileSync('../compact/requests.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map((x) => JSON.parse(x))
const streams = json('streams'),
  rows = json('rows')
const review = existsSync('audit.json') ? json('audit') : []
const items = json('corpus')
  .slice(0, 100)
  .map(({ id, text, note, steps, src }, i) => {
    const row = rows[i],
      issue = review.find((r) => r.id === id)
    const payload = Object.fromEntries(
      Object.entries(streams[i]).map(([k, t]) => [
        k,
        [t.book, Buffer.from(pack(t.ids)).toString('base64'), t.ids.length],
      ])
    )
    return {
      id,
      text,
      title: src.split('\n')[0],
      passed: row.passed && !issue,
      note: issue?.reason ?? note,
      checks: requests[i].checks,
      payload,
      size: '직접 작성한 설계 · 의미 프레임 ' + row.frame.tokens + ' 토큰',
    }
  })
const books = Object.fromEntries(Object.entries(json('books')).filter(([k]) => !k.endsWith('5')))
const { outputFiles } = await build({
  entryPoints: ['viewer.mjs'],
  plugins: [
    {
      name: 'data',
      setup(b) {
        b.onResolve({ filter: /^payload$/ }, () => ({ namespace: 'data', path: 'payload' }))
        b.onLoad({ filter: /.*/, namespace: 'data' }, () => ({
          loader: 'json',
          contents: JSON.stringify({ books, items }),
        }))
      },
    },
  ],
  bundle: true,
  minify: true,
  charset: 'utf8',
  target: 'es2020',
  write: false,
})
const html = readFileSync('../compact/gallery.html', 'utf8')
  .replace('/*BUNDLE*/', () => outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script'))
  .replace('>코드', '>설계')
  .replace('코드 편집', '의미 프레임 편집')
  .replace('앱 갤러리', '표현 비교')
  .replaceAll('앱 갤러리', '독립 재작성 · 표현 비교')
  .replace(
    '<div id="app">',
    '<p id="goal" style="line-height:1.65;margin:0 0 18px"></p><div id="app">'
  )
  .replace(
    "$('request').textContent = item.text",
    "$('goal').textContent = $('request').textContent = item.text"
  )
  .replace('</style>', styles() + '</style>')
writeFileSync(process.argv[2] || 'Daero-Forms.html', html)
function styles() {
  return '.formats{display:grid;grid-template-columns:repeat(5,1fr);gap:5px}.formats button{font-size:clamp(10px,2.6vw,13px);padding:9px 1px;height:auto;display:block;min-width:0;color:#4a5671;background:#f0f4fa;border-radius:10px;cursor:pointer}.formats strong{font-size:1.35em;display:block;margin-top:5px}.formats button[aria-pressed=true]{background:#254ec6;color:#fff}.legend{font-size:12px;color:#596883;line-height:1.65;margin:9px 0 22px} '
}
