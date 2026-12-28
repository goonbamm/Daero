// Exercise the compiled, offline renderer at both sides of its layout breakpoints.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const context = await browser.newContext({
    offline: true,
    locale: 'ko-KR',
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(5000)
  await page.setContent(await readFile('dist/index.html', 'utf8'))
  const app = page.locator('#surface')
  const widths = [320, 390, 768, 820, 1200]
  let count
  for (const width of widths) {
    await page.setViewportSize({ width, height: 950 })
    const result = await page.evaluate(() => {
      const issues = []
      const samples = document.querySelectorAll('[data-idea], #examples button')
      for (const sample of samples) {
        sample.click()
        const root = document.querySelector('#surface .genlet')
        const fail = (name) => issues.push(sample.textContent + ' / ' + name)
        if (!root?.querySelector('.widget')) {
          fail('missing app')
          continue
        }
        if (document.documentElement.scrollWidth > innerWidth) fail('page overflow')
        for (const node of root.querySelectorAll(
          '.widget, .pg-heading, .pg-inputs, .pg-actions, .pg-outputs, .pg-value, .pg-form, .pg-results, .pg-history'
        )) {
          if (node.scrollWidth > node.clientWidth + 1) fail(node.className + ' overflow')
        }
        for (const button of root.querySelectorAll('.pg-back')) {
          if (!button.getAttribute('aria-label') || !button.querySelector('svg')) fail('header')
        }
        const panes = root.querySelector('.pg-panes')
        if (!panes) continue
        const [form, results] = [...panes.children].map((n) => n.getBoundingClientRect())
        if (root.clientWidth >= 728 ? form.right > results.left + 1 : form.bottom > results.top)
          fail('pane order')
      }
      return { count: samples.length, issues }
    })
    count = result.count
    assert.ok(count >= 21)
    assert.deepEqual(result.issues, [], 'Viewport ' + width + ': ' + result.issues.join(', '))
  }

  await page.click('#other')
  await page.locator('#rules').getByRole('button', { name: '비 오는 날' }).click()
  await app.getByLabel('입력 걸음 수').fill('8400')
  await app.getByLabel('입력 날씨').fill('비')
  const action = (name) => app.getByRole('button', { name, exact: true })
  const color = (name) => action(name).evaluate((node) => getComputedStyle(node).backgroundColor)
  const primary = await color('기록')
  await action('기록').click()
  assert.equal(await app.locator('output').textContent(), '8,400')
  await app.locator('.pg-list button').click()
  assert.equal(await color('수정 저장'), primary)
  assert.notEqual(await color('수정 취소'), primary)
  assert.notEqual(await color('선택한 기록 삭제'), await color('수정 취소'))
  await action('선택한 기록 삭제').click()
  assert.equal(await app.locator('.pg-list button').count(), 0)

  await page.locator('#ideas').getByRole('button', { name: '여행비 정산' }).click()
  const note = await app.locator('.pg-note').textContent()
  await page.click('#code')
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'HTML 저장' }).click()
  const download = await pending
  assert.equal(download.suggestedFilename(), 'daero-app.html')
  const saved = await context.newPage()
  saved.on('pageerror', (err) => errors.push(err.message))
  saved.setDefaultTimeout(5000)
  await saved.setContent(await readFile(await download.path(), 'utf8'))
  assert.equal(await saved.locator('.pg-note').textContent(), note)
  assert.equal(await saved.locator('.pg-panes > .pg-form + .pg-results').count(), 1)
  await saved.setViewportSize({ width: 390, height: 850 })
  assert.ok(await saved.getByRole('button', { name: '초기화' }).isVisible())
  assert.deepEqual(errors, [])
  console.log('Verified', count, 'apps at', widths.length, 'widths, action styles and saved HTML')
} finally {
  await browser.close()
}
