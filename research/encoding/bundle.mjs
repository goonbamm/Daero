import { build } from 'esbuild'
import fs from 'node:fs'
import { pack } from './codec.mjs'
const read = (f) => JSON.parse(fs.readFileSync(f + '.json'))
const items = read('../compact/items'),
  stats = read('../compact/stats'),
  rows = read('rows'),
  streams = read('streams'),
  books = read('books')
for (const [i, item] of items.entries()) {
  const s = stats[i],
    r = rows[i]
  item.size = '원본 ' + s.lines + '줄 · ' + s.chars + '자'
  item.qwen = r.qwen
  item.data = {}
  for (const [key, { book, ids }] of Object.entries(streams[item.id])) {
    item.data[key] = { book, ...r[key], payload: Buffer.from(pack(ids)).toString('base64') }
  }
}
const { outputFiles } = await build({
  entryPoints: ['demo.mjs'],
  plugins: [
    {
      name: 'payload',
      setup(b) {
        b.onResolve({ filter: /^payload$/ }, () => ({ path: 'payload', namespace: 'data' }))
        b.onLoad({ filter: /.*/, namespace: 'data' }, () => ({
          contents: JSON.stringify({ items, books }),
          loader: 'json',
        }))
      },
    },
  ],
  bundle: true,
  write: false,
  minify: true,
  charset: 'utf8',
  target: 'es2020',
})
const html = fs
  .readFileSync('../compact/gallery.html', 'utf8')
  .replace(
    '</style>',
    `
.encoding{margin:0 auto 24px}
.encoding>div{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}
.encoding button{display:block;height:auto;background:#f1f4f8;color:#465370;border:0;border-radius:10px;font:inherit;font-size:clamp(10px,2.7vw,13px);padding:10px 0;cursor:pointer}
.encoding strong{display:block;font-size:1.2em;margin-top:4px}
.encoding button[aria-pressed=true]{background:#234fc8;color:white}
.encoding summary{cursor:pointer;color:#505d74;font-size:12px;margin:10px 0}
.encoding pre{white-space:pre-wrap;overflow-wrap:anywhere;overflow:auto;max-height:200px;background:#f4f6fa;padding:12px;font-size:12px}
</style>`
  )
  .replace('/*BUNDLE*/', () => outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script'))
fs.writeFileSync(process.argv[2] ?? 'Daero-Encoding.html', html)
