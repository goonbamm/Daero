// The public artifact alone is sufficient. No local microphone or models.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import axe from 'axe-core'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const ctx = await browser.newContext({ locale: 'ko-KR', offline: true, reducedMotion: 'reduce' })
  const problems = []
  ctx.on('request', (r) => {
    if (/^https?:/.test(r.url())) problems.push(r.url())
  })
  ctx.on('page', (p) => {
    p.on('pageerror', (e) => problems.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') problems.push(m.text().slice(0, 180))
    })
    p.setDefaultTimeout(4500)
  })
  const p = await ctx.newPage()
  await p.setContent(await readFile('dist/Daero-fields.html', 'utf8'))
  const answer = () => p.locator('#result').textContent()
  const click = (s) => p.getByRole('button', { name: s, exact: true }).click()
  const ask = (text) => p.fill('#query', text)
  async function sizes() {
    for (const width of [320, 390, 768, 1280]) {
      await p.setViewportSize({ width, height: 820 })
      const ok = await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth + 1 &&
          [...document.querySelectorAll('button:not(td button),input,textarea')].every((el) => {
            const r = el.getBoundingClientRect()
            return !r.width || (r.x >= -1 && r.right <= innerWidth + 1)
          })
      )
      assert.ok(ok, 'Overflow at ' + width)
    }
  }
  await p.addScriptTag({ content: axe.source })
  const audit = async () =>
    assert.deepEqual(
      await p.evaluate(async () => {
        const results = await axe.run()
        return results.violations
          .filter((v) => ['serious', 'critical'].includes(v.impact))
          .map((v) => [v.id, v.nodes.slice(0, 2).map((n) => n.target)])
      }),
      []
    )

  const fill = (key, v) => p.fill('[data-key="' + key + '"]', String(v))
  const title = () => p.locator('#title').innerText()
  const rows = () => p.locator('#rows tr').count()
  const input = (key) => p.inputValue('[data-key="' + key + '"]')
  const names = () => p.locator('#matches div').allTextContents()
  const first = await p.inputValue('#query')
  assert.equal(await title(), '평균 · 대기 시간')
  assert.equal(await answer(), '—')
  await audit()
  await sizes()
  await p.click('#seed')
  assert.equal(await rows(), 4)
  assert.equal(await answer(), '14')
  await audit()
  await sizes()
  await p.click('#blank')
  assert.equal(await rows(), 0)
  assert.equal(await answer(), '—')
  await fill('입력_대기_시간', 14)
  await p.click('#apply')
  await fill('입력_대기_시간', 22)
  await p.click('#apply')
  await fill('입력_지점', '가상권역')
  await fill('입력_대기_시간', 90)
  await p.click('#apply')
  assert.equal(await answer(), '18')
  await fill('일치_지점', '가상권역')
  assert.equal(await answer(), '90')
  await fill('일치_지점', '서울')
  await p.click('[data-edit="1"]')
  assert.equal(await input('입력_대기_시간'), '22')
  await fill('입력_대기_시간', 10)
  await p.click('#apply')
  assert.equal(await answer(), '12')
  await p.click('[data-edit="0"]')
  await p.click('#remove')
  assert.equal(await answer(), '10')
  await p.click('#undo')
  assert.equal(await rows(), 3)
  await p.click('#cancel')
  assert.equal(await answer(), '12')
  await fill('입력_대기_시간', '')
  assert.ok(await p.isDisabled('#apply'))
  await fill('입력_대기_시간', '1000000000')
  assert.ok(await p.isDisabled('#apply'))
  assert.equal(await answer(), '12')
  await fill('입력_대기_시간', 21)
  await ask('서울 지점의 대기 시간 합계는?')
  assert.equal(await answer(), '24')
  assert.ok(await p.isVisible('#separate'))
  await p.click('#separate')
  assert.equal(await rows(), 0)
  await p.click('#clear')
  assert.ok(!(await p.isVisible('#app')))
  await p.click('#recent summary')
  await p.locator('#saved button').filter({ hasText: first }).click()
  assert.equal(await answer(), '12')
  assert.equal(await rows(), 3)
  const file = p.waitForEvent('download')
  await p.click('#export')
  const html = await readFile(await (await file).path(), 'utf8')
  assert.doesNotMatch(html, /가상권역|WikiSQL|질문으로 만드는 기록장/)
  const copy = await ctx.newPage()
  await copy.setContent(html)
  await copy.getByLabel('입력 대기 시간', { exact: true }).fill('36')
  await copy.getByRole('button', { name: '기록', exact: true }).click()
  assert.equal(await copy.getByLabel('평균 · 대기 시간', { exact: true }).innerText(), '36')
  await copy.close()

  const request = '색상이 파랑인 제품 중 재고가 10개 미만인 이름은?'
  await ask(request)
  assert.equal(await title(), '조회 · 이름')
  for (const v of [9, 10, 11]) {
    await fill('입력_이름', '부품 ' + v)
    await fill('입력_재고', v)
    await p.click('#apply')
  }
  assert.deepEqual(await names(), ['부품 9'])
  await ask(request.replace('미만', '이하'))
  assert.equal(await rows(), 3)
  assert.deepEqual(await names(), ['부품 9', '부품 10'])
  await fill('이하_재고', 11)
  assert.deepEqual(await names(), ['부품 9', '부품 10', '부품 11'])
  await fill('입력_이름', '<img onerror=alert(1)>')
  await fill('입력_재고', 5)
  await p.click('#apply')
  assert.equal((await names()).at(-1), '<img onerror=alert(1)>')
  assert.equal(await p.locator('main img').count(), 0)
  await ask(request)
  assert.equal(await rows(), 3)
  assert.deepEqual(await names(), ['부품 9'])
  await audit()
  await sizes()

  await click('조건 두 개')
  await fill('입력_매출', 700)
  await fill('입력_수량', 10)
  await p.click('#apply')
  await fill('이상_수량', 11)
  assert.equal(await answer(), '—')
  assert.equal(await rows(), 1)
  await fill('이상_수량', 8)
  assert.equal(await answer(), '700')
  await click('대기 건수')
  assert.equal(await answer(), '0')
  await p.click('#apply')
  assert.equal(await answer(), '1')
  await click('결제 금액')
  assert.equal(await title(), '합계 · 결제 금액')
  await click('In English')
  assert.equal(await title(), 'Average · fermentation time')
  await fill('Row_fermentation_time', 1.5)
  await p.click('#apply')
  assert.equal(await answer(), '1.5')
  await sizes()
  await p.click('#inspect')
  assert.match(await p.locator('#source').innerText(), /Equal_cultivar/)
  await p.keyboard.press('Escape')
  await p.click('#help')
  await audit()
  await p.keyboard.press('Escape')
  await ask('<img src=x onerror=alert()>')
  assert.equal(await p.locator('main img').count(), 0)
  assert.ok(!(await p.isVisible('#app')))
  await ask('최근에 산 사과 6상자 중 3개가 깨졌는데 얼마나 남았어?')
  assert.ok(!(await p.isVisible('#app')))
  await p.click('#replay')
  await p.waitForFunction(
    () => document.querySelector('#title').textContent.replaceAll(' ', '') === '평균·대기시간',
    undefined,
    { timeout: 6800 }
  )
  await p.locator('#columns input').first().fill('33')
  await p.click('#apply')
  await p.waitForFunction(
    () => document.querySelector('#replay').getAttribute('aria-pressed') === 'false',
    undefined,
    { timeout: 7200 }
  )
  assert.equal(await answer(), '33')
  assert.equal(await p.locator('#columns input').first().inputValue(), '33')
  assert.equal(await p.isVisible('#pending'), false)
  await p.click('#replay')
  await p.click('#replay')
  assert.equal(await p.getAttribute('#replay', 'aria-pressed'), 'false')
  assert.deepEqual(problems, [])
  console.log(
    'Checked record generation, boundaries, edits, changed questions, sample isolation, export, 4 viewport widths and accessibility'
  )
} finally {
  await browser.close()
}
