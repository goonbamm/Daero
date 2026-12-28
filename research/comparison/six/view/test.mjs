import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'

const input = process.argv[2] || 'dist/Daero-calculator-benchmark.html'
const source = readFileSync(input, 'utf8')
const problems = []
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const context = await browser.newContext({
    offline: true,
    viewport: { width: 1240, height: 1000 },
  })
  const page = await context.newPage()
  page.on('request', (r) => {
    problems.push(r.url())
  })
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text())
  })
  await page.setContent(source)
  const { goals, rows, qwen, small, transfer, labels } = JSON.parse(
    await page.locator('#data').textContent()
  )
  const inspect = async (selector, n) => assert.equal(await page.locator(selector).count(), n)
  const text = (selector) => page.locator(selector).textContent()
  const verifyDownload = async (button, values, expected) => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.click(button)])
    assert.equal(d.suggestedFilename(), 'daero-app.html')
    const html = readFileSync(await d.path(), 'utf8')
    assert(html.includes('MIT License') && html.includes('Content-Security-Policy'))
    assert(!html.includes('id="data"') && !html.includes('Qwen3-4B'))
    const app = await page.context().newPage()
    app.on('request', (r) => {
      if (!r.url().startsWith('data:')) problems.push(r.url())
    })
    app.on('pageerror', (e) => problems.push(e.message))
    await app.setContent(html)
    const fields = app.locator('input')
    await fields.first().waitFor({ timeout: 5000 })
    assert.equal(await fields.count(), values.length)
    for (let i = 0; i < values.length; i++) {
      assert.equal(await fields.nth(i).inputValue(), '1')
      await fields.nth(i).fill(String(values[i]))
    }
    assert(
      Math.abs(
        Number((await app.locator('output').textContent()).replaceAll(',', '')) - expected
      ) <= 0.001
    )
    await app.close()
  }
  await inspect('#chart [data-arm]', 5)
  await inspect('#matrix button', 48)
  await inspect('#small .chart-row', 3)
  await inspect('#inspector details', 8)
  assert.equal(await text('#prompt'), goals[0].text)
  if (labels?.newlyAdmitted) {
    assert((await text('#pair-gate')).includes(labels.finalWithQuotedLabels + '/48'))
    for (const x of labels.observations) {
      await page.locator('#matrix button[data-id=' + x.id + ']').click()
      assert((await text('#inspector')).includes('재실행 결과'))
    }
  }
  await page.selectOption('#group', 'different')
  await inspect(
    '#matrix button',
    qwen.pairs.openui.within30.wins.length + qwen.pairs.openui.within30.losses.length
  )
  await page.locator('#limits button').first().click()
  await inspect('#matrix button', 48)
  await page.locator('#limits button').nth(2).click()
  await page.locator('#matrix button').first().click()
  assert((await text('#inspector')).includes('명칭만 본 AI 두 명'))
  assert.deepEqual(problems, [])
  const edit = async (area, index, value, expected) => {
    const inputs = page.locator(area + ' input')
    await inputs.nth(index).fill(String(value))
    const output = Number((await text(area + ' output')).replaceAll(',', ''))
    assert(
      Number.isFinite(output) && Math.abs(output - expected) <= 0.001,
      area + ' ' + output + ' vs ' + expected
    )
  }
  await inspect('#compact-host input', 3)
  await page.click('#lab-link')
  assert.equal(await page.evaluate(() => location.hash), '#compact')
  if (process.env.VIEW_SHOTS)
    await page.screenshot({ path: resolve(process.env.VIEW_SHOTS, 'bench-lab.png') })
  await edit('#compact-host', 0, 7, 8)
  await edit('#compact-host', 1, 3, 22)
  await edit('#compact-host', 2, 9, 30)
  await verifyDownload('#compact-save', [11, 4, 7], 51)
  await page.locator('#inspector details').first().locator('summary').click()
  for (let i = 0; i < 2; i++) {
    await page.click('#language')
    assert.equal(await text('#compact-host output'), '30')
    await inspect('#inspector details[open]', 1)
  }
  for (const t of ['daero', 'openui', 'a2ui', 'jsonRender']) {
    await page.selectOption('#emit', t)
    const raw = await text('#source-code')
    assert(raw.includes('결제액'))
    if (t === 'a2ui' || t === 'jsonRender') assert(JSON.parse(raw))
    assert.equal(await text('#compact-host output'), '30')
  }
  await page.fill('#compact-line', 'x|y|out|a+b</script><img onerror=alert(1)>')
  await inspect('#compact-host input', 0)
  assert(await page.locator('#compact-save').isDisabled())
  assert.equal(await text('#source-code'), '—')
  assert.equal(await page.locator('#compact-line').getAttribute('aria-invalid'), 'true')
  await page.fill('#compact-line', '길이|폭|면적|a*b')
  await inspect('#compact-host input', 2)
  await edit('#compact-host', 1, 5, 5)
  await page.click('#sample')
  await page.selectOption('#emit', 'daero')
  await inspect('#compact-host input', 3)
  if (transfer) {
    assert.equal(transfer.goals.length, 24)
    assert(
      (await text('#ports')).includes(
        'OpenUI Lang ' + transfer.portable.passed.openui.length + '/24'
      )
    )
    await inspect('#followup-rows .chart-row', 5)
    await inspect('#compact-case option', 25)
    for (const g of transfer.goals) {
      await page.selectOption('#compact-case', g.id)
      assert.equal(await page.locator('#compact-line').inputValue(), g.raw.replace(/\r\n?/g, '\n'))
      assert.equal(await text('#example-question'), g.text)
      assert((await text('#example-note')).includes(g.key))
      assert.equal(await page.locator('#compact-save').isEnabled(), g.reason === 'pass')
      if (g.reason === 'pass') await inspect('#compact-host input', 3)
    }
    await page.fill('#compact-line', '길이|폭|면적|a*b')
    assert.equal(await page.locator('#compact-case').inputValue(), '')
    await page.click('#sample')
  }
  for (const arm of ['genlet', 'outline']) {
    const pass = rows.find((r) => r.arm === arm && r.score.passed)
    if (!pass) continue
    await page.locator('#matrix button[data-id=' + pass.id + ']').click()
    if ((await page.locator('#try-mode').inputValue()) !== arm)
      await page.selectOption('#try-mode', arm)
    const g = goals.find((g) => g.id === pass.id)
    await inspect('#try-host input', 2)
    await edit('#try-host', g.firstEdit.index, g.firstEdit.value, g.firstEdit.expected)
    const values = [1, 1]
    values[g.firstEdit.index] = g.firstEdit.value
    await verifyDownload('#try-save', values, g.firstEdit.expected)
  }
  await page.locator('#matrix button').first().click()
  if (process.env.VIEW_SHOTS) {
    await page.locator('main.wrap > section > article').scrollIntoViewIfNeeded()
    await page
      .locator('main.wrap > section > article')
      .screenshot({ path: resolve(process.env.VIEW_SHOTS, 'bench-example.png') })
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  if (process.env.VIEW_SHOTS)
    await page.screenshot({ path: resolve(process.env.VIEW_SHOTS, 'bench-large.png') })
  const indices = [1, 10, 30, 60, null]
  for (const [i, limit] of indices.entries()) {
    await page.locator('#limits button').nth(i).click()
    assert.equal(
      await page.locator('#limits button[aria-pressed=true]').textContent(),
      limit == null ? '최종' : limit + '초'
    )
    function successes(arm) {
      return new Set(
        rows
          .filter(
            (r) => r.arm === arm && r.score.passed && (limit == null || r.actionMs <= limit * 1000)
          )
          .map((r) => r.id)
      )
    }
    for (const arm of Object.keys(qwen.arms)) {
      const selector = '#chart [data-arm=' + arm + ']'
      const count = successes(arm).size
      assert.equal(await text(selector + ' .result'), count + ' / 48')
      const pct = await page
        .locator(selector + ' .on-time')
        .evaluate((x) => parseFloat(x.style.width))
      assert(Math.abs(pct - (count * 100) / 48) < 0.001)
    }
    for (const competitor of ['a2ui', 'jsonRender', 'openui']) {
      await page.selectOption('#competitor', competitor)
      const left = successes('genlet'),
        right = successes(competitor)
      const classes = goals.map(({ id }) =>
        left.has(id) ? (right.has(id) ? 'both' : 'win') : right.has(id) ? 'loss' : 'neither'
      )
      assert.deepEqual(
        await page.locator('#matrix button').evaluateAll((nodes) => nodes.map((b) => b.className)),
        classes
      )
      for (const cls of new Set(classes))
        assert.equal(
          +(await text('#pair-counts .' + cls + ' strong')),
          classes.filter((s) => s === cls).length
        )
    }
  }
  const arms = [...Object.keys(qwen.arms), ...Object.keys(small.arms)]
  await page.locator('#limits button').nth(2).click()
  for (const category of new Set(goals.map((g) => g.category))) {
    await page.selectOption('#group', category)
    await inspect('#matrix button', 8)
    await page.click('#previous')
    const g = goals.filter((g) => g.category === category).at(-1)
    assert.equal(await text('#prompt-id'), g.id)
    assert.equal(await text('#answer code'), g.formula)
    await page.click('#next')
    await page.locator('#matrix button').last().click()
    assert.equal(await text('#prompt'), g.text)
    const actual = await page.locator('#inspector pre').allTextContents()
    assert.deepEqual(
      actual,
      arms.map((arm) => rows.find((r) => r.id === g.id && r.arm === arm).raw || '생성된 명세 없음')
    )
  }
  await page.selectOption('#group', 'all')
  const id = rows.reduce((a, r) => (a.raw.length > r.raw.length ? a : r)).id
  await page.locator('#matrix button[data-id=' + id + ']').click()
  await page.locator('#methods summary').click()
  let tested = 0
  for (const language of ['ko', 'en']) {
    if (language === 'en') await page.click('#language')
    assert.equal(await page.locator('html').getAttribute('lang'), language)
    assert.equal(await text('#prompt-id'), id)
    await page
      .locator('#inspector details')
      .evaluateAll((items) => items.forEach((x) => (x.open = true)))
    for (const width of [1240, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      const overflow = await page.evaluate(() => {
        const doc = document.documentElement
        if (doc.scrollWidth <= doc.clientWidth) return []
        return [...document.querySelectorAll('body *')]
          .filter((el) => el.getBoundingClientRect().right > doc.clientWidth + 1)
          .map((x) => x.id || x.className || x.tagName)
          .slice(-12)
      })
      assert.deepEqual(overflow, [], language + ' ' + width + 'px')
      if (process.env.VIEW_SHOTS && language === 'ko' && width === 390) {
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.screenshot({ path: resolve(process.env.VIEW_SHOTS, 'bench-phone.png') })
      }
      const pageText = await page.locator('body').innerText()
      assert(!/undefined|\bNaN\b/.test(pageText))
      tested++
    }
  }
  assert.deepEqual(problems, [])
  console.log(
    tested,
    'layouts · 15 paired views · 6 filters · raw text · 3 standalone exports · offline'
  )
} finally {
  await browser.close()
}
