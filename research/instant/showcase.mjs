import fs from 'node:fs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
try {
  for (const width of [1280, 390]) {
    const p = await b.newPage({ viewport: { width, height: 840 }, offline: true })
    p.setDefaultTimeout(8000)
    const url = 'http://127.0.0.1:8081/'
    await p.route(url, (r) =>
      r.fulfill({ body: fs.readFileSync(process.argv[2]), contentType: 'text/html; charset=utf-8' })
    )
    await p.goto(url + '#17')
    const button = (name) => p.getByRole('button', { name, exact: true })
    await p.evaluate(() => {
      const buttons = [...document.querySelectorAll('#app .pg-actions button')]
      for (let i = 0; i < 10; i++) {
        buttons[0].click()
        buttons[1].click()
      }
    })
    await button('가득점').click()
    assert.match(await p.innerText('#app'), /경기 중/)
    await button('가득점').click()
    assert.match(await p.innerText('#app'), /가 승리/)
    assert(await button('나득점').isDisabled())
    await p.screenshot({ path: 'scoreboard-' + width + '.png', fullPage: true })
    await button('새경기').click()
    assert.match(await p.innerText('#app'), /경기 중/)
    await p.goto(url + '#7')
    for (const [k, v] of Object.entries({
      시작: '22:40',
      종료: '01:20',
      휴식분: '15',
      삼십분당원: '3000',
    }))
      await p.locator('[data-variable="' + k + '"]').fill(v)
    assert.match(await p.innerText('#app'), /12000원/)
    await p.screenshot({ path: 'night-' + width + '.png', fullPage: true })
    await p.goto(url + '#1')
    for (const [k, v] of Object.entries({
      완성지름cm: 18,
      완성높이cm: 9,
      수축률퍼센트: 10,
      물레판지름cm: 20,
    }))
      await p.locator('[data-variable="' + k + '"]').fill(String(v))
    const alerts = p.locator('#app .pg-alert:visible')
    assert.equal(await alerts.count(), 0)
    await p.locator('[data-variable="완성지름cm"]').fill('20')
    assert.match(await alerts.innerText(), /물레판보다/)
    await p.goto(url + '#8')
    await p.locator('[data-variable="목표단수"]').fill('4')
    await p.locator('[data-variable="색변경주기"]').fill('2')
    for (let i = 0; i < 2; i++) await button('한단완료').click()
    assert.match(await alerts.innerText(), /색을/)
    await button('한단되돌리기').click()
    assert.equal(await alerts.count(), 0)
    for (let i = 0; i < 3; i++) await button('한단완료').click()
    assert.equal(await alerts.innerText(), '완성!')
    await p.goto(url + '#3')
    for (const [k, v] of Object.entries({ 원액한부당물부수: 4, 목표총량ml: 500, 보유원액ml: 100 }))
      await p.locator('[data-variable="' + k + '"]').fill(String(v))
    assert.equal(await alerts.count(), 0)
    await p.locator('[data-variable="보유원액ml"]').fill('99')
    assert.match(await alerts.innerText(), /부족/)
    console.log(width, 'alerts, score and pay verified')
    await p.close()
  }
} finally {
  await b.close()
}
