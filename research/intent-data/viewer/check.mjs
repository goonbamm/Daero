// Locally load the actual reader bytes. No web server or external resources.
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import axe from 'axe-core'
import { jsonl } from '../export.mjs'
import { save, sha } from '../catalog.mjs'
const [root, file, dest] = process.argv.slice(2)
if (!dest) throw Error('Usage: node viewer/check.mjs DATA READER.html OUTPUT')
mkdirSync(dest, { recursive: true })
const html = readFileSync(file, 'utf8')
const firstStates = Object.fromEntries(
  jsonl(join(root, 'original'), 'evidence.jsonl').map(({ id, runs }) => [
    id,
    runs[0].actions.filter((a) => a.op === 'submit').map((a) => a.expected),
  ])
)
const fixtures = Object.fromEntries(
  ['dev', 'train']
    .flatMap((p) => jsonl(join(root, p), 'cases.jsonl'))
    .map(({ scene, solutions }) => [
      scene.id,
      solutions.map(({ runs, side }) => ({
        kind: scene.outputs[side],
        values: runs[0].filter((e) => e.op === 'submit').map((e) => e.expected),
      })),
    ])
)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const report = { sha256: sha(html), browser: browser.version(), viewports: [], accessibility: {} }
const errors = [],
  requests = []
