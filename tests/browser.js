// Optional browser dependency. No remote API, microphone or model is used.
import { createRequire } from 'node:module'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { createApp } from '../server.js'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import axe from 'axe-core'
import paired from '../public/validation.js'
import { replay } from '../research/metrics.js'

const { chromium } = createRequire(import.meta.url)('playwright')
const server = createApp({
  ai: true,
  async *generator({ text }) {
    yield { type: 'notes' }
    await new Promise((resolve) => setTimeout(resolve, 250))
    if (text === '오류') throw new Error()
    yield { type: 'counter', goal: 3 }
  },
}).listen(0, '127.0.0.1')
await once(server, 'listening')
const address = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(10000)
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        window.rec = this
      }
      abort() {}
      say(transcript, isFinal = false) {
        this.onresult({ results: [Object.assign([{ transcript }], { isFinal })] })
      }
    }
  })
  await page.goto(address)
  const check = async (selector) => page.locator(selector).waitFor({ state: 'visible' })
  const prompt = async (text) => {
    await page.fill('#text', text)
    await page.press('#text', 'Enter')
  }

  await page.click('#other')
  await page.click('#examples .timer')
  await check('.digits')
  await page.click('.timer .primary')
  await page.waitForFunction(() => document.querySelector('.digits').textContent.startsWith('24:'))
  await page.click('.timer .primary')
  await page.click('.timer .round')
  await page.click('.modes button:last-child')
  assert.equal(await page.textContent('.digits'), '05:00')
  await prompt('10분 타이머와 메모장')
  await page.fill('#surface textarea', '입력값')
  await page.click('#mic')
  await page.evaluate(() => window.rec.say('체크리스트'))
  await check('.widget.checklist')
  await page.evaluate(() => window.rec.say('체크리스트도 추가해 줘'))
  assert.equal(await page.inputValue('#surface textarea'), '입력값')
  await page.fill('.widget.checklist .row input', '사과')
  await page.click('.widget.checklist .primary')
  await page.check('.widget input[type=checkbox]')
  await page.evaluate(() => window.rec.say('체크리스트도 추가해 줘', true))
  assert.ok(await page.isChecked('.widget input[type=checkbox]'))
  assert.equal(await page.textContent('.digits'), '10:00')
  await page.evaluate(() => window.rec.say('5분 타이머', true))
  assert.equal(await page.textContent('.digits'), '10:00')
  await page.click('#examples .coins')
  assert.equal(await page.textContent('.split strong'), '1인당 21,500원')
  await page.click('#examples .counter')
  await page.click('.widget.counter .primary')
  assert.equal(await page.textContent('.counter strong'), '1 / 8')
  await prompt('운동 기록표에 날짜, 운동명, 무게(kg), 횟수(회)')
  for (const [i, value] of ['2026-01-01', '스쿼트', '40', '12'].entries()) {
    await page.locator('.tracker input').nth(i).fill(value)
  }
  await page.click('.tracker .primary')
  assert.match(await page.textContent('.tracker p'), /12회/)
  await page.click('#code')
  const opened = page.context().waitForEvent('page')
  await page.getByRole('button', { name: '앱만 열기' }).click()
  const other = await opened
  await other.waitForSelector('.big .widget.tracker', { timeout: 4000 })
  assert.equal(await other.locator('.tracker .entry').count(), 0)
  await other.close()
  await page.click('#close')
  await page.fill('#text', '오류')
  await page.click('#ai')
  await check('#surface textarea')
  await check('.widget.tracker')
  await page.fill('#text', '모델')
  await page.click('#ai')
  await check('.widget.counter')
  assert.equal(await page.inputValue('#surface textarea'), '입력값')
  await page.fill('#text', '다시')
  await page.click('#ai')
  await page.click('#examples .coins')
  await page.waitForTimeout(300)
  assert.equal(await page.locator('.widget').count(), 1)
  await check('.widget.split')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 820 })
    for (let i = 0; i < 6; i++) {
      await page.locator('#examples button').nth(i).click()
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
  }
  // Manual edits must survive changes to the provisional split amount.
  await page.click('#examples .coins')
  await page.fill('.split input[aria-label="총액"]', '99000')
  await page.fill('#text', '3만원으로 변경')
  assert.equal(await page.inputValue('.split input[aria-label="총액"]'), '30000')
  await page.press('#text', 'Escape')
  assert.equal(await page.inputValue('.split input[aria-label="총액"]'), '99000')
  await prompt('주문 계산기: 단가 4500원 × 수량 12개 - 쿠폰 500원')
  assert.match(await page.textContent('.calculator output'), /53,500/)
  await page.fill('.calculator input[aria-label="수량"]', '3')
  assert.match(await page.textContent('.calculator output'), /13,000/)
  await prompt('메모장도 추가해 줘')
  assert.match(await page.textContent('.calculator output'), /13,000/)
  await page.fill('#surface textarea', 'PRIVATE_VALUE')
  await page.click('#lab-link')
  await check('#seek')
  const seek = async (at) =>
    page.locator('#seek').evaluate((input, at) => {
      input.value = String(at)
      input.dispatchEvent(new Event('input'))
    }, at)
  await seek(2650)
  await check('#a-view .digits')
  await check('#b-empty')
  await page.click('#a-view .controls .primary')
  await seek(4960)
  await check('#b-view .digits')
  assert.match(await page.textContent('#a-view .controls .primary'), /일시정지/)
  assert.match(await page.textContent('#lab-note'), /3.12/)
  await page.selectOption('#scenario', '2')
  await seek(1500)
  await check('#a-empty')
  await page.selectOption('#policy', 'eager')
  await check('#a-view .widget.counter')
  assert.match(await page.textContent('#a-phase'), /목표와 다름/)
  await seek(2800)
  assert.match(await page.textContent('#a-phase'), /2.08/)
  await page.selectOption('#scenario', '4')
  await seek(3520)
  assert.match(await page.textContent('#lab-note'), /못했습니다/)
  // Match the lab's final verdict to the research scorer on every paired timeline.
  await page.selectOption('#policy', 'guarded')
  for (const timing of ['audio', 'browser']) {
    await page.selectOption('#timing', timing)
    const verdicts = await page.evaluate(() => {
      const scenario = document.getElementById('scenario')
      const slider = document.getElementById('seek')
      return [...scenario.options].map((option) => {
        scenario.value = option.value
        scenario.dispatchEvent(new Event('change'))
        slider.value = slider.max
        slider.dispatchEvent(new Event('input'))
        return ['a', 'b'].map((id) => document.getElementById(id + '-phase').className === 'ok')
      })
    })
    assert.equal(verdicts.length, 52)
    for (const [i, trace] of paired.entries()) {
      const { match } = replay({ ...trace, ...trace[timing] }, 'guarded')
      assert.deepEqual(verdicts[i], [match, match], trace.id + ' ' + timing)
    }
  }
  await page.selectOption('#scenario', '14')
  await seek(0)
  assert.equal(await page.locator('#a-view .split').count(), 1)
  await seek(100000)
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 820 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await page.selectOption('#timing', 'audio')
  assert.equal(await page.inputValue('#scenario'), '14')
  await page.selectOption('#timing', 'examples')
  await page.click('#back')
  assert.equal(await page.inputValue('#surface textarea'), 'PRIVATE_VALUE')
  assert.match(await page.textContent('.calculator output'), /13,000/)

  await page.click('#examples .tracker')
  await page.fill('input[aria-label="항목"]', '식사')
  await page.fill('input[aria-label="금액"]', '12000')
  await page.click('.tracker .primary')
  await page.click('#follow')
  assert.equal(await page.textContent('.split strong'), '1인당 3,000원')
  await page.fill('input[aria-label="항목"]', '디저트')
  await page.fill('input[aria-label="금액"]', '4000')
  await page.click('.tracker .primary')
  assert.equal(await page.textContent('.split strong'), '1인당 4,000원')
  await prompt('2명으로 변경')
  assert.equal(await page.textContent('.split strong'), '1인당 8,000원')
  await page.locator('.tracker .entry button').first().click()
  assert.equal(await page.textContent('.split strong'), '1인당 2,000원')

  // Test both the development origin and the single-file offline build.
  const temp = await mkdtemp(join(tmpdir(), 'genlet-browser-'))
  try {
    const offline = new URL('../dist/index.html', import.meta.url).href
    for (const [index, url] of [address, offline].entries()) {
      const context = await browser.newContext({ offline: index === 1 })
      const preview = await context.newPage()
      preview.on('pageerror', (e) => errors.push(e.message))
      const requests = []
      preview.on('request', (r) => {
        if (/^https?:/.test(r.url())) requests.push(r.url())
      })
      preview.setDefaultTimeout(10000)
      // Managed browsers can disable all file: URLs. Test the exact bytes
      // in a blank offline origin there, and use native file URLs in CI.
      if (index && !process.env.TEST_FILE_URLS) {
        await preview.setContent(await readFile('dist/index.html', 'utf8'))
      } else await preview.goto(url)
      await preview.waitForSelector('.widget.program')
      assert.match(await preview.title(), /^Daero · /)
      assert.equal(await preview.textContent('header .brand'), 'Daero')
      await preview.fill('#text', '체크리스트: <img src=x onerror=alert(1)>, 검토')
      await preview.press('#text', 'Enter')
      await preview.waitForSelector('.entry span')
      assert.equal(await preview.locator('.entry img').count(), 0)
      await preview.fill('.checklist input[placeholder]', 'PRIVATE_VALUE')
      await preview.click('.widget.checklist .primary')
      await preview.click('#code')
      const download = preview.waitForEvent('download')
      await preview.getByRole('button', { name: 'HTML 저장' }).click()
      const dest = join(temp, 'viewer' + index + '.html')
      const exported = await download
      assert.equal(exported.suggestedFilename(), 'daero-app.html')
      await exported.saveAs(dest)
      const html = await readFile(dest, 'utf8')
      assert.ok(!html.includes('PRIVATE_VALUE'))
      assert.ok(!html.includes('<img src=x'))
      if (index) assert.deepEqual(requests, [])
      const viewer = await context.newPage()
      viewer.setDefaultTimeout(10000)
      const external = []
      viewer.on('request', (r) => {
        if (/^https?:/.test(r.url())) external.push(r.url())
      })
      viewer.on('pageerror', (e) => errors.push(e.message))
      if (process.env.TEST_FILE_URLS) await viewer.goto(pathToFileURL(dest).href)
      else await viewer.setContent(html)
      await viewer.waitForSelector('input[type=checkbox]')
      assert.equal(await viewer.title(), 'Daero')
      assert.equal(await viewer.locator('.entry').count(), 2)
      assert.equal(await viewer.locator('.entry img').count(), 0)
      await viewer.locator('input[type=checkbox]').first().check()
      assert.deepEqual(external, [])
      await context.close()
    }
  } finally {
    await rm(temp, { recursive: true, force: true })
  }

  // Build accessibility checks into the suite rather than relying on a
  // one-off review. Inject via the browser test runner, not the product.
  const audit = async (selector) => {
    const results = await page.evaluate(async (selector) => {
      const { violations } = await window.axe.run(document.querySelector(selector), {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
      return violations.map((v) => ({
        id: v.id,
        first: v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
      }))
    }, selector)
    assert.deepEqual(results, [])
  }
  await page.goto(address)
  await page.evaluate(axe.source)
  await audit('body')
  await prompt('어느 카페의 평균 대기 시간이 가장 짧을까?')
  const comparison = page.locator('#surface')
  await comparison.getByLabel('카페', { exact: true }).fill('가'.repeat(40))
  await comparison.getByLabel('대기 시간', { exact: true }).fill('12')
  await comparison.locator('.pg-actions button').first().click()
  assert.deepEqual(await comparison.locator('tbody td').allTextContents(), [
    '가'.repeat(40),
    '1',
    '12',
  ])
  await audit('body')
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 820 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await page.click('#lab-link')
  await check('#seek')
  await seek(2650)
  await audit('body')
  await page.click('#back')
  await prompt('메모장과 체크리스트, 지출 기록, 카운터, 더치페이')
  await audit('body')
  await page.click('#other')
  await page.click('#examples .calculator')
  await audit('body')
  await prompt('10분 타이머와 메모장')
  await page.fill('#surface textarea', '개인 메모')
  await page.click('#code')
  await page.getByRole('button', { name: '레시피 만들기' }).click()
  const editor = page.getByLabel('내 레시피 마크다운')
  const recipe = await editor.inputValue()
  assert.match(recipe, /```daero\n/)
  assert.match(recipe, /"timer",600,300/)
  assert.ok(!recipe.includes('개인 메모'))
  await editor.fill(recipe.replace('내 앱', '{minutes}분 회고'))
  await audit('dialog')
  const apply = page.getByRole('button', { name: '이 탭에 적용' })
  await apply.click()
  await page.click('#examples .counter')
  await page.click('#mic')
  await page.evaluate(() => window.rec.say('십오 분 회고'))
  assert.equal(await page.textContent('.digits'), '15:00')
  await page.evaluate(() => window.rec.say('십오 분 회고', true))
  assert.equal(await page.inputValue('#surface textarea'), '개인 메모')
  const editRecipes = async () => {
    await page.click('#help')
    await page.getByRole('button', { name: '내 레시피 편집' }).click()
  }
  await editRecipes()
  await editor.fill(recipe.replace('내 앱', '독서 모드'))
  await apply.click()
  await check('.recipe-error')
  await page.click('#close')
  await prompt('12분 회고')
  assert.equal(await page.textContent('.digits'), '12:00')
  await editRecipes()
  await editor.fill('')
  await apply.click()
  await page.click('#examples .counter')
  await prompt('12분 회고')
  await check('#message')
  assert.equal(await page.locator('.widget.timer').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Browser, offline export and accessibility checks passed, Chromium',
    browser.version()
  )
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
}
