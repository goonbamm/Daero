// Optional visual QA. Pass the generated report as the first argument.
const { chromium } = require('playwright')
const fs = require('node:fs'),
  assert = require('node:assert/strict')
;(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  try {
    for (const width of [390, 1280]) {
      const page = await b.newPage({ viewport: { width, height: 900 }, offline: true })
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('request', (r) => errors.push(r.url()))
      await page.setContent(fs.readFileSync(process.argv[2], 'utf8'))
      assert.deepEqual(errors, [])
      for (const [id, n] of [
        ['free', 24],
        ['state', 12], ['numeric', 12],
      ]) {
        await page.click('#' + id)
        assert.equal(await page.locator('#question option').count(), n)
        const count = await page.evaluate(() => {
          let i = 0
          for (const item of document.querySelectorAll('#question option')) {
            item.selected = true
            document.querySelector('#question').dispatchEvent(new Event('change'))
            document.querySelectorAll('details').forEach((x) => (x.open = true))
            if (
              document.documentElement.scrollWidth > innerWidth ||
              document.querySelectorAll('.case').length !== 2 ||
              !document.querySelector('#text').textContent
            )
              throw Error('layout ' + item.value)
            i++
          }
          return i
        })
        assert.equal(count, n)
        for (const value of ['yes', 'no', 'all']) await page.selectOption('#filter', value)
      }
      assert.deepEqual(errors, [])
      console.log('verified 48 cases at', width)
      await page.close()
    }
  } finally {
    await b.close()
  }
})()
