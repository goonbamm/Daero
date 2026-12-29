// B16 follow-up only. Render the already captured programs with the exact
// shared UI, then use Chromium's local A4 PDF output. No inference or printing
// on paper. This cannot change the two verdicts or the frozen score.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { lines, read, sha } from '../mask.mjs'
import { valid } from '../../../../public/schema.js'
const rel = (p) => new URL(p, import.meta.url)
const dir = process.argv[2]
assert(dir, 'Supply a fresh directory for the eight evidence PDFs')
const references = read(rel('../data/render.json'))
const scripts = read(rel('../data/bindings.json'))
const tasks = lines(rel('../data/review.jsonl.gz'))
const cases = tasks.find((t) => t.id === 'B16').submissions
const js = (
  await build({
    stdin: {
      contents:
        "import { createRenderer } from './public/widgets.js'\nwindow.applySpecs = (specs)=>createRenderer(document.querySelector('main'),{language:'ko'}).render(specs)",
      resolveDir: fileURLToPath(rel('../../../../')),
      sourcefile: 'render-entry.js',
    },
    format: 'iife',
    write: false,
    bundle: true,
  })
).outputFiles[0].text
const backdrop =
  'data:image/webp;base64,' + readFileSync(rel('../../../../public/valley.webp')).toString('base64')
const css = readFileSync(rel('../../../../public/widgets.css'), 'utf8').replaceAll(
  './valley.webp',
  backdrop
)
assert.equal(references.js, sha(js))
assert.equal(references.css, sha(css))
mkdirSync(dir, { recursive: false })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--disable-gpu'],
})
const settings = {
  format: 'A4',
  margin: { top: '10mm', left: '10mm', right: '10mm', bottom: '10mm' },
  scale: 1,
  printBackground: false,
}
const files = []
try {
  for (const { token, source } of cases) {
    const binding = scripts.find((b) => b.token === token)
    if (!binding) continue
    const observed = references.rows.find((t) => t.token === token)
    assert(observed.pass && binding.coverage.length === 3)
    const page = await browser.newPage({
      locale: 'ko-KR',
      viewport: { width: 390, height: 844 },
      timezoneId: 'Asia/Seoul',
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      offline: true,
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (!r.url().startsWith('data:')) errors.push('unexpected request')
    })
    const specs = [{ type: 'program', source }]
    assert(valid(specs))
    await page.setContent(
      '<!doctype html><html lang="ko"><meta charset="utf-8"><main id="surface"></main></html>'
    )
    await page.addStyleTag({ content: css })
    await page.addScriptTag({ content: js })
    await page.evaluate((s) => window.applySpecs(s), specs)
    const main = page.locator('main')
    for (const [i, [method, which, value]] of binding.ui.entries()) {
      const target =
        typeof which === 'string'
          ? main.locator(which)
          : main.getByRole('button', { name: which.button, exact: true })
      if (method === 'fill') await target.fill(String(value))
      else if (method === 'click') await target.click()
      else {
        assert.equal(method, 'lines')
        const check = observed.entries.find((r) => r.index === i)
        assert(check.pass)
        assert.equal((await target.innerText()).trim(), check.actual)
        if (!binding.coverage[0].includes(i)) {
          const label = binding.coverage[1].includes(i) ? 'before' : 'after'
          const name = token + '-' + label + '.pdf'
          await page.evaluate(() => document.fonts.ready.then(() => true))
          const bytes = await page.pdf(settings)
          writeFileSync(join(dir, name), bytes, { flag: 'wx' })
          files.push({ token, label, name, index: i, sha256: sha(bytes), bytes: bytes.length })
        }
      }
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  assert.equal(files.length, 8)
  const summary = { browser: browser.version(), js: sha(js), css: sha(css), settings, files }
  writeFileSync(join(dir, 'info.json'), JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' })
  console.log('8 snapshots across 4 uncertain print cases')
} finally {
  await browser.close()
}
