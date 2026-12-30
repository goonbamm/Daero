import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] })
try {
  for (const width of [1250, 390]) {
    const p = await b.newPage({ viewport: { width, height: 950 }, offline: true })
    p.setDefaultTimeout(4000)
    const errors = []
    p.on('pageerror', (e) => {
      console.error(e)
      errors.push(String(e))
    })
    await p.route('http://127.0.0.1:8080/', (r) =>
      r.fulfill({ contentType: 'text/html', body: fs.readFileSync('table.html') })
    )
    await p.goto('http://127.0.0.1:8080/')
    await p.screenshot({ path: '/tmp/daero-table' + width + '.png', fullPage: true })
    const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('daero.week.v1')))
    const cost = () => p.locator('#money').innerText()
    let a = await state()
    console.log(width, a.list, await cost())
    assert.equal(a.list.length, 7)
    assert(!a.list.includes(5))
    if (width === 1250) {
      let frame = async (n, sel) => {
        await p.locator(sel).evaluate((e) => (e.style.outline = '3px solid #e68c44'))
        await p.screenshot({ path: '/tmp/daero-meal' + n + '.png' })
        await p.locator(sel).evaluate((e) => (e.style.outline = ''))
      }
      await frame(0, '#budget')
      await p.selectOption('[data-day="2"]', '-1')
      await frame(1, '[data-day="2"]')
      await frame(2, '#budget')
      await p.selectOption('[data-day="0"]', '3')
      await frame(3, '[data-day="0"]')
      await frame(4, '#shopping')
      await p.click('#reset')
      await frame(5, '#budget')
    }
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await p.selectOption('[data-day="0"]', '0')
    await p.selectOption('[data-day="1"]', '-1')
    assert.deepEqual((await state()).list.slice(0, 2), [0, -1])
    await p.locator('#shopping input').first().check()
    await p.reload()
    assert.deepEqual((await state()).list.slice(0, 2), [0, -1])
    assert(await p.locator('#shopping input').first().isChecked())
    await p.click('#edit')
    assert(await p.evaluate(() => panel.scrollWidth <= panel.clientWidth + 1))
    await p.locator('.person input[value="닭고기"]').first().check()
    await p.locator('#config input[type=number]').nth(1).fill('10')
    await p.click('footer .primary')
    a = await state()
    assert(!a.list.some((x) => [0, 6, 10].includes(x)))
    assert.equal(a.list[1], -1)
    assert.match(await p.innerText('#warning'), /예산/)
    await p.click('#reset')
    assert(!(await state()).list.includes(-1))
    await p.click('#edit')
    await p.locator('#config input[type=number]').first().fill('3')
    await p.locator('.food').nth(1).locator('input').first().fill('20')
    await p.locator('.food').nth(1).locator('input[type=date]').fill('2020-02-01')
    await p.click('footer .primary')
    for (let i = 1; i < 7; i++) await p.selectOption('[data-day="' + i + '"]', '-1')
    await p.selectOption('[data-day="0"]', '2')
    assert.equal(await cost(), '8,100원')
    assert.match(await p.innerText('#shopping'), /잔량 4개/)
    assert.match(await p.innerText('#left'), /폐기 예상 20개/)
    await p.selectOption('[data-day="0"]', '-1')
    assert.equal(await cost(), '0원')
    assert.deepEqual(errors, [])
    console.log('passed')
  }
} finally {
  await b.close()
}
