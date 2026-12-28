// Post-study demonstration timing. No held-out goal is sent to a predictor.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { cpus } from 'node:os'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const [htmlPath, output] = process.argv.slice(2)
assert(output)
const sha = (b) => createHash('sha256').update(b).digest('hex')
const html = readFileSync(htmlPath, 'utf8')
const examples = JSON.parse(readFileSync(new URL('examples.json', import.meta.url)))
const inputs = [
  { name: '가', value: 20, headers: ['이름', '최댓값', '평균'] },
  { name: '가', value: 66, headers: ['이름', '평균', '최댓값'] },
  { name: null, value: 7, headers: ['최댓값', '평균'] },
  { name: '가', value: 11, headers: ['이름', '최솟값', '최댓값'] },
]
const samples = inputs.map((row, i) => ({ ...row, text: examples[i].text, unit: examples[i].unit }))
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const result = {
  html: sha(html),
  script: sha(readFileSync(new URL(import.meta.url))),
  chromium: browser.version(),
  node: process.version,
  cpu: cpus()[0].model,
  trials: [],
}
const errors = []
async function action(sample) {
  const frame = () => new Promise((done) => requestAnimationFrame(done))
  const root = () => document.querySelector('#preview>div')?.shadowRoot
  document.querySelector('#clear').click()
  window.scrollTo(0, 0)
  await frame()
  await frame()
  if (root() || document.querySelector('#stage').dataset.state !== 'empty') throw Error('Stale app')
  const box = document.querySelector('#request')
  const start = performance.now()
  box.value = sample.text
  box.dispatchEvent(
    new InputEvent('input', { bubbles: true, inputType: 'insertText', data: sample.text })
  )
  await frame()
  await frame()
  const ui = root()
  const field = (name) => [...ui.querySelectorAll('input')].find((x) => x.dataset.variable === name)
  const input = field(sample.unit)
  const add = [...ui.querySelectorAll('button')].find((b) => b.textContent.trim() === '추가')
  if (!input?.getClientRects().length || !add?.getClientRects().length)
    throw Error('Missing preview')
  const boxRect = add.getBoundingClientRect()
  const readyMs = performance.now() - start
  const inView = boxRect.top >= 0 && boxRect.bottom <= innerHeight
  if (!inView) add.scrollIntoView({ block: 'center', behavior: 'instant' })
  function set(el, v) {
    el.value = String(v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  if (sample.name) set(field('이름'), sample.name)
  set(input, sample.value)
  if (add.disabled) throw Error('Add disabled')
  add.click()
  await frame()
  await frame()
  const table = ui.querySelector('table.pg-table')
  const shown = table
    ? [...table.tBodies[0].rows].map((row) => [...row.cells].map((c) => c.innerText))
    : [[...ui.querySelectorAll('output')].map((x) => x.innerText)]
  const labels = table
    ? [...table.tHead.rows[0].cells].map((x) => x.textContent)
    : [...ui.querySelectorAll('output')].map((x) => x.getAttribute('aria-label'))
  const firstResultMs = performance.now() - start
  return { readyMs, inView, firstResultMs, shown, labels }
}
try {
  for (const [width, height] of [
    [1280, 900],
    [390, 844],
  ]) {
    const page = await browser.newPage({ offline: true, viewport: { width, height } })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => errors.push(r.url().slice(0, 60)))
    await page.setContent(html)
    await page.evaluate(() => document.fonts.ready)
    for (let round = -1; round < 10; round++) {
      for (let j = 0; j < 4; j++) {
        const index = (j + Math.max(0, round)) % 4
        const sample = samples[index]
        const item = await page.evaluate(action, sample)
        const expected = sample.headers.map((h) =>
          h === '이름' ? sample.name : String(sample.value)
        )
        assert.deepEqual(item.shown, [expected])
        assert.deepEqual(item.labels.toSorted(), sample.headers.toSorted())
        if (round >= 0) result.trials.push({ width, height, index, round, ...item })
      }
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
  assert.equal(result.trials.length, 80)
  writeFileSync(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
  console.log('Checked', result.trials.length, 'timed interactions and 8 unmeasured warmups.')
} finally {
  await browser.close()
}
