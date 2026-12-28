// Exercise the downloadable report without microphones, servers or models.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import axe from 'axe-core'
import { probes } from '../research/fields/check.js'
import { readRows } from '../research/fields/study.js'
import { layout } from '../research/fields/compile.js'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const issues = []
  const page = await browser.newPage({ locale: 'ko-KR', offline: true, reducedMotion: 'reduce' })
  page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text().slice(0, 130))
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) issues.push(r.url())
  })
  const report = JSON.parse(
    await readFile('research/results/conversation/first-report.json', 'utf8')
  )
  const rows = readRows('research/conversation/goals.jsonl')
  await page.setContent(await readFile('dist/Daero-records.html', 'utf8'))
  const arms = ['standard', 'drafts']
  assert.equal(await page.locator('#pick option').count(), 40)
  const sizes = async () => {
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 860 })
      const over = await page.evaluate(() => {
        const bad = [
          ...document.querySelectorAll(
            'button,select,input,.summary,.toolbar,article,.about,.boards,.genlet'
          ),
        ].filter((e) => {
          const r = e.getBoundingClientRect()
          return r.width && (r.right > innerWidth + 1 || r.left < -1)
        })
        return [
          Math.max(0, document.documentElement.scrollWidth - innerWidth),
          bad.map((b) => b.id || b.className),
        ]
      })
      assert.deepEqual(over, [0, []], 'width ' + width + ' ' + JSON.stringify(over))
    }
  }
  await sizes()
  await page.addScriptTag({ content: axe.source })
  const audit = async () => {
    const results = await page.evaluate(async () =>
      (await axe.run()).violations.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target)])
    )
    assert.deepEqual(results, [])
  }
  await audit()
  await page.click('#play')
  await page.waitForFunction(() => Number(document.getElementById('cursor').value) < 0)
  await page.click('#play')
  assert.equal(await page.innerText('#play'), '흐름 재생')
  let apps = 0
  const cases = []
  for (const [i, { id, query, request }] of rows.entries()) {
    const grade = report.results[i]
    const fields = layout(query, true).columns
    const first = probes(query)[1]
    const keys = [...query.where.map((x) => x.column), ...(query.target ? [query.target] : [])].map(
      (k) => '입력_' + k.replace(/[ -]/g, '_')
    )
    assert.equal(keys.length, fields.length)
    const obs = await page.evaluate(
      ({ id, keys, data }) => {
        const $ = (id) => document.getElementById(id)
        const change = (which, value) => {
          const node = $(which)
          node.value = value
          node.dispatchEvent(new Event('change'))
        }
        change('pick', id)
        const counts = Array.from(document.querySelectorAll('[data-at]'), (button) => {
          button.click()
          return ['standard', 'drafts'].map((k) => !!$(k).querySelector('.flag.ok'))
        })
        const choices = Array.from($('app').options, (opt) => opt.value)
        for (const key of choices) {
          change('app', key)
          if (!$('book').querySelector('h2') || !$('code').textContent.startsWith('app '))
            throw Error('Missing app ' + id)
        }
        change('app', 'example')
        const inputs = [...$('book').querySelectorAll('input')]
        for (const [j, key] of keys.entries()) {
          const input = inputs.find((f) => f.dataset.variable === key)
          if (!input) throw Error('No ' + key + ' in ' + id)
          input.value = data[j]
          input.dispatchEvent(new Event('input', { bubbles: true }))
        }
        Array.from($('book').querySelectorAll('button.primary'))
          .find((b) => b.textContent === '기록')
          .click()
        const seek = $('cursor')
        seek.value = '0'
        seek.dispatchEvent(new Event('input'))
        const values = $('book').querySelector('output,table')
        return {
          choices,
          counts,
          header: $('speech').textContent,
          added: $('book').querySelectorAll('.pg-list button').length,
          answer:
            values.tagName === 'OUTPUT'
              ? values.value
              : values.querySelector('tbody td')?.textContent,
        }
      },
      { id, keys, data: first.args[0] }
    )
    const choices = [...arms, 'typed'].filter((k) => !grade[k].reason).concat('example')
    assert.deepEqual(obs.choices, choices)
    assert.deepEqual(
      obs.counts,
      [0, 1, 2, 3].map((j) => arms.map((k) => grade[k].usable[j])),
      id
    )
    assert.equal(obs.header, '“' + request + '”')
    assert.equal(obs.added, 1)
    assert.equal(obs.answer, String(first.answer))
    apps += obs.choices.length
    cases.push(obs)
  }
  await audit()
  await sizes()
  for (const opt of await page
    .locator('#group option')
    .evaluateAll((opts) => opts.map((o) => o.value))) {
    await page.selectOption('#group', opt)
    const choices = await page.locator('#pick option').count()
    assert.ok(choices > 0)
    if (choices > 1) {
      const first = await page.inputValue('#pick')
      await page.click('#next')
      assert.notEqual(first, await page.inputValue('#pick'))
      await page.click('#back')
      assert.equal(first, await page.inputValue('#pick'))
    }
  }
  assert.deepEqual(issues, [])
  console.log(
    'Record comparison ·',
    apps,
    'apps,',
    cases.length * 8,
    'observations, edits, playback, filters, accessibility and four widths'
  )
} finally {
  await browser.close()
}
