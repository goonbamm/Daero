// Text interaction checks for all three builds. Do not use the synchronous
// submission microbenchmark to infer delayed typing behavior.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const typed = JSON.parse(readFileSync(new URL('../contrast.json', import.meta.url))).find(
  (x) => x.variant === '수정'
).text
const other = JSON.parse(readFileSync(new URL('../targeted.json', import.meta.url))).find(
  (x) => x.id === 'T13'
).text
const html = ['flow', 'frame', 'guarded'].map((k) =>
  readFileSync('dist/Daero-' + k + '.html', 'utf8')
)
const builds = html.map((bytes) => createHash('sha256').update(bytes).digest('hex'))
for (const [i, f] of ['../frozen.sha256', 'locked.sha256', 'guarded.sha256'].entries())
  assert(readFileSync(new URL(f, import.meta.url), 'utf8').includes(builds[i]))
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const checks = []
try {
  for (const width of [360, 1280]) {
    let reference
    for (const source of html) {
      const page = await browser.newPage({
        viewport: { width, height: 850 },
        offline: true,
        locale: 'ko-KR',
        reducedMotion: 'reduce',
      })
      page.setDefaultTimeout(4000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.setContent(source)
      const snapshots = {}
      async function snapshot(key) {
        const row = await page.evaluate(async () => {
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
          const input = document.querySelector('#text')
          const surface = document.querySelector('#surface')
          return {
            query: input.value,
            screen: surface.innerText,
            fields: [...surface.querySelectorAll('[data-variable]')].map((el) => [
              el.dataset.variable,
              el.value,
            ]),
            overflow: document.documentElement.scrollWidth > innerWidth,
          }
        })
        assert(!row.overflow)
        snapshots[key] = row
        return row
      }
      const start = await snapshot('start')
      const prompt = page.locator('#text')
      const revisions = async (values) =>
        prompt.evaluate((el, values) => {
          for (const v of values) {
            el.value = v
            el.dispatchEvent(new Event('input', { bubbles: true }))
          }
        }, values)
      await revisions([other, typed.slice(0, 6), typed])
      const rapid = await snapshot('rapid')
      assert(rapid.screen.includes('수정할 행'))
      await page.keyboard.press('Escape')
      assert.deepEqual(await snapshot('restore'), start)
      await prompt.evaluate((el, text) => {
        el.value = text
        el.dispatchEvent(new Event('input', { bubbles: true }))
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      }, other)
      assert.deepEqual(await snapshot('abort'), start)
      await prompt.fill(typed.slice(0, 5))
      await snapshot('partial')
      await prompt.fill(typed)
      await page.waitForTimeout(70)
      const preview = await snapshot('delayed')
      assert(preview.screen.includes('수정할 행'))
      const app = page.locator('#surface')
      await app.locator('[data-variable="점수"]').fill('4')
      await app.getByRole('button', { name: '추가', exact: true }).click()
      const changed = await snapshot('action')
      assert(changed.screen.includes('합계\n4'))
      await prompt.evaluate((el) => el.form.requestSubmit())
      const final = await snapshot('commit')
      assert(final.screen.includes('합계\n4'))
      assert.equal(final.query, typed)
      await prompt.evaluate((el, text) => {
        el.value = text
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.form.requestSubmit()
      }, other)
      assert((await snapshot('immediate')).screen.includes('공동 선두'))
      assert.deepEqual(errors, [])
      if (reference) assert.deepEqual(snapshots, reference)
      else reference = snapshots
      await page.close()
    }
    checks.push({ width, snapshots: reference })
  }
  console.log(JSON.stringify({ builds, pass: true, checks }, null, 2))
} finally {
  await browser.close()
}
