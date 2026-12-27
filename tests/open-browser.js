// The first twelve unconstrained outputs are immutable, including all
// unsupported requests. Replay both using one browser renderer. The criteria
// and the manual classification of external needs are in purpose/OPEN.md.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { lines, sha } from '../research/purpose/audit.js'
import { createMachine } from '../public/index.js'

const read = (path) => readFileSync(new URL('../research/' + path, import.meta.url), 'utf8')
const text = read('purpose/corpus/open.jsonl')
assert.equal(sha(text), JSON.parse(read('purpose/commitments.json'))['open.jsonl'])
const goals = lines(text)
const hashes = {
  before: '855de48664a219252ce706afab72e8ab0db66096f2466117e57fea534dbf24eb',
  after: 'c5e9307c9d07ef9cf41c966d4699030b42c9c7fe27f2788b2390b5dc01017bd2',
}
const bundle = await build({
  entryPoints: ['public/widgets.js'],
  bundle: true,
  format: 'iife',
  globalName: 'sdk',
  target: 'es2022',
  write: false,
})
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({ offline: true })
  page.setDefaultTimeout(3000)
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  await page.setContent('<html lang="ko"><body><div id="container"></div></body></html>')
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  for (const [key, digest] of Object.entries(hashes)) {
    const file = read('results/purpose/open-' + key + '.json')
    assert.equal(sha(file), digest)
    const records = JSON.parse(file)
    assert.deepEqual(
      records.map((r) => r.id),
      goals.map((g) => g.id)
    )
    const successes = []
    const empty = []
    for (const { id, result } of records) {
      if (!result) {
        empty.push(id)
        continue
      }
      for (const spec of result) if (spec.type === 'program') createMachine(spec.source)
      await page.evaluate((specs) => {
        window.view?.destroy()
        window.view = window.sdk.createRenderer(document.querySelector('#container'))
        window.view.render(specs)
      }, result)
      const fields = await page
        .locator('input')
        .evaluateAll((boxes) => boxes.map((v) => [v.type, v.ariaLabel]))
      if (id === 'o01' || id === 'o09') {
        // Confirm the missing prerequisite for an end-time calculator or
        // a dated family plan. Do not credit a duration counter as a clock.
        assert.ok(
          !fields.some(([type]) => type === 'date' || type === 'time') ||
            (id === 'o01' && !fields.some(([type]) => type === 'number'))
        )
        continue
      }
      if (id === 'o06') assert.fail('Review a newly available schedule overlap control')
      if (id !== 'o12') continue
      const rows = page.locator('.entry')
      const box = page.locator('.checklist input[placeholder]')
      assert.equal(await rows.count(), 1) // Includes the unwanted fragment.
      for (const food of ['두부', '청경채']) {
        await box.fill(food)
        await page.click('.checklist .primary')
        assert.equal(await rows.getByText(food, { exact: true }).count(), 1)
      }
      await rows.filter({ hasText: '두부' }).getByRole('checkbox').check()
      const status = await rows.evaluateAll((els) =>
        els
          .slice(-2)
          .map((e) => [e.querySelector('span').textContent, e.querySelector('input').checked])
      )
      assert.deepEqual(status, [
        ['두부', true],
        ['청경채', false],
      ])
      successes.push(id)
    }
    assert.deepEqual(successes, ['o12'])
    assert.deepEqual(
      empty,
      key === 'before'
        ? ['o02', 'o03', 'o05', 'o06', 'o07', 'o10']
        : ['o03', 'o05', 'o06', 'o07', 'o10']
    )
    console.log(
      'Open',
      key,
      successes.length + '/' + records.length,
      'checks passed,',
      empty.length,
      'without an app'
    )
  }
  assert.deepEqual(problems, [])
} finally {
  await browser.close()
}
