// Exercise goal inference, revisions, guardrails and offline transfer without
// sending any request text, input contents or screenshots over the network.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import axe from 'axe-core'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const context = await browser.newContext({
    offline: true,
    locale: 'ko-KR',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const problems = []
  context.on('request', (r) => {
    if (/^https?:/.test(r.url())) problems.push(r.url())
  })
  page.on('pageerror', (e) => problems.push(e.message))
  page.setDefaultTimeout(5000)
  // Use the exact standalone build, even on platforms that forbid file://.
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      start() {
        window.speechInput = this
      }
      abort() {}
      say(transcript, isFinal) {
        this.onresult({ results: [Object.assign([{ transcript }], { isFinal })] })
      }
    }
  })
  await page.setContent(await readFile('dist/index.html', 'utf8'))
  await page.addScriptTag({ content: axe.source })
  const app = page.locator('#surface')
  const choose = (name) => page.locator('#ideas').getByRole('button', { name, exact: true }).click()
  const entry = (label, value) => app.getByLabel(label, { exact: true }).fill(String(value))
  const action = (name) => app.getByRole('button', { name, exact: true })
  const table = () =>
    app
      .locator('tbody tr')
      .evaluateAll((rows) => rows.map((tr) => [...tr.cells].map((c) => c.textContent)))
  const lists = () =>
    app
      .locator('.pg-list')
      .evaluateAll((rows) => rows.map((el) => [...el.children].map((c) => c.textContent)))
  async function responsive(dir) {
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 850 })
      assert.deepEqual(
        await page.evaluate(() => {
          const boxes = [
            ...document.querySelectorAll('#surface input, #surface button, dialog[open] button'),
          ]
          return [
            document.documentElement.scrollWidth > innerWidth,
            boxes.some((b) => {
              const r = b.getBoundingClientRect()
              return r.width > 0 && (r.x < -1 || r.right > innerWidth + 1)
            }),
          ]
        }),
        [false, false],
        dir + ' ' + width
      )
    }
    const errors = await page.evaluate(async () => {
      const { violations } = await window.axe.run(
        document.querySelector('dialog[open]') ?? document.querySelector('#surface'),
        { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
      )
      return violations.map((v) => [v.id, v.nodes.map((n) => n.target)])
    })
    assert.deepEqual(errors, [], dir)
  }
  await choose('여행비 정산')
  await entry('참여자', '은지')
  await action('참여자 추가').click()
  for (const [who, why, amount] of [
    ['연두', '숙박', 90000],
    ['선우', '식사', 36001],
    ['연두', '택시', 9000],
  ]) {
    await entry('참여자', who)
    await entry('내역', why)
    await entry('결제 원', amount)
    await action('결제 기록').click()
  }
  assert.deepEqual(await table(), [
    ['은지', '0', '45,001', '-45,001'],
    ['연두', '99,000', '45,000', '54,000'],
    ['선우', '36,001', '45,000', '-8,999'],
  ])
  await responsive('costs')
  await page.click('#follow')
  assert.match(await page.locator('dialog').innerText(), /분담금/)
  assert.doesNotMatch(await page.locator('dialog').innerText(), /선우|연두|은지|택시/)
  await page.click('dialog summary')
  assert.match(await page.locator('dialog pre').innerText(), /roster .*center/)
  await page.keyboard.press('Escape')
  assert.equal((await table()).length, 3)
  await choose('냉장고')
  for (const [name, date] of [
    ['감자', '2030-06-02'],
    ['두부', '2030-05-31'],
  ]) {
    await entry('식재료', name)
    await entry('소비기한', date)
    await action('추가').click()
  }
  const ordered = [['두부 · 2030-05-31', '감자 · 2030-06-02'], []]
  assert.deepEqual(await lists(), ordered)
  await page.click('#follow')
  await responsive('design')
  await page.getByRole('button', { name: '내림차순으로 바꿔 줘' }).click()
  assert.deepEqual(await lists(), [[...ordered[0]].reverse(), []])
  assert.equal(await app.getByLabel('식재료', { exact: true }).inputValue(), '두부')
  await page.click('#mic')
  await page.evaluate(() => window.speechInput.say('오름차순으로 바꿔 줘', false))
  assert.deepEqual(await lists(), ordered)
  await page.keyboard.press('Escape')
  assert.deepEqual(await lists(), [[...ordered[0]].reverse(), []])
  await page.fill('#text', '반대 순서로 보여 줘')
  await page.press('#text', 'Enter')
  assert.deepEqual(await lists(), ordered)
  await app.locator('.pg-cell').first().click()
  assert.deepEqual(await lists(), [[ordered[0][1]], ['✓ · ' + ordered[0][0]]])
  await app.locator('.pg-cell').last().click()
  assert.deepEqual(await lists(), ordered)
  await responsive('dates')
  await page.click('#expand')
  assert.deepEqual(await lists(), ordered)
  await page.click('#expand')
  await choose('반려견 약')
  await entry('대상', '별이')
  await entry('약품명', '시험용')
  await entry('담당자', '지수')
  await action('날짜 오늘로 설정').click()
  const date = await page.evaluate(() => {
    const d = new Date()
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
      .map((n) => String(n).padStart(2, '0'))
      .join('-')
  })
  assert.equal(await app.locator('input[type=date]').inputValue(), date)
  await action('추가').click()
  await entry('담당자', '민호')
  assert.equal(await action('추가').isDisabled(), true)
  assert.match(await app.innerText(), /중복/)
  await entry('회차', '저녁')
  await action('추가').click()
  assert.equal((await lists())[0].length, 2)
  await action('실행 취소').click()
  assert.equal((await lists())[0].length, 1)
  await responsive('care')
  await page.click('#code')
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'HTML 저장' }).click()
  const file = await waiting
  const html = await readFile(await file.path(), 'utf8')
  assert.doesNotMatch(html, /민호|별이|시험용/)
  const copy = await context.newPage()
  copy.on('pageerror', (e) => problems.push(e.message))
  await copy.setContent(html)
  await copy.waitForSelector('input[type=date]')
  assert.equal(await copy.locator('.pg-cell').count(), 0)
  assert.equal(await copy.locator('input[type=date]').inputValue(), '')
  await copy.locator('.pg-today').click()
  assert.equal(await copy.locator('input[type=date]').inputValue(), date)
  assert.deepEqual(problems, [])
  console.log(
    'Verified payment balances, reversible ordering, daily guard, accessibility and offline data isolation'
  )
} finally {
  await browser.close()
}
