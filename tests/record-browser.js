import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import axe from 'axe-core'
import { readRows } from '../research/fields/study.js'
import { snapshot, verify } from '../research/conversation/screen.js'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const issues = []
  const ctx = await browser.newContext({ locale: 'ko-KR', offline: true, reducedMotion: 'reduce' })
  ctx.on('request', (r) => {
    if (/^https?:/.test(r.url())) issues.push(r.url())
  })
  ctx.on('page', (p) => {
    p.setDefaultTimeout(5000)
    p.on('pageerror', (e) => issues.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') issues.push(m.text().slice(0, 120))
    })
  })
  const html = await readFile('dist/index.html', 'utf8')
  assert.match(html, /Copyright \(c\) 2017, Salesforce Research/)
  const page = await ctx.newPage()
  await page.setContent(html)
  const root = page.locator('#surface')
  const ask = async (text) => {
    await page.fill('#text', text)
    await page.press('#text', 'Enter')
  }
  const field = (name) => root.getByLabel(name, { exact: true })
  const button = (name) => root.getByRole('button', { name, exact: true })
  const results = () => root.locator('table tbody td:not(.pg-blank)').allTextContents()
  await page.click('#other')
  await page.locator('#rules').getByRole('button', { name: '상품 조회', exact: true }).click()
  await page.click('#other')
  const example = await page.inputValue('#text')
  assert.match(example, /파란 제품/)
  assert.equal(await field('일치 색상').inputValue(), '파랑')
  assert.equal(await field('미만 재고').inputValue(), '10')
  await field('입력 이름').fill('물잔')
  await field('입력 재고').fill('8')
  await button('기록').click()
  await field('입력 이름').fill('큰 접시')
  await field('입력 재고').fill('10')
  await button('기록').click()
  assert.deepEqual(await results(), ['물잔'])
  await field('미만 재고').fill('11')
  assert.deepEqual(await results(), ['물잔', '큰 접시'])
  await field('일치 색상').fill('연두')
  assert.deepEqual(await results(), [])
  await field('일치 색상').fill('파랑')
  await page.addScriptTag({ content: axe.source })
  const audit = async () =>
    assert.deepEqual(
      await page.evaluate(async () => {
        const { violations } = await axe.run()
        return violations
          .filter((v) => ['serious', 'critical'].includes(v.impact))
          .map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target)])
      }),
      []
    )
  await audit()
  await page.click('#follow')
  const modal = page.locator('dialog[open]')
  assert.match(await modal.innerText(), /재고 · 10 미만/)
  assert.match(await modal.innerText(), /빈 기록장/)
  await audit()
  await page.keyboard.press('Escape')
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 820 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    assert.ok(
      await root.locator('button,input,output').evaluateAll((nodes) =>
        nodes.every((el) => {
          const { width, x, right } = el.getBoundingClientRect()
          return !width || (x >= -1 && right <= innerWidth + 1)
        })
      ),
      String(width)
    )
  }
  await page.click('#code')
  const waiting = page.waitForEvent('download')
  await modal.getByRole('button', { name: 'HTML 저장', exact: true }).click()
  const saved = await readFile(await (await waiting).path(), 'utf8')
  assert.doesNotMatch(saved, /물잔|큰 접시|파란 제품|WikiSQL training data/)
  const copy = await ctx.newPage()
  await copy.setContent(saved)
  await copy.getByLabel('입력 이름', { exact: true }).fill('탁자')
  await copy.getByLabel('입력 재고', { exact: true }).fill('4')
  await copy.getByRole('button', { name: '기록', exact: true }).click()
  assert.deepEqual(await copy.locator('tbody td').allTextContents(), ['탁자'])
  await copy.close()
  await page.keyboard.press('Escape')

  // A preview has its own rows. Esc restores both the original table and
  // an edited predicate. A final request starts a different blank book.
  const second = example.replace('파란', '빨간')
  await page.fill('#text', second)
  assert.deepEqual(await results(), [])
  assert.equal(await field('일치 색상').inputValue(), '빨강')
  await page.press('#text', 'Escape')
  assert.deepEqual(await results(), ['물잔', '큰 접시'])
  assert.equal(await field('미만 재고').inputValue(), '11')
  await page.fill('#text', second)
  await field('입력 이름').fill('모자')
  await field('입력 재고').fill('7')
  await button('기록').click()
  await page.fill('#text', second.replace('싶어.', '싶어요.'))
  await page.press('#text', 'Enter')
  assert.deepEqual(await results(), ['모자'])
  await page.click('#history')
  await modal.locator('.history-item').filter({ hasText: example }).click()
  assert.deepEqual(await results(), ['물잔', '큰 접시'])
  await ask('What is the average depth where coating is amber and diameter is greater than 8?')
  const english = {
    op: 'mean',
    target: 'depth',
    where: [
      { column: 'coating', cmp: '=', value: 'amber' },
      { column: 'diameter', cmp: '>', value: '8' },
    ],
  }
  assert.deepEqual(await verify(page, english, false), { reason: null, passed: 14 })

  const interpretation = page.locator('#interpretation')
  assert.equal(await interpretation.isVisible(), false)
  await page.click('#other')
  await page.locator('#rules').getByRole('button', { name: '비 오는 날', exact: true }).click()
  await page.click('#other')
  assert.match(await interpretation.innerText(), /날씨 = 비/)
  assert.match(await interpretation.innerText(), /수치 항목 → 걸음 수/)
  await field('입력 걸음 수').fill('8400')
  await button('기록').click()
  const output = root.locator('output').first()
  assert.equal(await output.innerText(), '8,400')
  await field('일치 날씨').fill('눈')
  assert.equal(await output.innerText(), '—')
  assert.match(await interpretation.innerText(), /날씨 = 비/)
  await page.click('#follow')
  assert.match(await modal.innerText(), /문장에서 추정한 항목/)
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 320, height: 820 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await audit()
  await page.setViewportSize({ width: 1280, height: 820 })
  await ask('What is the average depth where coating is amber and diameter is greater than 8?')
  assert.equal(await interpretation.isVisible(), false)

  const rows = readRows('research/fields/goals.jsonl')
  let passed = 0,
    steps = 0
  for (const { request, query } of rows) {
    await ask(request)
    const result = await verify(page, query, true, await page.evaluate(snapshot))
    if (!result.reason) passed++
    steps += result.passed
  }
  assert.equal(passed, 39)
  assert.equal(steps, 435)
  assert.deepEqual(issues, [])
  console.log(
    'Ordinary app · previously inspected text',
    passed,
    '/',
    rows.length,
    'DOM checkpoints',
    steps
  )
} finally {
  await browser.close()
}
