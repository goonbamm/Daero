// Exercise the offline HTML, including the actual Daero renderer, in Chromium.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { checkInputs } from '../../projection/view/inspect.mjs'

const html = readFileSync(process.argv[2] || 'dist/Daero-records-lab.html', 'utf8')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const errors = []
const home = process.env.VIEW_SHOTS
const archiveOnly = !!process.env.ARCHIVE_ONLY
try {
  const ctx = await browser.newContext({ offline: true, viewport: { width: 1280, height: 1060 } })
  ctx.on('request', (r) => {
    if (!r.url().startsWith('data:')) errors.push(r.url().slice(0, 120))
  })
  const make = async () => {
    const page = await ctx.newPage()
    page.setDefaultTimeout(6000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 150))
    })
    return page
  }
  const page = await make()
  if (archiveOnly)
    await page.evaluate(() => {
      location.hash = '#archive'
    })
  await page.setContent(html)
  await page.evaluate(() => document.fonts.ready)
  assert.deepEqual(errors, [])
  const state = () => page.locator('#stage').getAttribute('data-state')
  const viewport = async (w) => {
    await page.setViewportSize({ width: w, height: 1060 })
    const overflow = await page.evaluate(() => {
      const page = document.documentElement
      const boxes = [...document.querySelectorAll('body *')].filter(
        (x) => x.getBoundingClientRect().right > page.clientWidth + 1
      )
      return page.scrollWidth > page.clientWidth
        ? [page.scrollWidth, ...boxes.map((x) => x.id || x.tagName).slice(-9)]
        : []
    })
    assert.deepEqual(overflow, [], w + 'px')
  }
  const shot = async (name) => {
    if (!home) return
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: resolve(home, name + '.png') })
  }
  const sizes = [1280, 940, 820, 768, 390, 320]
  const layout = async (name) => {
    for (const lang of ['ko', 'en']) {
      if (lang === 'en') await page.click('#lang')
      assert.equal(await page.locator('html').getAttribute('lang'), lang)
      for (const w of sizes) {
        await viewport(w)
        if ([390, 1280].includes(w)) await shot(name + '-' + lang + '-' + w)
      }
      await page.click('#code')
      await viewport(320)
      await page.click('#code')
    }
    await page.click('#lang')
    await viewport(1280)
  }
  const shadowRows = (p) =>
    p.evaluate(() => {
      const host = document.querySelector('#preview>div')
      const root = host?.shadowRoot ?? document
      return [...root.querySelectorAll('table.pg-table tbody tr')]
        .filter((x) => !x.querySelector('.pg-blank'))
        .map((r) => [...r.cells].map((c) => c.textContent))
    })
  const example = async () => {
    const rows = await shadowRows(page)
    assert.deepEqual(rows, [
      ['민서', '42', '31'],
      ['지호', '30', '27'],
    ])
  }
  if (!archiveOnly) {
    assert.equal(await state(), 'live')
    await example()
    await layout('rec-live')
    await example()
    await page.locator('#stage input[data-variable=기준]').fill('25')
    assert.deepEqual(await shadowRows(page), [
      ['민서', '42', '42'],
      ['지호', '30', '30'],
    ])
    assert(await page.locator('#sample').isHidden())
    for (const [i, n] of [2, 2, 0, 2].entries()) {
      await page.locator('#examples button').nth(i).click()
      assert.equal(await state(), 'live')
      assert.equal((await shadowRows(page)).length, n)
      assert((await page.locator('#marked mark').count()) >= 2)
      await page.click('#sample')
      assert.equal((await shadowRows(page)).length, 0)
      await page.click('#sample')
      assert.equal((await shadowRows(page)).length, n)
    }
    await page.fill('#request', '<script>비밀번호 저장</script>')
    await page.waitForSelector('#stage[data-state=declined]')
    assert(await page.locator('.download').isHidden())
    await page.click('#clear')
    assert.equal(await state(), 'empty')
    await page.fill('#request', '볼링 모임에서 지금껏 나온 점수 중에 최고 기록이 몇 점이야?')
    await page.waitForSelector('#stage[data-state=live]')
    await page.locator('#stage input[data-variable=점수]').fill('87')
    await page.locator('#stage').getByRole('button', { name: '추가', exact: true }).click()
    assert.equal(await page.locator('#stage output').first().textContent(), '87')
    await page.click('#archive')
  }
  assert.equal(await page.locator('#choice').inputValue(), 'M23')
  assert.equal(await state(), 'pass')
  await layout('rec-trial')
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('.download')])
  const saved = readFileSync(await download.path(), 'utf8')
  assert(saved.includes('MIT License') && !saved.includes('id="records"'))
  const restored = await make()
  await restored.setContent(saved)
  await restored.waitForSelector('input')
  const data = JSON.parse(await page.locator('#records').textContent())
  const exported = await restored.evaluate(checkInputs, {
    arm: 'stage',
    g: data.archive.local.goals.find((x) => x.id === 'M23'),
    exported: true,
  })
  await restored.close()
  await page.locator('[data-method="published"]').click()
  assert.equal(await state(), 'wrong')
  assert(await page.locator('.download').isHidden())
  await shot('rec-fail')
  await page.locator('[data-method="aligned"]').click()
  const observations = []
  let count = 0
  for (const [key, study] of Object.entries(data.archive)) {
    await page.selectOption('#study', key)
    for (const filter of ['wins', 'losses', 'double', 'held', 'external', 'wrong', 'all']) {
      await page.selectOption('#filter', filter)
      const options = await page.locator('#choice option').count()
      assert(options > 0)
      const tag = await page.locator('#choice').inputValue()
      await page.click('#prev')
      await page.click('#next')
      assert.equal(tag, await page.locator('#choice').inputValue())
    }
    assert.equal(await page.locator('#choice option').count(), 80)
    for (const g of study.goals) {
      const answers = study.rows[g.id]
      const passed = await page.evaluate(
        ({ id, text, answers, external }) => {
          const choose = document.getElementById('choice')
          choose.value = id
          choose.dispatchEvent(new Event('change'))
          if (document.getElementById('goal').textContent !== text)
            throw Error('Goal mismatch ' + id)
          const saved = []
          for (const [arm, r] of Object.entries(answers)) {
            document.querySelector('[data-method="' + arm + '"]').click()
            const state = document.querySelector('#stage').dataset.state
            const expected = external && r.verdict === 'declined' ? 'blocked' : r.verdict
            if (state !== expected) throw Error('Status mismatch ' + id + arm)
            if (document.querySelector('#source pre').textContent !== (r.source ?? ''))
              throw Error('Program mismatch ' + id + arm)
            if (document.querySelector('.download').hidden === (state === 'pass'))
              throw Error('Export mismatch ' + id + arm)
            if (state === 'pass') saved.push(arm)
          }
          return saved
        },
        { ...g, answers }
      )
      count += Object.keys(answers).length
      for (const name of passed) {
        await page.evaluate(
          (id) => document.querySelector('[data-method="' + id + '"]').click(),
          name
        )
        const obs = await page.evaluate(checkInputs, { arm: 'stage', g })
        observations.push({ study: key, model: name, ...obs })
        if (g.id === 'M23' && name === 'aligned') assert.deepEqual(obs, exported)
      }
    }
  }
  assert.equal(count, 640)
  assert.equal(observations.length, 120)
  assert.deepEqual(errors, [])
  if (process.env.OBSERVED)
    writeFileSync(
      process.env.OBSERVED,
      JSON.stringify(
        {
          browser: browser.version(),
          locks: Object.fromEntries(Object.entries(data.archive).map(([k, v]) => [k, v.lock])),
          observations,
        },
        null,
        2
      ) + '\n',
      { flag: 'wx' }
    )
  console.log(
    'Offline Records lab verified.',
    count,
    'statuses,',
    observations.length,
    'interactive passes,',
    observations.reduce((n, r) => n + r.snapshots.length, 0),
    'snapshots, HTML export.',
    archiveOnly ? 'Archive only.' : 'Live examples and new input OK.'
  )
} finally {
  await browser.close()
}
