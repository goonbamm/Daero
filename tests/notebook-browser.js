// Frozen notebook probe. Assert the specific missing control and test the
// real interaction of every nonempty program. See research/purpose/NOTEBOOK.md.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { study } from '../research/purpose/notebook.js'
import { createMachine } from '../public/index.js'

const hashes = {
  before: 'b1008411a5b8e53ac6831fbe5d5378045b3b84897892c88544cdf5d74e690d31',
  after: '580fedb1aa908d204086742b87ef238cc6bb808824b3b6eba210dfc0d087fd57',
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
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(2600)
  await page.setContent('<html lang="ko"><body><main></main></body></html>')
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const root = page.locator('main')
  const field = (label) => root.getByLabel(label, { exact: true })
  const press = (name) => root.getByRole('button', { name, exact: true }).click()
  for (const { key, rows, sha } of study()) {
    assert.equal(sha, hashes[key])
    const present = rows.filter((r) => r.result)
    assert.deepEqual(
      present.map((r) => r.id),
      key === 'before'
        ? ['n07', 'n08', 'n11', 'n15', 'n22']
        : ['n07', 'n08', 'n11', 'n15', 'n20', 'n22']
    )
    for (const { id, result } of present) {
      assert.equal(result.length, 1)
      const [spec] = result
      if (spec.type === 'program') createMachine(spec.source)
      await page.evaluate((specs) => {
        window.view?.destroy()
        window.view = window.sdk.createRenderer(document.querySelector('main'))
        window.view.render(specs)
      }, result)
      const types = await root
        .locator('input,textarea')
        .evaluateAll((boxes) => boxes.map((b) => b.type))
      if (id === 'n07' || id === 'n11') {
        // Counts repeat on the same day. No day or free-text control.
        assert.deepEqual(spec, { type: 'counter', goal: 1 })
        assert.deepEqual(types, [])
        for (const n of [1, 2]) {
          await press(/하나 더|Add one/)
          assert.ok((await root.innerText()).includes(n + ' / 1'))
        }
      } else if (id === 'n20') {
        // A date can be supplied, but there is no way to enter a cost.
        assert.deepEqual(types.sort(), ['date', 'text'])
        for (const [name, day] of [
          ['빵', '02'],
          ['우유', '10'],
        ]) {
          await field('항목').fill(name)
          await field('유효기한').fill('2031-01-' + day)
          await press('추가')
        }
        for (const name of ['빵', '우유']) assert.ok((await root.innerText()).includes(name))
      } else {
        // Two numeric inputs only. This cannot store a draft or determine
        // personal feelings or the sound level at the reading location.
        assert.deepEqual(types, ['number', 'number'])
        for (const n of ['3', '5']) {
          await field('수량').fill(n)
          await press('기록')
        }
        assert.equal(await root.locator('.pg-list button').count(), 2)
      }
    }
    console.log(
      'Notebook',
      key,
      '0/' + rows.length,
      'passed,',
      present.length,
      'inapplicable apps,',
      rows.length - present.length,
      'without an app'
    )
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
