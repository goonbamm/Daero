// A fresh copy of the public, offline artifact per sampled question.
import assert from 'node:assert/strict'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { present, verifyScreen } from './screen.js'
import { corpus, digest } from './corpus.js'
import { readRows, sample, ms, quantile } from './study.js'

const [directory, log, out] = process.argv.slice(2)
if (!out) throw Error('Usage: node research/fields/browser.js DATA_DIR TEXT.jsonl OUTPUT.jsonl')
const [head, ...tests] = readRows(log)
const data = corpus(directory, head.part)
assert.equal(data.hash, head.raw)
const ids = sample(tests, head.part)
const source = readFileSync(new URL('../../dist/Daero-fields.html', import.meta.url), 'utf8')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const ctx = await browser.newContext({ offline: true, locale: 'ko-KR', reducedMotion: 'reduce' })
  const problems = []
  ctx.on('request', (request) => {
    if (/^https?:/.test(request.url())) problems.push('Network request')
  })
  writeFileSync(
    out,
    JSON.stringify({
      kind: 'dom',
      part: head.part,
      browser: browser.version(),
      count: ids.length,
      html: digest(source),
      text: digest(readFileSync(log)),
    }) + '\n',
    { flag: 'wx' }
  )
  const reports = []
  for (const id of ids) {
    const test = tests.find((r) => r.id === id),
      row = data.rows.find((r) => r.id === id)
    const page = await ctx.newPage()
    page.on('pageerror', (e) => problems.push(e.message))
    try {
      await page.setContent(source)
      const state = await page.evaluate(present, row.question)
      const observed = await verifyScreen(page, state, row.query)
      const record = {
        id,
        hash: state.source ? digest(state.source).slice(0, 16) : null,
        sync: ms(state.sync),
        frames: ms(state.frames),
        ...observed,
      }
      assert.deepEqual(problems, [])
      reports.push(record)
      appendFileSync(out, JSON.stringify(record) + '\n')
      if (test.learned.hash !== record.hash || !!test.learned.reason !== !!record.reason)
        console.log('Disagreement', id, test.learned.reason, record.reason)
      if (reports.length % 25 === 0) console.log('Rendered', reports.length)
    } finally {
      await page.close()
    }
  }
  console.log(
    reports.filter((r) => !r.reason).length,
    '/',
    reports.length,
    'frames p50 and p95',
    ...[0.5, 0.95].map((q) =>
      quantile(
        reports.map((r) => r.frames),
        q
      )
    )
  )
} finally {
  await browser.close()
}
