// Type each predeclared Korean request in an isolated page. No microphone,
// table, interaction sequence, label or solution is sent during generation.
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { present } from './screen.js'
import { digest } from './corpus.js'
import { readRows, ms } from './study.js'
import { finalControls, inspect } from './voice-check.js'

const [manifest, out] = process.argv.slice(2)
if (!out) throw Error('Usage: node research/fields/typed.js GOALS.jsonl OUTPUT.jsonl')
const rows = readRows(manifest)
const html = readFileSync(new URL('../../dist/Daero-fields.html', import.meta.url), 'utf8')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const context = await browser.newContext({ locale: 'ko-KR', offline: true })
  const header = {
    kind: 'korean',
    html: digest(html),
    manifest: digest(readFileSync(manifest)),
    count: rows.length,
    cpu: cpus()[0].model,
    browser: browser.version(),
  }
  const results = []
  const errors = []
  context.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push('Network request')
  })
  for (const { id, request, query } of rows) {
    const page = await context.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    try {
      await page.setContent(html)
      const first = await page.evaluate(present, request)
      const frame = {
        text: first.text,
        source: first.source,
        controls: first.fields.every((f) => f.visible) ? first.fields.map((f) => f.label) : [],
      }
      const graded = inspect(query, frame)
      const actions = await finalControls(page, query, first)
      assert.deepEqual(errors, [])
      results.push({
        id,
        ...frame,
        sync: ms(first.sync),
        frames: ms(first.frames),
        graded,
        actions,
      })
    } finally {
      await page.close()
    }
  }
  writeFileSync(out, [header, ...results].map((r) => JSON.stringify(r) + '\n').join(''), {
    flag: 'wx',
  })
  console.log(
    'Korean typed',
    results.filter((r) => !r.graded.reason && !r.actions.reason).length,
    '/',
    rows.length
  )
} finally {
  await browser.close()
}
