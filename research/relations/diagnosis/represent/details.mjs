// Supplement three of the manual witnesses with browser-only checks. The
// clipboard belongs to a fresh headless Chromium process with no desktop.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { cases } from './check.mjs'
import { read, sha } from '../../field/mask.mjs'
import { valid } from '../../../../public/schema.js'
const rel = (name) => new URL(name, import.meta.url)
const ref = read(rel('../../field/data/render.json'))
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
const css = readFileSync(rel('../../../../public/widgets.css'), 'utf8').replaceAll(
  './valley.webp',
  'data:image/webp;base64,' + readFileSync(rel('../../../../public/valley.webp')).toString('base64')
)
assert.equal(sha(js), ref.js)
assert.equal(sha(css), ref.css)
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--disable-gpu'],
})
const fixtures = cases()
const errors = []
async function open(id, width = 390) {
  const { source, ui } = fixtures.find((t) => t.id === id)
  const page = await browser.newPage({
    locale: 'ko-KR',
    viewport: { width, height: 844 },
    timezoneId: 'Asia/Seoul',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    offline: true,
  })
  page.on('pageerror', () => errors.push(id))
  page.on('request', (r) => {
    if (!r.url().startsWith('data:')) errors.push(id)
  })
  const specs = [{ type: 'program', source }]
  assert(valid(specs))
  page.setDefaultTimeout(2500)
  await page.setContent(
    '<!doctype html><html lang="ko"><meta charset="utf-8"><main id="surface"></main></html>'
  )
  await page.addStyleTag({ content: css })
  await page.addScriptTag({ content: js })
  await page.evaluate((s) => window.applySpecs(s), specs)
  const main = page.locator('main')
  return {
    page,
    main,
    async act(start, end) {
      for (const [cmd, which, value] of ui.slice(start, end + 1)) {
        if (cmd === 'fill') await main.getByLabel(which.label, { exact: true }).fill(String(value))
        if (cmd === 'click') {
          const el =
            typeof which === 'string'
              ? main.locator(which)
              : main.getByRole('button', { name: which.button, exact: true })
          await el.click()
        }
      }
    },
  }
}
async function handoff() {
  const hashes = []
  for (let i = 0; i < 3; i++) {
    const { page, main, act } = await open('A10')
    await act(0, 2)
    await main.locator('.pg-list > button').nth(i).click()
    const state = await main.evaluate((el) => ({
      text: el.innerText,
      fields: [...el.querySelectorAll('input,textarea,select')].map((k) => k.value),
      buttons: [...el.querySelectorAll('button')].map((k) => [k.innerText, k.disabled]),
    }))
    assert.equal(state.text.split('\n').filter((v) => v === '비공개').length, 2)
    assert(state.text.includes('다음 분에게 건네 주세요'))
    hashes.push(sha(JSON.stringify(state)))
    await page.close()
  }
  assert.equal(new Set(hashes).size, 1)
  return { choices: hashes.length, handoffHash: hashes[0] }
}
async function big(width) {
  const { page, main, act } = await open('B06', width)
  const words = ['포장해 주세요', '따뜻한 물 주세요']
  const readings = []
  for (const [i, word] of words.entries()) {
    await act(i ? 9 : 0, i ? 11 : 5)
    const view = main.locator('.pg-value:only-child output')
    await view.scrollIntoViewIfNeeded()
    const state = await view.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      return {
        text: el.innerText,
        px: parseFloat(getComputedStyle(el).fontSize),
        labelPx: parseFloat(getComputedStyle(el.previousElementSibling).fontSize),
        within:
          rect.left >= 0 &&
          rect.top >= 0 &&
          rect.right <= innerWidth &&
          rect.bottom <= innerHeight &&
          el.scrollWidth <= el.clientWidth &&
          el.scrollHeight <= el.clientHeight,
      }
    })
    assert(
      state.text === word && state.px >= 26 && state.px > state.labelPx && state.within,
      JSON.stringify(state)
    )
    assert(!(await main.innerText()).includes(words[1 - i]))
    assert.equal(await main.locator('.pg-list').innerText(), '다른 문구 고르기')
    assert.equal(await main.getByLabel('새 문구', { exact: true }).inputValue(), '')
    readings.push(state)
  }
  await page.close()
  return { width, readings }
}
async function copyOne() {
  const { page, main, act } = await open('B08')
  await act(0, 10)
  const field = main.getByLabel('복사용 문구', { exact: true })
  const expected = '새봄님, 오늘은 체험관에서 만나요.'
  assert.equal(await field.inputValue(), expected)
  await field.press('Control+a')
  assert.equal(
    await field.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)),
    expected
  )
  await field.press('Control+c')
  // Paste only after copying this generated text, in this isolated process.
  await page.evaluate(() => document.body.appendChild(document.createElement('textarea')))
  const note = page.locator('body > textarea')
  assert.equal(await note.inputValue(), '')
  await note.press('Control+v')
  await note.waitFor({ state: 'visible' })
  assert((await note.inputValue()) === expected)
  await page.close()
  return { copiedOne: true, sha256: sha(expected) }
}
try {
  const results = {
    browser: browser.version(),
    js: sha(js),
    css: sha(css),
    A10: await handoff(),
    B06: [],
    B08: await copyOne(),
  }
  for (const width of [360, 390, 1280]) results.B06.push(await big(width))
  assert.deepEqual(errors, [])
  console.log(JSON.stringify(results, null, 2))
} finally {
  await browser.close()
}
