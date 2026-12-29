// Check actual interactions of the packaged, offline comparison. The data
// are already public here. No prompt is sent to the planners.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { read, sha } from '../../field/mask.mjs'
import assert from 'node:assert/strict'
import { join } from 'node:path'
const rel = (path) => new URL(path, import.meta.url)
const data = (path) => read(rel('../../field/data/' + path + '.json'))
const goals = data('goals'),
  score = data('score'),
  bindings = data('bindings')
const manual = read(rel('../represent/summary.json'))
const recorded = data('render').rows
const [file, dir] = process.argv.slice(2)
assert(file, 'Supply the comparison HTML')
const html = readFileSync(file, 'utf8')
const issues = [],
  details = []
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--disable-gpu'],
  headless: true,
})
try {
  for (const width of [1280, 390, 360]) {
    const page = await browser.newPage({
      locale: 'ko-KR',
      viewport: { width, height: 844 },
      timezoneId: 'Asia/Seoul',
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      offline: true,
    })
    page.on('pageerror', (e) => issues.push(e.message))
    page.on('request', (r) => {
      if (!r.url().startsWith('data:')) issues.push('request')
    })
    page.on('console', (c) => {
      if (c.type() === 'error') issues.push(c.text().slice(0, 104))
    })
    page.setDefaultTimeout(4000)
    await page.setContent(html)
    const $ = (s) => page.locator(s)
    assert.equal(await $('#cases').inputValue(), 'H5a')
    if (width <= 860) {
      for (const target of ['hand', 'automatic', 'action', 'cases']) {
        await $('[data-jump="' + target + '"]').click()
        const rect = await $('#' + target).boundingBox()
        const sticky = await $('.mobile-nav').boundingBox()
        assert(rect.y >= 0 && rect.y + rect.height <= 844)
        assert(sticky.y >= rect.y + rect.height || sticky.y + sticky.height <= rect.y)
      }
      await page.evaluate(() => {
        document.activeElement.blur()
        window.scrollTo(0, 0)
      })
    }
    if (dir) await page.screenshot({ path: join(dir, 'compare-' + width + '.png'), fullPage: true })
    assert.equal(await $('#observation').getAttribute('data-state'), 'different')
    await $('#pool').selectOption('2')
    assert.equal(await $('#observation').getAttribute('data-state'), 'matched')
    await $('#answer [data-variable=점수]').fill('12')
    assert.equal(await $('#observation').getAttribute('data-state'), 'edited')
    await $('.steps button').first().click()
    assert.equal(await $('#observation').getAttribute('data-state'), 'blank')
    await $('#forward').click()
    await page.waitForFunction(() => document.getElementById('cases').value === 'H5b')
    await $('#back').click()
    await page.waitForFunction(() => document.getElementById('cases').value === 'H5a')
    assert.equal(await $('#pool').inputValue(), '0')
    await $('#original summary').click()
    assert((await $('#original pre').innerText()).startsWith('app '))
    await $('#original summary').click()
    assert.equal(await $('#observation').getAttribute('data-state'), 'different')
    await page.evaluate(() => window.scrollTo(0, 0))
    const ids = await $('#cases option').evaluateAll((xs) => xs.map((x) => x.value))
    assert.deepEqual(
      ids,
      manual.map((t) => t.id)
    )
    const log = {
      width,
      cases: 0,
      manualSteps: 0,
      savedAnswers: 0,
      declined: 0,
      candidates: 0,
      originalChecks: 0,
      mismatches: 0,
    }
    for (const id of ids) {
      const r = score.rows.find((t) => t.id === id)
      const { steps } = goals.find((g) => g.id === id)
      const first = r.arms.lab
      const tokens = [...new Set([first.token, ...r.pool])]
      await $('#cases').selectOption(id)
      await page.waitForFunction(
        (id) => document.getElementById('category').textContent.endsWith(id),
        id
      )
      assert.equal(await $('#pool option').count(), tokens.length)
      assert.equal(await $('.steps button').count(), steps.length + 1)
      assert.equal(await $('#goal').innerText(), goals.find((t) => t.id === id).text)
      assert.equal(
        await $('#verdict').innerText(),
        first.success ? '성공' : first.token ? '오답' : '보류'
      )
      assert.equal(await $('#automatic').innerText(), '실험판 첫 답')
      log.cases++
      log[first.token ? 'savedAnswers' : 'declined']++
      log.candidates += r.pool.length
      const runs = tokens.map((key) => {
        const binding = bindings.find((t) => t.token === key)
        const bound = binding?.ui && binding.coverage.length === steps.length
        const firstFailure = recorded.find((t) => t.token === key)?.entries.find((e) => !e.pass)
        const failedAt =
          bound && firstFailure
            ? binding.coverage.findIndex((g) => g.includes(firstFailure.index)) + 1
            : null
        if (bound && !score.votes[key].success) assert(failedAt > 0, key)
        return { key, bound: !!bound, fail: failedAt, pass: !!score.votes[key]?.success }
      })
      const reports = await page.evaluate((runs) => {
        const pool = document.getElementById('pool'),
          ob = document.getElementById('observation'),
          check = document.getElementById('check')
        const records = []
        const status = (el) => el.dataset.state
        for (const [step, btn] of Array.from(
          document.querySelectorAll('.steps button')
        ).entries()) {
          if (!step) continue
          pool.value = '0'
          btn.click()
          for (const [j, run] of runs.entries()) {
            if (j > 0) {
              pool.value = String(j)
              pool.dispatchEvent(new Event('change'))
            }
            const body = document.documentElement
            records.push({
              step,
              j,
              manual: status(check),
              first: status(ob),
              wide: body.scrollWidth > body.clientWidth + 1,
              issue:
                status(ob) === 'error'
                  ? ob.textContent
                  : status(check) !== 'matched'
                    ? check.textContent
                    : '',
            })
          }
        }
        return records
      }, runs)
      for (const a of reports) {
        const run = runs[a.j]
        if (!a.j) log.manualSteps++
        if (run.bound) log.originalChecks++
        if (a.first === 'different') log.mismatches++
        const expected = !run.bound
          ? run.key
            ? 'unbound'
            : 'empty'
          : run.fail && a.step >= run.fail
            ? 'different'
            : 'matched'
        if (a.manual !== 'matched' || a.wide || a.first !== expected)
          issues.push({ width, id, expected, ...a })
      }
    }
    details.push(log)
    await page.close()
  }
  console.log(
    JSON.stringify({ browser: browser.version(), html: sha(html), details, issues }, null, 2)
  )
  assert.equal(issues.length, 0)
} finally {
  await browser.close()
}
