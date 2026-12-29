// Headless desktop with a mobile viewport. Data stays in memory and local files.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { jobs, routes, sizes } from './surface-cases.mjs'
import { save, lines, sha } from '../catalog.mjs'
const [dir, out] = process.argv.slice(2)
if (!dir || !out) throw Error('Usage: node speech/surface-capture.mjs DEV OUT')
const local = (p) => new URL(p, import.meta.url)
const work = jobs(dir)
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(local('./surface.js'))],
  platform: 'browser',
  format: 'iife',
  bundle: true,
  write: false,
  target: 'es2022',
})
const js = outputFiles[0].text
const css = readFileSync(local('../../../public/widgets.css'), 'utf8').replace(
  "url('./valley.webp')",
  'none'
)
const html =
  '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:12px}main{max-width:1100px;margin:auto}' +
  css +
  '</style><body><main></main></body></html>'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const meta = { browser: browser.version(), renderer: sha(js), page: sha(html), sizes }
const errors = [],
  rows = []
try {
  for (const [width, height] of sizes) {
    const page = await browser.newPage({
      locale: 'ko-KR',
      timezoneId: 'Asia/Seoul',
      viewport: { width, height },
      offline: true,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => errors.push(r.url().split(':', 1)[0]))
    await page.setContent(html)
    await page.addScriptTag({ content: js })
    await page.evaluate(() => document.fonts.ready)
    const one = async ({ id, mode, route, input, key, widgets }) => {
      const { history, final, ...observed } = await page.evaluate(
        (x) => window.replaySurface(x),
        input
      )
      assert.equal(sha(JSON.stringify({ history, final })), key, id + ' ' + mode + ' ' + route)
      assert.equal(observed.widgets, widgets)
      assert.deepEqual(errors, [])
      return { id, width, mode, route, key, ...observed }
    }
    for (const route of routes) await one(work.find((w) => w.route === route && w.widgets))
    for (const task of work) {
      rows.push(await one(task))
      if (rows.length % 192 === 0) console.log(width, rows.length)
    }
    await page.close()
  }
} finally {
  await browser.close()
}
assert.deepEqual(errors, [])
save(out, 'surface.jsonl', lines(rows))
save(out, 'surface-env.json', JSON.stringify(meta, null, 2) + '\n')
