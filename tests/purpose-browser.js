import { chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({ offline: true, locale: 'ko-KR' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/i.test(r.url())) errors.push('Network request')
  })
  await page.setContent(await readFile('dist/Daero-purpose.html', 'utf8'))
  const data = JSON.parse(await page.textContent('#reports'))
  assert.ok(data.length >= 2)
  const runs = page.locator('#runs button')
  assert.equal(await runs.count(), data.length)
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 850 })
    for (const [i, study] of data.entries()) {
      await runs.nth(i).click()
      assert.equal(study.rows.length, 40)
      const onTime = (n) => study.rows.filter((r) => r.after.lag != null && r.after.lag <= n).length
      assert.deepEqual(
        await page.locator('.metric strong').allTextContents(),
        [onTime(250), onTime(2000), study.legacy.after].map(String)
      )
      assert.equal(await page.locator('#rows button').count(), 40)
      if (width === 390 || width === 1280) {
        const failures = await page.evaluate(() => {
          const $ = (s) => document.querySelector(s)
          const rows = JSON.parse($('#reports').textContent)[
            Number($('#runs [aria-pressed="true"]').dataset.id)
          ].rows
          const problems = []
          for (const [j, b] of [...document.querySelectorAll('#rows button')].entries()) {
            b.click()
            const row = rows[j]
            if ($('#quote').textContent !== row.request) problems.push('request mismatch ' + j)
            for (const side of ['before', 'after']) {
              $('#which [data-id="' + side + '"]').click()
              const record = row[side]
              if (record.source && !$('#widget .program'))
                problems.push('failed to mount ' + j + ' ' + side)
              if (!record.source && $('#widget .program')) problems.push('stale program ' + j)
              if (document.documentElement.scrollWidth > innerWidth + 1)
                problems.push('overflow ' + j)
              if (record.source && $('#code pre').textContent !== record.source)
                problems.push('source ' + j)
              const last = record.events.at(-1)?.[1]
              if (last && $('#timeline .live')?.textContent !== last)
                problems.push('transcript ' + j)
              $('#input-type [data-id="text"]').click()
              if ($('#timeline .live')?.textContent !== row.request)
                problems.push('text request ' + j)
              if ($('#context .lag')?.textContent !== (record.typed ? '통과' : '실패'))
                problems.push('text outcome ' + j)
              const typed = record.written
              if (!!typed.source !== !!$('#widget .program')) problems.push('text mount ' + j)
              if (typed.source && $('#code pre').textContent !== typed.source)
                problems.push('text source ' + j)
              if (typed.review && !$('#timeline').textContent.includes(typed.review))
                problems.push('text exclusion ' + j)
              if (document.documentElement.scrollWidth > innerWidth + 1)
                problems.push('text overflow ' + j)
              $('#input-type [data-id="voice"]').click()
            }
          }
          return problems
        })
        assert.deepEqual(failures, [])
      }
      await page.selectOption('#domain', 'schedule')
      assert.equal(await page.locator('#rows button').count(), 7)
      await page.selectOption('#domain', '')
      await page.selectOption('#filter', 'miss')
      assert.equal(
        await page.locator('#rows button').count(),
        study.rows.filter((r) => r.after.lag == null).length
      )
      for (const [key, matches] of [
        ['textOnly', (r) => r.typed && r.lag == null],
        ['voiceOnly', (r) => !r.typed && r.lag != null],
        ['neither', (r) => !r.typed && r.lag == null],
        ['review', (r) => r.review || r.written.review],
      ]) {
        await page.selectOption('#filter', key)
        const expected = study.rows.filter((r) => matches(r.after))
        assert.equal(await page.locator('#rows button').count(), expected.length)
        assert.equal(await page.isVisible('#empty'), !expected.length)
      }
      await page.selectOption('#filter', '')
      await page.locator('#tabs [data-id="timeline"]').click()
      if (study.rows[0].after.events.length) {
        await page.locator('#timeline input').press('Home')
        assert.equal(
          await page.locator('#timeline .live').textContent(),
          study.rows[0].after.events[0][1] || '인식 대기'
        )
      }
      await page.locator('#tabs [data-id="code"]').click()
      assert.ok(await page.locator('#code pre').isVisible())
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      await page.locator('#tabs [data-id="use"]').click()
      await page.click('#about')
      await page.locator('dialog').waitFor()
      await page.keyboard.press('Escape')
      await page.locator('dialog').waitFor({ state: 'hidden' })
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    'Verified every offline study app, first and last speech events, filters, metrics and four viewport widths'
  )
} finally {
  await browser.close()
}
