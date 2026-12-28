// Offline interaction and display audit. No model call is used to reconstruct
// the sealed predictions. Only the final live smoke checks use development text.
import { checkInputs } from './inspect.mjs'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'

const html = readFileSync(process.argv[2] || 'dist/Daero-flow-lab.html', 'utf8')
const problems = []
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const home = process.env.VIEW_SHOTS
const arms = ['original', 'projected']
const widths = [1240, 805, 390, 320]

try {
  const context = await browser.newContext({
    offline: true,
    viewport: { width: 1240, height: 1000 },
  })
  context.on('request', (r) => {
    if (!r.url().startsWith('data:')) problems.push(r.url().slice(0, 90))
  })
  const make = async () => {
    const page = await context.newPage()
    page.on('pageerror', (e) => problems.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') problems.push(m.text().slice(0, 180))
    })
    return page
  }
  const page = await make()
  page.setDefaultTimeout(5000)
  await page.setContent(html)
  assert.deepEqual(problems, [])
  const data = JSON.parse(await page.locator('#records').textContent())
  const state = (id) => page.locator('#' + id).getAttribute('data-state')
  const show = async (file) => {
    if (!home) return
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: resolve(home, file + '.png') })
  }
  const width = async (w) => {
    await page.setViewportSize({ width: w, height: 1000 })
    const leaks = await page.evaluate(() => {
      const max = document.documentElement.clientWidth
      if (document.documentElement.scrollWidth <= max) return []
      return [...document.querySelectorAll('body *')]
        .filter((el) => el.getBoundingClientRect().right > max + 1)
        .slice(-8)
        .map((x) => x.id || x.tagName)
    })
    assert.deepEqual(leaks, [], w + ' px')
  }
  assert.equal(await state('projected'), 'pass')
  assert.equal(await state('original'), 'declined')
  assert.equal(await page.locator('#choose').inputValue(), 'G08')
  await show('flow-pair')
  await page.click('#projected .demo button')
  assert.match(await page.locator('#projected .demo span').innerText(), /가 건수 1 \/ 나 건수 2/)
  await show('flow-filled')
  for (const lang of ['ko', 'en']) {
    if (lang === 'en') await page.click('#language')
    assert.equal(await page.locator('html').getAttribute('lang'), lang)
    for (const w of widths) {
      await width(w)
      if (w === 390 && lang === 'ko') await show('flow-phone')
    }
    await page.click('#projected summary')
    await width(320)
    await page.click('#projected summary')
  }
  await page.click('#language')
  await width(1240)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#projected .download'),
  ])
  const saved = readFileSync(await download.path(), 'utf8')
  assert(saved.includes('MIT License') && !saved.includes('id="records"'))
  const restored = await make()
  await restored.setContent(saved)
  await restored.waitForSelector('input', { timeout: 5000 })
  const after = await restored.evaluate(checkInputs, {
    arm: 'projected',
    g: data.goals.find((x) => x.id === 'G08'),
    exported: true,
  })
  await restored.close()
  await page.click('#wrong')
  assert.equal(await state('projected'), 'wrong')
  assert(await page.locator('#projected .download').isHidden())
  await show('flow-miss')
  await page.click('#win')
  assert.equal(await state('projected'), 'pass')
  const all = []
  let examples = 0
  for (const [name, { rows }] of Object.entries(data.models)) {
    await page.selectOption('#model', name)
    await page.selectOption('#filter', 'all')
    assert.equal(await page.locator('#choose option').count(), 64)
    for (const g of data.goals) {
      await page.selectOption('#choose', g.id)
      assert.equal(await page.locator('#question').textContent(), g.text)
      const passed = arms.filter((arm) => rows[g.id][arm].verdict === 'pass')
      for (const arm of passed) {
        const card = page.locator('#' + arm)
        assert(await card.locator('.demo button').isVisible())
        await card.locator('.demo button').evaluate((b) => b.click())
        assert(await card.locator('.demo button').isHidden())
        assert.deepEqual(
          await page.evaluate(checkInputs, { arm, g, example: true }),
          data.samples[g.id].expected
        )
        examples++
      }
      if (passed.length) {
        await page.evaluate(() => {
          document.querySelector('#next').click()
          document.querySelector('#prev').click()
        })
        assert.equal(await page.locator('#choose').inputValue(), g.id)
      }
      for (const arm of arms) {
        const record = rows[g.id][arm]
        assert.equal(await state(arm), record.verdict)
        assert.equal(await page.locator('#' + arm + ' pre').textContent(), record.source ?? '')
        assert.equal(await page.locator('#' + arm + ' .plan').isVisible(), !!record.source)
        if (record.verdict !== 'pass') continue
        const observed = await page.evaluate(checkInputs, { arm, g })
        assert(await page.locator('#' + arm + ' .demo').isHidden())
        all.push({ model: name, ...observed })
        if (g.id === 'G08' && arm === 'projected' && name === 'published')
          assert.deepEqual(observed, after)
        if (g.id === 'G22' && arm === 'projected' && name === '2m' && home)
          await page.locator('#projected').screenshot({ path: resolve(home, 'flow-example.png') })
      }
    }
  }
  assert.equal(all.length, 76)
  assert.equal(examples, all.length)
  assert.deepEqual(problems, [])
  if (process.env.OBSERVED)
    writeFileSync(
      process.env.OBSERVED,
      JSON.stringify({ browser: browser.version(), lock: data.lock, observations: all }, null, 2) +
        '\n',
      { flag: 'wx' }
    )
  if (!process.env.ARCHIVE_ONLY) {
    // Existing development examples only. Do not feed held-out goals to live inference.
    await page.click('#live')
    assert.equal(await page.locator('#text').inputValue(), data.examples[0])
    await show('flow-live')
    for (const lang of ['ko', 'en']) {
      if (lang === 'en') await page.click('#language')
      for (const w of widths) await width(w)
      if (lang === 'ko') await show('flow-phone-live')
    }
    for (let i = 0; i < data.examples.length; i++) {
      await page.locator('#examples button').nth(i).click()
      assert.equal(await state('projected'), 'live')
      assert.equal(await page.locator('#text').inputValue(), data.examples[i])
    }
    await page.fill('#text', '<script>비밀번호 변경</script>')
    await page.waitForSelector('#original[data-state=declined]')
    assert.equal(await state('projected'), 'declined')
    await page.fill('#text', data.examples[0])
    await page.waitForSelector('#projected[data-state=live]')
    assert(await page.locator('#projected .demo').isHidden())
    assert(await page.locator('#projected .plan').isVisible())
    await page.locator('#projected input[data-variable=점수]').fill('23')
    await page.locator('#projected').getByRole('button', { name: '추가', exact: true }).click()
    assert.equal(await page.locator('#projected output').first().textContent(), '23')
    await page.click('#clear')
    for (const arm of arms) assert.equal(await state(arm), 'empty')
    await page.click('#archive')
    assert.equal(await page.locator('#model').inputValue(), '2m')
  }
  assert.deepEqual(problems, [])
  console.log(
    'Offline viewer verified. 384 statuses,',
    all.length,
    'passing apps with sample controls,',
    all.reduce((n, r) => n + r.snapshots.length, 0),
    'display checks. Standalone HTML export checked.'
  )
} finally {
  await browser.close()
}
