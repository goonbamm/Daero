import { build } from 'esbuild'
import fs from 'node:fs'
const shell = fs.readFileSync('../compact/gallery.html', 'utf8').split('<header>')[0]
const bundle = await build({
  entryPoints: ['display.mjs'],
  bundle: true,
  platform: 'browser',
  charset: 'utf8',
  minify: true,
  write: false,
})
const markup = fs.readFileSync('panel.html', 'utf8')
fs.writeFileSync(
  process.argv[2] || 'Daero-CPU.html',
  shell.replace('<title>Daero · 앱 갤러리</title>', '<title>Daero · CPU 실험</title>') +
    markup +
    '<script>' +
    bundle.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script') +
    '</script></html>'
)
