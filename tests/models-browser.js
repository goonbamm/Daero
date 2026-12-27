// A saved model output can be nonsensical or missing. Never hide those
// cases. Verify each successful playback against a fresh interpreter run.
import { chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import axe from 'axe-core'
import { createMachine } from '../public/program.js'
import { virtual } from '../research/purpose/diagnose.js'

function states(item) {
  if (!item.ok) {
    assert.deepEqual(item.steps, [])
    return []
  }
  const m = createMachine(item.source)
  const d = virtual(m)
  function visible() {
    const { fields, outputs, groups } = d.read()
    return {
      fields: fields.map((c) => c[2]),
      outputs: outputs.map((c) => String(c[1])),
      cells: groups.filter((g) => g.labels.length).flatMap((g) => g.rows.flat().map(String)),
    }
  }
  return [
    visible(),
    ...item.steps.map(([op, ...args]) => {
      assert.ok(['press', 'set'].includes(op))
      m[op](...args)
      return visible()
    }),
  ]
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({ offline: true, locale: 'ko-KR' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/i.test(r.url())) errors.push(r.url())
  })
  await page.setContent(await readFile('dist/Daero-models.html', 'utf8'))
  const { runs } = JSON.parse(await page.textContent('#runs'))
  const pairs = runs.reduce((n, r) => n + r.cases.length, 0)
  assert.ok(pairs >= 172)
  assert.equal(new Set(runs.map((r) => r.file)).size, runs.length)
  for (const r of runs) {
    assert.equal(r.cases.length, { classic: 20, extra: 8, situations: 16 }[r.group])
    assert.ok(r.arms[0].label !== r.arms[1].label)
  }
  const checks = runs.map((r) => r.cases.map((c) => c.items.map(states)))
  const count = checks.flat(2).reduce((n, a) => n + a.length, 0)
  await page.evaluate(axe.source)
  const audit = async () => {
    const issues = await page.evaluate(async () => {
      const report = await window.axe.run(document, {
        runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
      })
      return report.violations.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target)])
    })
    assert.deepEqual(issues, [])
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  await audit()
  const input = page.locator('#direct [data-variable]').first()
  await input.fill('누리')
  await page.click('#views button[value="steps"]')
  assert.ok(Number(await page.inputValue('#step')) > 0)
  assert.ok((await page.locator('#sample table').first().textContent()).includes('17'))
  await page.click('#back')
  assert.ok(!(await page.locator('#sample table').first().textContent()).includes('17'))
  await page.click('#next')
  await audit()
  await page.click('#presets button[value="250"]')
  await page.click('#views button[value="source"]')
  await page.locator('#arms button').first().click()
  await page.locator('#arms button').last().click()
  await page.click('#views button[value="direct"]')
  assert.equal(await input.inputValue(), '누리')
  await page.click('#method')
  assert.ok(await page.locator('dialog').isVisible())
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 820 })
  await page.selectOption('#small-list', { index: 1 })
  assert.equal(await page.textContent('#item-id'), runs[0].cases[1].id)
  await page.selectOption('#small-list', { index: 0 })
  assert.notEqual(await input.inputValue(), '누리')
  await audit()
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 850 })
    const actual = await page.evaluate(
      ({ checks, width }) => {
        const $ = (id) => document.getElementById(id)
        const select = (id, value) => {
          $(id).value = String(value)
          $(id).dispatchEvent(new Event('change'))
        }
        const all = (q) => [...document.querySelectorAll(q)]
        const same = (a, b, why) => {
          if (JSON.stringify(a) !== JSON.stringify(b))
            throw new Error(why + ' expected ' + JSON.stringify(b) + ' got ' + JSON.stringify(a))
        }
        const fit = (where) => {
          if (document.documentElement.scrollWidth > innerWidth + 1)
            throw Error(where + ' overflow at ' + width)
        }
        const snapshot = () => ({
          fields: all('#sample [data-variable]').map((v) =>
            v.type === 'checkbox' ? v.checked : v.value
          ),
          outputs: all('#sample .pg-value output').map((v) => v.value),
          cells: all('#sample table tbody td:not(.pg-blank)').map((v) => v.textContent),
        })
        const { runs } = JSON.parse($('runs').textContent)
        let n = 0
        for (const [i, r] of runs.entries()) {
          select('group', r.group)
          select('model', i)
          same($('model').selectedOptions[0].textContent, r.title, r.file)
          same($('cases').children.length, r.cases.length, r.file)
          for (const b of $('presets').children) {
            b.click()
            const fast = (x) => x.ok && x.elapsed <= Number(b.value)
            same(
              all('#summary strong').map((a) => Number(a.textContent)),
              [0, 1].map((k) => r.cases.filter((c) => fast(c.items[k])).length),
              'time'
            )
          }
          all('#presets button[value="2000"]')[0].click()
          for (const [name, keep] of Object.entries({
            changed: ([a, b]) => a.ok !== b.ok,
            fast: (items) => items.some((a) => a.ok && a.elapsed <= 2000),
            late: (items) => items.some((a) => a.ok && a.elapsed > 2000),
            miss: (items) => items.every((a) => !a.ok),
            all: () => true,
          })) {
            select('subset', name)
            const ids = r.cases.filter((c) => keep(c.items)).map((c) => c.id)
            same(
              all('#cases button').map((b) => b.dataset.id),
              ids,
              name
            )
            same(!$('empty').hidden, !ids.length, 'empty')
          }
          fit(r.file)
          if (width !== 320 && width !== 1280) continue
          for (const [j, c] of r.cases.entries()) {
            $('cases').children[j].click()
            same($('quote').textContent, c.request, c.id)
            for (const [k, t] of c.items.entries()) {
              const key = r.file + ' ' + c.id + ' ' + k
              $('arms').children[k].click()
              const [direct, steps, source] = $('views').children
              same(direct.disabled, !t.source, key)
              same(steps.disabled, !t.ok, key)
              if (t.source) {
                direct.click()
                same($('direct').hidden, false, key)
                same(all('#direct article.program').length, 1, key)
                fit(key + ' app')
              }
              source.click()
              same($('source').hidden, false, key)
              for (const text of [t.source, t.sketch, t.raw, t.error].filter(Boolean))
                same(
                  all('#streams pre').some((p) => p.textContent === text),
                  true,
                  key + ' text'
                )
              fit(key + ' source')
              if (!t.ok) continue
              steps.click()
              const expected = checks[i][j][k]
              same(Number($('step').max) + 1, expected.length, key)
              for (const [idx, values] of expected.entries()) {
                $('step').value = idx
                $('step').dispatchEvent(new Event('input'))
                same(snapshot(), values, key + ' step ' + idx)
                same($('back').disabled, idx === 0, key)
                same($('next').disabled, idx === expected.length - 1, key)
                n++
              }
              fit(key + ' actions')
            }
          }
        }
        return n
      },
      { checks, width }
    )
    if (width === 320 || width === 1280) assert.equal(actual, count)
  }
  assert.deepEqual(errors, [])
  console.log(
    'Offline model comparison verified',
    pairs,
    'pairs,',
    count,
    'playback states, filters, timing, preserved edits, WCAG checks and four widths'
  )
} finally {
  await browser.close()
}
