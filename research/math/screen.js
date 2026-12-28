// Receive one plain request per trial. The page has no training or
// evaluation rows, task IDs or expected values.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readFile, writeFile, appendFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { hash } from './source.js'
import { edits } from './dom.js'

async function ask(text) {
  const by = (id) => document.getElementById(id)
  const input = by('prompt')
  const start = performance.now()
  input.value = text
  input.dispatchEvent(new InputEvent('input', { bubbles: true }))
  const generated = performance.now()
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const visible = !by('generated').hidden && by('answer').getBoundingClientRect().width > 0
  const controls = [...by('fields').querySelectorAll('input')]
    .filter((f) => !f.disabled && !f.readOnly && f.getBoundingClientRect().width > 0)
    .map((f) => f.valueAsNumber)
  const ready = performance.now()
  return {
    compute: Math.round((generated - start) * 100) / 100,
    ready: Math.round((ready - start) * 100) / 100,
    controls,
    answer: visible ? by('answer').textContent : null,
    source: visible ? by('source').textContent : null,
  }
}
const [input, out] = process.argv.slice(2)
if (!input || !out) throw Error('Usage: node research/math/screen.js TYPED_JSONL OUTPUT')
const [header, ...rows] = (await readFile(input, 'utf8')).trim().split('\n').map(JSON.parse)
const questions = rows
  .filter((r) => r.group === 'primary')
  .map(({ id, request }) => ({ id, request }))
assert.ok(questions.length > 0)
const artifact = await readFile(new URL('../../dist/Daero-math.html', import.meta.url), 'utf8')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({
    offline: true,
    locale: 'ko-KR',
    viewport: { width: 1280, height: 900 },
  })
  const errors = []
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setContent(artifact)
  await page.evaluate(ask, '책상 8개에 한 개당 4명씩 앉으면 몇 명일까?')
  const meta = {
    kind: 'screen',
    input: header.kind,
    version: browser.version(),
    cpu: cpus()[0].model,
    samples: questions.length,
    artifact: hash(artifact),
  }
  await writeFile(out, JSON.stringify(meta) + '\n', { flag: 'wx' })
  for (const { id, request } of questions) {
    const receipt = await page.evaluate(ask, request)
    const trials = await page.evaluate(edits)
    assert.deepEqual(errors, [])
    await appendFile(out, JSON.stringify({ id, ...receipt, trials }) + '\n')
  }
  console.log('Local Chromium interactions', questions.length)
} finally {
  await browser.close()
}
