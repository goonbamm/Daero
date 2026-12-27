// Exercise every trial in the separate, offline evidence viewer.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({ offline: true, locale: 'ko-KR' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  const path = 'dist/Daero-goals.html'
  if (process.env.TEST_FILE_URLS) await page.goto(pathToFileURL(path).href)
  else await page.setContent(await readFile(path, 'utf8'))
  await page.waitForSelector('#view .program')
  assert.match(await page.title(), /^Daero · /)
  assert.match(await page.textContent('header'), /Daero/)
  const sets = await page.evaluate(() => JSON.parse(document.querySelector('#data').textContent))
  assert.deepEqual(
    sets.map((s) => s.cases.length),
    [
      24, 16, 16, 16, 16, 20, 24, 24, 20, 20, 20, 12, 20, 20, 10, 10, 10, 16, 8, 12, 12, 12, 12, 12,
      12, 12, 16, 16,
    ]
  )
  async function chooseSet(i) {
    const button = page.locator('#sets button').nth(i)
    if (!(await button.isVisible()))
      await page
        .locator('#families button')
        .nth(sets[i].summary.entries ? 3 : sets[i].questions ? 2 : sets[i].speech ? 0 : 1)
        .click()
    await button.click()
  }

  const scrub = (ms) =>
    page.locator('#time').evaluate((r, ms) => {
      r.value = ms
      r.dispatchEvent(new Event('input'))
    }, String(ms))
  await scrub(0)
  assert.equal(await page.isVisible('#view .program'), false)
  assert.equal(await page.isVisible('#blank'), true)
  await page.click('#play')
  await page.waitForFunction(() => Number(document.querySelector('#time').value) > 50)
  await page.click('#play')
  await page.click('#end')
  assert.ok(Math.abs(+(await page.inputValue('#time')) - sets[0].cases[0].end) < 0.1)
  await page.click('#final')
  await page.locator('#view input').nth(1).fill('3000')
  await page.locator('#view .pg-actions button').first().click()
  assert.ok(
    (await page.locator('#view output').allTextContents()).some(
      (v) => v.replaceAll(',', '') === '1197000'
    )
  )

  const results = await page.evaluate(() => {
    const get = (s) => document.querySelector(s)
    const choose = (s, n) => get(s).children[n].click()
    const seen = []
    for (const [i, group] of JSON.parse(get('#data').textContent).entries()) {
      choose('#sets', i)
      for (const [j, r] of group.cases.entries()) {
        choose('#cases', j)
        const completed =
          get('#badge').textContent === (r.mismatch ? '수치만 통과' : '동작 검사 통과')
        const same =
          get('#request').textContent === r.request &&
          get('#criterion').textContent === r.contract &&
          get('#judge').hidden === !r.contract
        const match = () => {
          if (group.speech) {
            if (get('#heard').textContent !== r.frames.at(-1).text) return false
            get('#end').click()
            get('#final').click()
            return get('#heard').textContent === r.frames.at(-1).text
          }
          return get('#code').textContent === (r.source ?? '—')
        }
        seen.push(completed === r.passed && same && match())
      }
    }
    return seen
  })
  assert.ok(results.every(Boolean), JSON.stringify(results))
  await chooseSet(11)
  await page.locator('#view input').nth(0).fill('A')
  await page.locator('#view input').nth(1).fill('12')
  await page.locator('#view .pg-actions button').first().click()
  assert.match(await page.locator('#view table').textContent(), /A.*12/)
  await chooseSet(16)
  await page.click('#compare')
  assert.equal(await page.locator('#sets button').nth(15).getAttribute('aria-pressed'), 'true')
  await chooseSet(2)
  await page.locator('#cases button').nth(4).click()
  await page.click('#compare')
  assert.equal(await page.locator('#request').textContent(), sets[2].cases[4].request)
  assert.equal(await page.locator('#sets button').nth(3).getAttribute('aria-pressed'), 'true')
  await page.click('#compare')
  assert.equal(await page.locator('#cases button').nth(4).getAttribute('aria-pressed'), 'true')
  await chooseSet(8)
  await page.locator('#cases button').nth(12).click()
  await page.click('#compare')
  assert.equal(await page.locator('#request').textContent(), sets[8].cases[12].request)
  assert.equal(await page.locator('#sets button').nth(9).getAttribute('aria-pressed'), 'true')
  await chooseSet(10)
  assert.equal(await page.locator('#request').textContent(), sets[8].cases[12].request)
  await page.click('#compare')
  assert.equal(await page.locator('#sets button').nth(9).getAttribute('aria-pressed'), 'true')
  await chooseSet(20)
  const beforeRank = sets[20].cases.findIndex(
    (v) => v.passed && v.entry < v.finished && v.entry != null
  )
  assert.ok(beforeRank >= 0)
  await page.locator('#cases button').nth(beforeRank).click()
  await page.click('#entry')
  assert.match(await page.textContent('#badge'), /기록 가능/)
  await page.locator('#view input').nth(0).fill('First')
  await page.locator('#view input').nth(1).fill('24')
  await page.locator('#view .pg-actions button').first().click()
  await page.click('#final')
  assert.match(await page.locator('#view table').textContent(), /First.*24/)
  await page.click('#compare')
  assert.equal(await page.locator('#sets button').nth(19).getAttribute('aria-pressed'), 'true')
  await chooseSet(21)
  await page.locator('#cases button').first().click()
  await page.click('#entry')
  await page.locator('#view input').nth(0).fill('Pine')
  await page.locator('#view input').nth(1).fill('19')
  await page.locator('#view .pg-actions button').first().click()
  await page.click('#end')
  assert.equal(await page.textContent('#badge'), '동작 검사 통과')
  assert.match(await page.locator('#view table').textContent(), /Pine.*19/)
  await page.click('#final')
  assert.match(await page.locator('#view table').textContent(), /Pine.*19/)
  await page.click('#compare')
  assert.equal(await page.locator('#sets button').nth(20).getAttribute('aria-pressed'), 'true')
  await chooseSet(25)
  await page.locator('#cases button').nth(10).click()
  assert.match(await page.textContent('#outcome'), /문장 점수/)
  await page.click('#compare')
  assert.equal(await page.locator('#sets button').nth(24).getAttribute('aria-pressed'), 'true')
  assert.match(await page.textContent('#stats'), /끝소리 후보/)
  await page.click('#compare')
  assert.equal(await page.locator('#sets button').nth(23).getAttribute('aria-pressed'), 'true')
  await chooseSet(26)
  await page.locator('#cases button').nth(11).click()
  assert.equal(await page.isVisible('#interpretation'), true)
  assert.equal(await page.textContent('#badge'), '수치만 통과')
  assert.match(await page.textContent('#interpretation'), /목적 불일치/)
  await page.locator('#cases button').nth(15).click()
  assert.equal(await page.isVisible('#interpretation'), false)
  for (const i of [27, 26]) {
    await page.click('#compare')
    assert.equal(await page.locator('#sets button').nth(i).getAttribute('aria-pressed'), 'true')
    assert.equal(await page.textContent('#request'), sets[26].cases[15].request)
    assert.equal(await page.isVisible('#player'), i === 26)
  }
  for (const width of [320, 390, 768, 890, 1366]) {
    await page.setViewportSize({ width, height: 870 })
    for (const i of sets.keys()) {
      await chooseSet(i)
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        width + 'px group ' + i
      )
    }
  }
  assert.deepEqual(errors, [])
  console.log('Verified offline interactions, timeline and ' + results.length + ' goal trials')
} finally {
  await browser.close()
}
