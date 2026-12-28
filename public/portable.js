import { valid } from './schema.js'

// User values are transported as encoded JSON, never interpolated as markup
// or code. Only the fixed set of first-party renderer modules is embedded.
function url(text) {
  const bytes = new TextEncoder().encode(text)
  let raw = ''
  for (let i = 0; i < bytes.length; i += 16384)
    raw += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return 'data:text/javascript;base64,' + btoa(raw)
}

async function loadSource() {
  if (typeof GENLET_VIEWER !== 'undefined') {
    // A file:// build already has the renderer and the inlined artwork.
    return { module: url(GENLET_VIEWER), css: document.getElementById('widget-css').textContent }
  }
  const names = [
    'expr',
    'program',
    'icons',
    'landscape',
    'program-view',
    'formula',
    'schema',
    'question-review',
    'widgets',
  ]
  const paths = [...names.map((n) => './' + n + '.js'), './widgets.css', './valley.webp']
  const bodies = await Promise.all(
    paths.map(async (path) => {
      const response = await fetch(path, { redirect: 'error' })
      if (!response.ok) throw new Error('Missing export asset')
      if (!path.endsWith('.webp')) return response.text()
      const bytes = new Uint8Array(await response.arrayBuffer())
      let raw = ''
      for (let i = 0; i < bytes.length; i += 16384)
        raw += String.fromCharCode(...bytes.subarray(i, i + 16384))
      return 'data:image/webp;base64,' + btoa(raw)
    })
  )
  // Topological order, with no eval, dynamic URLs or user-provided modules.
  const modules = new Map()
  for (const [i, name] of names.entries()) {
    const source = bodies[i].replace(/from (['"])(\.\/[\w-]+\.js)\1/g, (_, quote, path) => {
      if (!modules.has(path)) throw new Error('Unexpected dependency')
      return 'from ' + quote + modules.get(path) + quote
    })
    if (/from ['"]\.\//.test(source)) throw new Error('Unresolved dependency')
    modules.set('./' + name + '.js', url(source))
  }
  return {
    module: modules.get('./widgets.js'),
    css: bodies[names.length].replaceAll('./valley.webp', bodies[names.length + 1]),
  }
}

export async function portable(specs, language = 'ko') {
  if (!valid(specs) || !specs.length) throw new TypeError('Expected a nonempty app')
  const data = encodeURIComponent(JSON.stringify(specs))
  const { module, css } = await loadSource()
  const script = url(`import {createRenderer} from "${module}"
    const root=document.querySelector('main')
    createRenderer(root).render(JSON.parse(decodeURIComponent(root.dataset.specs)))`)
  return `<!doctype html>
<html lang="${language === 'ko' ? 'ko' : 'en'}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src data:; form-action 'none'; base-uri 'none'">
<title>Daero</title>\n<!--\nMIT License\n\nCopyright (c) 2026 goonbamm and Genlet contributors\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the "Software"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE.\n-->
<style>body{margin:0;background:#f8faff}main{margin:6vh auto;width:min(92%,940px)}${css}</style>
<main data-specs="${data}"></main>
<script type="module" src="${script}"></script>
</html>`
}

export function downloadHTML(html) {
  const a = document.createElement('a')
  const link = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
  a.href = link
  a.download = 'daero-app.html'
  a.click()
  setTimeout(() => URL.revokeObjectURL(link), 60_000)
}