try {
  for (const [width, height] of [
    [1280, 900],
    [360, 800],
    [390, 844],
    [768, 1024],
    [320, 710],
    [640, 450],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, acceptDownloads: true })
    page.setDefaultTimeout(5500)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (request) => requests.push(request.url().split(':')[0]))
    const snap = async (key) => {
      if (width === 1280 || width === 360)
        await page.screenshot({
          path: join(dest, key + '-' + width + '.png'),
          fullPage: key !== 'app',
        })
    }
    const click = (sel) => page.locator(sel).first().click()
    const nav = (name) => click('[data-view=' + name + ']')
    const expand = async () => {
      await click('.launch')
      assert(await page.locator('#active').isVisible())
    }
    const close = () => page.keyboard.press('Escape')
    const checkViewport = async (name) => {
      const spill = await page.evaluate(() =>
        Math.max(
          ...[document.documentElement, ...document.querySelectorAll('dialog[open]')].map(
            (n) => n.scrollWidth - n.clientWidth
          )
        )
      )
      assert(spill <= 1, width + ' ' + name + ' overflow ' + spill)
    }
    const audit = async (name) => {
      await checkViewport(name)
      if (width !== 1280 && width !== 360) return
      const violations = await page.evaluate(async () => {
        const findings = await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
        })
        return findings.violations.map((v) => [
          v.id,
          v.nodes.length,
          v.nodes[0].target,
          v.nodes[0].failureSummary.slice(0, 220),
        ])
      })
      assert.deepEqual(violations, [], width + ' ' + name + ' ' + JSON.stringify(violations))
      report.accessibility[name] = (report.accessibility[name] || 0) + 1
    }
    await page.setContent(html)
    await page.evaluate(() => document.fonts.ready)
    if (width === 1280 || width === 360) await page.addScriptTag({ content: axe.source })
    assert.equal(await page.textContent('#title'), '출장비 환급')
    await snap('compare')
    await audit('compare')
    assert.match(await page.textContent('#insight'), /14,000원.+10,000원/)
    await click('#less')
    assert.match(await page.textContent('#insight'), /같습니다/)
    await click('#more')
    await expand()
    await snap('app')
    await audit('live')
    await page.locator('#live input[type=number]').fill('9500')
    await click('#live .pg-actions button')
    assert.match(await page.textContent('#live .pg-table tbody'), /23,500/)
    await click('#live .pg-back')
    assert.match(await page.textContent('#live .pg-table tbody'), /14,000/)
    await close()
    assert.equal(
      await page.evaluate(() => document.activeElement.classList.contains('launch')),
      true
    )
    await click('#choose')
    await audit('search')
    await page.locator('#query').fill('no-such-entry-88')
    assert.equal(await page.locator('.found-row').count(), 0)
    await page.locator('#query').fill('T092')
    await page.keyboard.press('Enter')
    assert.match(await page.textContent('#split'), /T092/)
    await checkViewport('long')
    await click('#series button:nth-child(2)')
    await checkViewport('supplementary')
    await click('#series button:first-child')
    const screen = { width, height }
    if ([360, 390, 1280].includes(width)) {
      screen.reference = await page.evaluate((forms) => {
        const get = (s) => document.querySelector(s)
        const check = (ok, what) => {
          if (!ok) throw Error(get('#split').textContent + ' · ' + what)
        }
        const put = (e, value) => {
          if (e.type === 'checkbox') e.checked = value
          else e.value = String(value)
          e.dispatchEvent(new Event('input', { bubbles: true }))
        }
        const values = () =>
          Array.from(document.querySelectorAll('#live input'), (e) =>
            e.type === 'checkbox' ? e.checked : e.value
          )
        const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
        const capture = () =>
          get('#live .pg-table')
            ? [...document.querySelectorAll('#live .pg-table tbody tr')]
                .filter((row) => !row.querySelector('.pg-blank'))
                .map((row) => [...row.cells].map((td) => td.textContent))
            : get('#live .pg-value')
              ? get('#live .pg-value output').value
              : [...document.querySelectorAll('#live .pg-list div.pg-cell')].map(
                  (cell) => cell.textContent
                )
        const fmt = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 })
        function display(y) {
          return Array.isArray(y)
            ? y.map(display)
            : typeof y === 'number'
              ? fmt.format(y)
              : y === true
                ? '예'
                : y === false
                  ? '아니요'
                  : String(y)
        }
        const sorted = (y) => (Array.isArray(y) ? y.map((row) => JSON.stringify(row)).sort() : y)
        const seen = new Set()
        const { pairs } = JSON.parse(get('#corpus').textContent)
        const tally = { apps: 0, submissions: 0, undo: 0, supplementary: 0 }
        for (let i = 0; i < pairs.length; i++) {
          const id = get('#split').textContent.split(' / ').at(-1).trim()
          const pair = pairs.find((x) => x.id === id)
          check(!seen.has(id) && pair, 'lookup')
          seen.add(id)
          check(document.documentElement.scrollWidth <= innerWidth + 1, 'overflow of reader')
          get('#series button:nth-child(2)').click()
          get('#entries button:last-child').click()
          check(
            get('#step-count').textContent.startsWith(pair.logs[1].rows.length + ' /'),
            'second history'
          )
          tally.supplementary++
          get('#series button:first-child').click()
          for (const side of [0, 1]) {
            get('.side' + side + ' .launch').click()
            const dialog = get('#active')
            check(
              dialog.open && dialog.scrollWidth <= dialog.clientWidth + 1,
              'overflow of app ' + side
            )
            get('#live .pg-back:nth-of-type(2)').click()
            const controls = [...document.querySelectorAll('#live input')]
            check(controls.length === pair.fields.length, 'controls')
            for (const [index, row] of pair.logs[0].rows.entries()) {
              controls.forEach((control, k) => put(control, row[k]))
              const before = values()
              const old = capture()
              const submit = get('#live .pg-actions button')
              check(!submit.disabled, 'submit ' + index)
              submit.click()
              check(get('#live .pg-error').hidden, 'first submit')
              const want = forms[id][side].values[index]
              check(
                eq(sorted(capture()), sorted(display(want))),
                'value ' + index + ' ' + JSON.stringify([want, capture()])
              )
              const undo = get('#live .pg-back')
              check(!undo.disabled, 'disabled undo')
              undo.click()
              check(eq(old, capture()) && eq(before, values()), 'undo')
              submit.click()
              check(eq(sorted(capture()), sorted(display(want))), 'resubmit')
              tally.undo++
              tally.submissions++
            }
            tally.apps++
            get('#active .close').click()
          }
          get('#next').click()
        }
        return tally
      }, fixtures)
    }
    await nav('original')
    await audit('original')
    assert(await page.locator('#raw-follow').isHidden())
    await page.locator('#raw-toggle').press('Enter')
    await audit('example')
    await snap('example')
    assert.match(await page.textContent('#raw-live'), /호미/)
    await page.locator('#raw-live input[data-variable=갈_곳]').fill('집')
    await click('#raw-live .pg-actions button:nth-child(2)')
    assert.doesNotMatch(await page.textContent('#raw-live tbody'), /물뿌리개/)
    await click('#raw-live .pg-back')
    assert.match(await page.textContent('#raw-live tbody'), /물뿌리개/)
    await click('#raw-lineage summary')
    await click('#raw-link')
    assert.match(await page.textContent('#split'), /T\d+/)
    await nav('original')
    screen.originals = await page.evaluate((states) => {
      const get = (s) => document.querySelector(s)
      const live = (s) => get('#raw-live ' + s)
      const { originals } = JSON.parse(get('#corpus').textContent)
      const fmt = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 })
      const display = (v) =>
        Array.isArray(v) ? v.map(display) : typeof v === 'number' ? fmt.format(v) : String(v)
      const rows = () =>
        [...document.querySelectorAll('#raw-live tbody tr')]
          .filter((r) => !r.querySelector('.pg-blank'))
          .map((r) => [...r.cells].map((c) => c.textContent))
      const capture = (app) => {
        if (app.id === 'c07')
          return [...document.querySelectorAll('#raw-live .pg-list div.pg-cell')].map(
            (n) => n.textContent
          )
        if (app.headers.length === 1)
          return [...document.querySelectorAll('#raw-live .pg-value output')].at(-1).value
        return rows()
      }
      const tally = { apps: 0, submissions: 0, undo: 0 }
      for (const app of originals) {
        const check = (ok, msg) => {
          if (!ok) throw Error(app.id + ' ' + msg)
        }
        const equal = (x, y) => JSON.stringify(x) === JSON.stringify(y)
        const picker = get('#raw-pick')
        picker.value = app.id
        picker.dispatchEvent(new Event('change', { bubbles: true }))
        check(get('#raw-follow').hidden && get('#raw-work').hidden, 'premature reveal')
        check(get('#raw-text').textContent === app.text, 'first turn')
        get('#raw-toggle').click()
        check(!get('#raw-work').hidden && get('#raw-wish').textContent === app.wish, 'wish')
        check((get('#raw-kind').textContent === '수동 대안') === !!app.manual, 'manual status')
        check(equal(capture(app), display(states[app.id][app.example - 1].value)), 'initial value')
        get('#raw-code summary').click()
        check(document.documentElement.scrollWidth <= innerWidth + 1, 'overflow')
        live('.pg-back:nth-of-type(2)').click()
        const controls = [...document.querySelectorAll('#raw-live input')]
        check(controls.length === app.names.length, 'inputs')
        for (const [i, row] of app.events.entries()) {
          const expected = states[app.id][i]
          controls.forEach((c, j) => {
            if (c.type === 'checkbox') c.checked = row[j]
            else c.value = String(row[j])
            c.dispatchEvent(new Event('input', { bubbles: true }))
          })
          const before = capture(app)
          const submit = live('.pg-actions button')
          check(!submit.disabled, 'disabled')
          submit.click()
          check(live('.pg-error').hidden, 'error')
          check(equal(capture(app), display(expected.value)), 'value ' + i)
          if ('warning' in expected)
            check(!live('.pg-alert').hidden === expected.warning, 'warning')
          if (expected.links) check(equal(rows(), display(expected.links)), 'links')
          live('.pg-back').click()
          check(equal(capture(app), before), 'undo')
          submit.click()
          check(equal(capture(app), display(expected.value)), 'resubmit')
          tally.submissions++
          tally.undo++
        }
        tally.apps++
      }
      return tally
    }, firstStates)
    assert.deepEqual(screen.originals, { apps: 16, submissions: 77, undo: 77 })
    await nav('listen')
    await click('#choose')
    await page.locator('#query').fill('D05')
    await page.keyboard.press('Enter')
    await audit('transcript')
    await snap('transcript')
    const range = page.locator('#timeline')
    await range.focus()
    await page.keyboard.press('Home')
    assert.equal(await range.inputValue(), '0')
    await click('#speech-mode button:nth-child(2)')
    await audit('repair')
    await snap('repair')
    const number = page.locator('#draft input[type=number]')
    await number.fill('7450')
    for (const n of [2, 3, 4]) {
      await click('.repair-nav button:nth-child(' + n + ')')
      assert.equal(await number.inputValue(), '7450')
      assert.equal(await page.locator('#draft .pg-actions').count(), n === 4 ? 1 : 0)
    }
    await click('#draft .pg-actions button')
    assert.match(await page.textContent('#draft .pg-table tbody'), /7,450/)
    await click('#draft .pg-back')
    assert.equal(await page.locator('#draft .pg-blank').count(), 1)
    await nav('review')
    await audit('review')
    await snap('review')
    await page.locator('#memo').fill('<strong>local</strong>')
    assert(await page.locator('[data-judgement=pass]').isDisabled())
    await click('#reveal')
    await audit('answer')
    await click('[data-judgement=pass]')
    await click('#later')
    await click('#reveal')
    await click('[data-judgement=revise]')
    const [download] = await Promise.all([page.waitForEvent('download'), click('#download')])
    const data = readFileSync(await download.path())
    await page.locator('#load-file').setInputFiles({
      name: 'wrong.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"version":"wrong"}'),
    })
    await page.getByText('현재 검수본은 유지됩니다.', { exact: false }).waitFor()
    assert.match(await page.textContent('#progress'), /^2 /)
    await page.setContent(html)
    await nav('review')
    await page
      .locator('#load-file')
      .setInputFiles({ name: 'valid.json', mimeType: 'application/json', buffer: data })
    await page.getByText('검수본을 불러왔습니다.').waitFor()
    await click('#grid button')
    assert.equal(await page.locator('#memo').inputValue(), '<strong>local</strong>')
    assert.match(await page.textContent('#progress'), /^2 /)
    // All 60 reviews resolve to a working reference, without importing source.
    screen.review = await page.evaluate(() => {
      const counts = { items: 0, apps: 0 }
      for (const option of document.querySelectorAll('#grid button')) {
        option.click()
        if (document.querySelector('#answer').hidden) document.querySelector('#reveal').click()
        if (document.documentElement.scrollWidth > innerWidth + 1) throw Error('review overflow')
        for (const b of document.querySelectorAll('#answer .launch')) {
          b.click()
          if (!document.querySelector('#active').open) throw Error('missing review app')
          document.querySelector('#active .close').click()
          counts.apps++
        }
        counts.items++
      }
      return counts
    })
    assert.deepEqual(screen.review, { items: 60, apps: 69 })
    if (width === 1280 || width === 360) await page.addScriptTag({ content: axe.source })
    await nav('results')
    await audit('results')
    await snap('results')
    await click('#about')
    await audit('about')
    await close()
    report.viewports.push(screen)
    await page.close()
    console.log(screen)
  }
} finally {
  await browser.close()
}
assert.deepEqual(errors, [])
assert.deepEqual(requests, [])
save(dest, 'screen-report.json', JSON.stringify({ ...report, errors, requests }, null, 2) + '\n')
