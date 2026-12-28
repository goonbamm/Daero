// A single offline page receives independent requests in study order.
// No information about the target is present during planning or timing.
import { readFile, writeFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { digest } from '../fields/corpus.js'
import { readRows, ms, quantile } from '../fields/study.js'
import { snapshot, confirmPage } from './screen.js'

const [goals, out] = process.argv.slice(2)
if (!out) throw Error('Usage: node research/conversation/play.js QUESTIONS OUTPUT')
const infer = process.argv.includes('--infer')
const rows = readRows(goals)
const html = await readFile('dist/index.html', 'utf8')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const issues = []
  const page = await browser.newPage({ locale: 'ko-KR', offline: true, reducedMotion: 'reduce' })
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) issues.push(r.url())
  })
  await page.setContent(html)
  const logs = []
  for (const { id, request, query } of rows) {
    const timing = await page.evaluate(async (text) => {
      const box = document.getElementById('text')
      const start = performance.now()
      box.value = text
      box.dispatchEvent(new Event('input', { bubbles: true }))
      box.form.requestSubmit()
      const sync = performance.now() - start
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return [sync, performance.now() - start]
    }, request)
    const screen = await page.evaluate(snapshot)
    assert.equal(screen.text, request)
    const { source, actions } = await confirmPage(page, query, screen, { infer })
    logs.push({ id, sync: ms(timing[0]), frames: ms(timing[1]), screen, source, ...actions })
  }
  assert.deepEqual(issues, [])
  const header = {
    kind: 'main-records',
    ...(infer ? { infer } : {}),
    chromium: browser.version(),
    cpu: cpus()[0].model,
    html: digest(html),
    goals: digest(await readFile(goals)),
  }
  await writeFile(out, [header, ...logs].map((x) => JSON.stringify(x) + '\n').join(''), {
    flag: 'wx',
  })
  const times = (k) =>
    [0.5, 0.95].map((q) =>
      quantile(
        logs.map((r) => r[k]),
        q
      )
    )
  console.log(
    logs.filter((r) => !r.reason).length,
    '/',
    rows.length,
    logs.reduce((n, r) => n + r.passed, 0),
    'effects, sync',
    times('sync'),
    'two frames',
    times('frames')
  )
} finally {
  await browser.close()
}
