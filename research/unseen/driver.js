// One ordinary, offline demo tab per build and run, in file order. Only the
// utterance crosses into the browser before the two-frame observation.
import { open, readFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { chromium } from 'playwright'
import { digest } from '../fields/corpus.js'
import { ms } from '../fields/study.js'

async function submit(request) {
  const input = document.querySelector('#text')
  const start = performance.now()
  input.value = request
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.form.requestSubmit()
  const sync = performance.now() - start
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  return { start, sync, frames: performance.now() - start }
}

// Opening the exported specification dialog is deliberately outside the
// first-action measurement. The dialog shows the program, not entered rows.
function source() {
  document.querySelector('#code').click()
  const modal = document.querySelector('dialog[open]')
  if (!modal) return null
  try {
    const specs = JSON.parse(modal.querySelector('pre').textContent)
    return specs.length === 1 && specs[0].type === 'program' ? specs[0].source : null
  } finally {
    modal.close()
  }
}

export async function run(kind, snapshot, actions, grade) {
  const [file, questions, out] = process.argv.slice(2)
  if (!out) throw Error('Usage: node ' + process.argv[1] + ' HTML QUESTIONS.jsonl OUTPUT.jsonl')
  const html = await readFile(file, 'utf8')
  const batch = await readFile(questions, 'utf8')
  const rows = batch.trim().split('\n').map(JSON.parse)
  if (!rows.length) throw Error('No questions')
  const log = await open(out, 'wx')
  const write = (obj) => log.writeFile(JSON.stringify(obj) + '\n')
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  try {
    const page = await browser.newPage({ locale: 'ko-KR', offline: true, reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push('Network: ' + r.url())
    })
    await page.setContent(html)
    if (errors.length) throw Error('Invalid offline demo: ' + errors.join(', '))
    await write({
      kind,
      html: digest(html),
      goals: digest(batch),
      chromium: browser.version(),
      cpu: cpus()[0].model,
      viewport: page.viewportSize(),
    })
    let passed = 0
    for (const question of rows) {
      const { id, request } = question
      const row = { id, request, sync: null, frames: null, screen: null, trace: [], source: null }
      try {
        const t = await page.evaluate(submit, request)
        row.sync = ms(t.sync)
        row.frames = ms(t.frames)
        row.screen = await page.evaluate(snapshot)
        Object.assign(row, await actions(page, t.start, question, row.screen))
        if (row.screen?.title) row.source = await page.evaluate(source)
      } catch (err) {
        errors.push(err.message)
      }
      row.errors = errors.splice(0)
      const verdict = grade(question, row)
      if (!verdict.reason) passed++
      await write({ ...row, ...verdict })
    }
    console.log(out, passed + '/' + rows.length)
  } finally {
    await browser.close()
    await log.close()
  }
}
