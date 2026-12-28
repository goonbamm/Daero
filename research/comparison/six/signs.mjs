// Secondary checks only. Reuse the exact locked two-field probe and renderers.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { mountable } from '../score.js'

const input = JSON.parse(readFileSync(0, 'utf8'))
const relative = (path) => new URL(path, import.meta.url)
const code = (
  await build({
    entryPoints: [fileURLToPath(relative('./probe.js'))],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    globalName: 'bench',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
).outputFiles[0].text
const bundle = createHash('sha256').update(code).digest('hex')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const errors = [],
  requests = [],
  observations = []
try {
  const page = await browser.newPage({
    offline: true,
    locale: 'ko-KR',
    viewport: { width: 1024, height: 768 },
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url())
  })
  await page.exposeFunction('reportFirst', () => true)
  await page.setContent('<!doctype html><html lang="ko"><body><main></main></body></html>')
  await page.addStyleTag({ content: readFileSync(relative('../../../public/widgets.css'), 'utf8') })
  await page.addScriptTag({ content: code })
  await page.evaluate(() => document.fonts.ready.then(() => true))
  for (const { arm, id, raw, finish, control } of input.items) {
    let spec, row
    if (finish !== 'stop') row = { error: 'Incomplete', stage: 'generation' }
    else
      try {
        spec = mountable(arm, raw)
      } catch {
        row = { error: 'Rejected', stage: 'gate' }
      }
    if (spec) {
      errors.length = 0
      const args = { ...spec, edit: input.edit, vectors: input.vectors, reverse: false }
      row = await page.evaluate((a) => window.bench.probe(a), args)
      if (errors.length) row = { error: 'Page error', stage: 'browser' }
    }
    observations.push({ arm, id, control, row })
  }
  assert(!requests.length)
  process.stdout.write(JSON.stringify({ bundle, browser: browser.version(), observations }))
} finally {
  await browser.close()
}
