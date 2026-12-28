// Exercise the README walkthroughs from a fresh visit, including the Pages subpath.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { createApp } from '../server.js'

const server = createApp({ ai: false }).listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const local = 'http://127.0.0.1:' + server.address().port + '/'
  const pages = 'https://example.invalid/realtime-genapp/'
  const errors = []
  for (const url of [local, pages]) {
    const context = await browser.newContext({
      locale: 'ko-KR',
      reducedMotion: 'reduce',
      offline: url === pages,
      viewport: { width: url === local ? 1280 : 390, height: 840 },
    })
    if (url === pages) {
      // Serve only the document. Any dependency on another file or API is a failure.
      await context.route('**/*', (route) => {
        if (route.request().url() === pages)
          return route.fulfill({ path: 'dist/index.html', contentType: 'text/html' })
        errors.push(route.request().url())
        return route.abort()
      })
    }
    async function visit(hash, selected) {
      const page = await context.newPage()
      page.on('pageerror', (e) => errors.push(e.message))
      page.setDefaultTimeout(6000)
      await page.goto(url + hash)
      await page.locator('#' + selected + '-view').waitFor()
      assert.equal(await page.getAttribute('#' + selected, 'aria-pressed'), 'true')
      return page
    }
    const bike = await visit('', 'live')
    const app = bike.locator('#surface')
    const outputs = () => app.locator('output').allTextContents()
    await app.getByLabel('금액 원', { exact: true }).fill('9000')
    await app.getByRole('button', { name: '저축' }).click()
    const saved = ['9,000', '441,000', '4,900', '2%']
    assert.deepEqual(await outputs(), saved)
    await bike.click('#process')
    assert.equal(await app.isVisible(), false)
    const steps = bike.locator('#process-view')
    // The inspector describes the program defaults, independent of a user's own entries.
    assert.equal(await steps.locator('li p').first().textContent(), await bike.inputValue('#text'))
    assert.match(await steps.innerText(), /450,000 ÷ 90 → 5,000/)
    assert.doesNotMatch(await steps.innerText(), /9,000|441,000|4,900/)
    await steps.getByText('실행 코드 보기').click()
    assert.match(await steps.locator('code').innerText(), /ceil\(max\(0,gap\)\/남은일수\)/)
    await bike.click('#live')
    assert.equal(await steps.isVisible(), false)
    assert.deepEqual(await outputs(), saved)
    // The committed request must return when an interim interpretation is discarded.
    const goal = await bike.inputValue('#text')
    await bike.click('#process')
    const shown = () => steps.locator('li p').first().textContent()
    await bike.fill('#text', '10분 타이머')
    assert.equal(await shown(), '10분 타이머')
    await bike.fill('#text', '???')
    assert.equal(await shown(), goal)
    await bike.getByRole('button', { name: '만들기', exact: true }).click()
    assert.equal(await shown(), goal)
    assert.match(await steps.innerText(), /이전 앱의 설계/)
    await bike.close()

    const inspect = await visit('#process', 'process')
    const processView = inspect.locator('#process-view')
    assert.deepEqual(await processView.locator('li').nth(2).locator('dd').allTextContents(), [
      '재질 = 유리',
      '제작자',
      '두께 평균, 무게 최댓값',
      '추가',
    ])
    await processView.getByText('설계 명세 보기').click()
    await processView.getByText('실행 코드 보기').click()
    assert.match(
      await processView.locator('code').first().innerText(),
      /by 제작자 \| mean 두께 \| max 무게 \| where 재질 = 일치_재질 유리/
    )
    for (const width of [320, 390, 768, 1280]) {
      await inspect.setViewportSize({ width, height: 840 })
      assert.ok(
        await inspect.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'Generation process overflow at ' + width
      )
    }

    const glass = await visit('#glass', 'live')
    assert.equal(await glass.inputValue('#text'), await inspect.inputValue('#text'))
    const root = glass.locator('#surface')
    const field = (label) => root.getByLabel(label, { exact: true })
    for (const [maker, material, thickness, weight] of [
      ['하린', '유리', '3', '240'],
      ['도윤', '도자기', '6', '280'],
      ['하린', '유리', '2', '215'],
    ]) {
      await field('제작자').fill(maker)
      await field('재질').fill(material)
      await field('두께').fill(thickness)
      await field('무게').fill(weight)
      await root.getByRole('button', { name: '추가' }).click()
    }
    const table = () => root.locator('tbody td').allTextContents()
    assert.deepEqual(await table(), ['하린', '2.5', '240'])
    await field('일치 재질').fill('도자기')
    assert.deepEqual(await table(), ['도윤', '6', '280'])
    await glass.click('#process')
    await glass.click('#live')
    assert.deepEqual(await table(), ['도윤', '6', '280'])
    await context.close()
  }
  assert.deepEqual(errors, [])
  console.log('Verified Daero walkthroughs, view state and deep links on server and static HTML')
} finally {
  await browser?.close()
  server.close()
}
