import { chromium } from 'playwright'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import axe from 'axe-core'
import { createApp } from '../server.js'

// Gate packets in the test, avoiding races with slow machines or background tabs.
const calls = []
const prepared = []
let gate
const worker = {
  async prepare(text) {
    prepared.push(text)
    return true
  },
  async *generate({ text, previous, signal, reuse }) {
    calls.push({ text, previous, signal, reuse })
    if (text === 'Try typing into a draft') {
      const source = 'app Seed\ntext crop = ""'
      yield { type: 'program', source }
      await gate.promise
      yield { type: 'program', source: source + '\nshow Total = len(crop)' }
      return
    }
    if (text.startsWith('Enter sap')) {
      if (gate) await gate.promise
      yield { type: 'program', source: 'app Bottle\nnum sap = 3' }
      yield { type: 'program', source: 'app Bottle\nnum sap = 3\nshow Syrup = sap / 2' }
      return
    }
    const first = 'app Tree\nnum sap = 9\nbutton Tap => sap -= 2'
    yield { type: 'program', source: first }
    if (gate) await gate.promise
    if (text === 'break pipe') throw new Error('Private worker detail')
    yield { type: 'program', source: first + '\nshow Half = sap / 2' }
  },
}
const server = createApp({ worker, ai: false }).listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const temp = await mkdtemp(join(tmpdir(), 'genlet-program-'))
const errors = []
let browser
function watch(page) {
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(20000)
  return page
}
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = watch(await browser.newPage())
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        window.rec = this
        this.onstart()
      }
      stop() {
        this.onend()
      }
      abort() {}
      push(...rows) {
        this.onresult({
          results: rows.map(([transcript, isFinal]) =>
            Object.assign([{ transcript }], { isFinal })
          ),
        })
      }
    }
  })
  await page.goto(url)
  await page.waitForSelector('#worker-note')
  const enter = async (text) => {
    await page.fill('#text', text)
    await page.press('#text', 'Enter')
  }
  const tap = (label) =>
    page.locator('#surface .pg-actions').getByRole('button', { name: label, exact: true }).click()
  const field = (name) => page.locator('#surface').getByLabel(name, { exact: true })
  const result = () => page.locator('#surface .pg-value output').first().textContent()
  assert.equal(await page.textContent('#route'), '목적에서 설계')
  assert.equal(await field('목표 원').inputValue(), '450000')
  assert.equal(await field('남은 일수').inputValue(), '90')
  assert.equal(await page.locator('#surface .pg-example:visible').count(), 1)
  await field('금액 원').fill('5000')
  await tap('저축')
  assert.equal(await result(), '5,000')
  assert.equal(await page.locator('#surface .pg-example:visible').count(), 0)
  await page.click('#follow')
  assert.match(await page.textContent('dialog[open]'), /금액 원 1,000 \(예시\)/)
  await page.keyboard.press('Escape')
  // Work done on a changing transcript is live. Cancel restores the old app.
  await page.click('#mic')
  await page.evaluate(() => rec.push(['I want to save 1500 dollars', false]))
  await field('Amount dollars').fill('42')
  await tap('Deposit')
  await field('Amount dollars').focus()
  await page.evaluate(() => rec.push(['I want to save 1500 dollars for a trip', false]))
  assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Amount dollars')
  assert.equal(await result(), '42')
  await page.keyboard.press('Escape')
  assert.equal(await result(), '5,000')
  await page.click('#mic')
  await page.evaluate(() => rec.push(['I want to save 1500 dollars', false]))
  await field('Amount dollars').fill('21')
  await tap('Deposit')
  await page.evaluate(() => rec.push(['I want to save 1700 dollars for a trip', true]))
  assert.equal(await field('Target dollars').inputValue(), '1700')
  assert.equal(await result(), '21')
  assert.equal(calls.length, 0)
  await page.click('#other')
  await page.getByRole('button', { name: '유리 공방' }).click()
  await tap('성형')
  assert.equal(await field('유리').inputValue(), '21')
  await enter('회수 버튼을 누르면 유리가 2 늘어')
  await tap('회수')
  assert.equal(await field('유리').inputValue(), '23')
  await page.fill('#text', '보너스 버튼을 누르면 유리가 5 늘어')
  await tap('보너스')
  assert.equal(await field('유리').inputValue(), '28')
  await page.keyboard.press('Escape')
  assert.equal(await field('유리').inputValue(), '23')
  await page.fill('#text', '회수 버튼을 누르면 유리가 8 늘어')
  await page.press('#text', 'Enter')
  await tap('회수')
  assert.equal(await field('유리').inputValue(), '31')
  await enter('회수 버튼을 누르면 유리가 2 늘어')
  assert.equal(await field('유리').inputValue(), '31')

  await page.check('#continuous')
  await page.selectOption('#speech-language', 'ko-KR')
  await page.click('#mic')
  assert.equal(await page.evaluate(() => rec.lang), 'ko-KR')
  assert.ok(await page.isDisabled('#speech-language'))
  await page.evaluate(() =>
    rec.push(['종자 16으로 시작하고 심기 버튼을 누르면 종자가 3 줄어', true])
  )
  await tap('심기')
  assert.equal(await field('종자').inputValue(), '13')
  assert.ok(await page.isDisabled('#continuous'))
  await page.evaluate(() =>
    rec.push(
      ['종자 16으로 시작하고 심기 버튼을 누르면 종자가 3 줄어', true],
      ['종자가 5 미만이면 보충 표시', true]
    )
  )
  await page.click('#mic')
  assert.equal(await field('종자').inputValue(), '13')
  assert.ok(!(await page.isDisabled('#continuous')))
  assert.ok(!(await page.isDisabled('#speech-language')))
  assert.ok(!(await page.isVisible('#surface .pg-alert')))
  for (let i = 0; i < 3; i++) await tap('심기')
  assert.equal(await page.textContent('#surface .pg-alert'), '보충')
  await page.click('#surface .pg-back:first-of-type')
  assert.equal(await field('종자').inputValue(), '7')
  assert.ok(!(await page.isVisible('#surface .pg-alert')))
  const demonstration = '도약 버튼을 누르면 가로와 세로가 2와 3 다음 3과 5 다음 5와 8 다음 8과 13'
  await page.fill('#text', demonstration)
  assert.equal(await field('가로').inputValue(), '2')
  assert.equal(await page.locator('#surface .pg-actions button').count(), 0)
  await page.press('#text', 'Enter')
  assert.match(await page.textContent('#message'), /5묶음/)
  await enter(demonstration + ' 다음 13과 21로 바뀌어')
  await field('가로').fill('7')
  await field('세로').fill('19')
  await tap('도약')
  assert.equal(await field('세로').inputValue(), '26')
  await enter('가로 가로 세로 세로에 반지름 3인 빨간 원을 그려.')
  await tap('도약')
  assert.equal(await field('가로').inputValue(), '26')
  assert.equal(await page.getAttribute('#surface .program svg circle[r="3"]', 'cy'), '45')
  const ambiguous = '오르기 버튼을 누르면 씨앗과 줄기가 1 1 다음 2 2 다음 3 3 다음 4 4 다음 5 5'
  await enter(ambiguous)
  assert.match(await page.textContent('#message'), /씨앗 1, 줄기 0/)
  assert.equal(await page.textContent('#surface [aria-label="줄기"]'), '0')
  assert.ok(!(await page.isVisible('#tip')))
  await enter('일과과의')
  assert.match(await page.textContent('#message'), /씨앗 1, 줄기 0/)
  await page.getByRole('button', { name: '질문 취소' }).click()
  assert.equal(await field('세로').inputValue(), '45')
  await enter(ambiguous)
  assert.equal(await page.locator('#surface .pg-actions button').count(), 0)
  await page.uncheck('#continuous')
  await page.click('#mic')
  await page.evaluate(() => rec.push(['이와 일', true]))
  await field('줄기').fill('8')
  await tap('오르기')
  assert.equal(await field('씨앗').inputValue(), '2')
  assert.equal(await field('줄기').inputValue(), '9')
  await enter(ambiguous)
  await enter('1과 2')
  // The same declarations retain live values even as the learned rule changes.
  assert.equal(await field('씨앗').inputValue(), '2')
  assert.equal(await field('줄기').inputValue(), '9')
  await field('씨앗').fill('1')
  await field('줄기').fill('8')
  await tap('오르기')
  assert.equal(await field('씨앗').inputValue(), '9')
  assert.equal(await field('줄기').inputValue(), '2')
  await page.check('#continuous')
  assert.equal(calls.length, 0)

  gate = Promise.withResolvers()
  await enter('Etch the daily tree sap into a half ration')
  await tap('Tap')
  assert.ok(await page.isVisible('#generation-elapsed'))
  assert.equal(await field('sap').inputValue(), '7')
  gate.resolve()
  await page.waitForFunction(() => document.querySelector('#route').textContent === 'AI 생성')
  assert.ok(!(await page.isVisible('#generation-elapsed')))
  assert.equal(await result(), '3.5')
  assert.deepEqual(calls[0].previous, [])
  gate = null
  await page.getByRole('button', { name: '예시로 가르치기' }).click()
  for (let i = 0; i < 4; i++) await tap('가속')
  assert.equal(await field('세기').inputValue(), '31')
  await enter('Etch the daily tree sap into a half ration')
  assert.equal(await result(), '3.5')
  assert.equal(calls.length, 1)
  assert.match(await page.textContent('#route'), /다시 열기/)
  await page.check('#context')
  await page.fill('#text', 'Extend this project please')
  await page.click('#ai')
  await page.waitForFunction(() => document.querySelector('#route').textContent === 'AI 생성')
  assert.equal(calls.length, 2)
  assert.equal(calls[1].previous[0].type, 'program')
  assert.ok(calls[1].previous[0].source.includes('num sap = 9'))
  assert.ok(!calls[1].previous[0].source.includes('sap = 7'))
  await page.getByRole('button', { name: '빛의 패턴' }).click()
  const center = page.locator('#surface .pg-grid button').nth(21)
  await center.click()
  assert.equal(await result(), '5')
  gate = Promise.withResolvers()
  await enter('break pipe')
  await tap('Tap')
  gate.resolve()
  await page.waitForFunction(() =>
    document.querySelector('#message').textContent.includes('이전 화면')
  )
  assert.equal(await result(), '5')
  await page.getByRole('button', { name: '미완성 초안 검토' }).click()
  assert.match(await page.getByLabel('실행 규칙').inputValue(), /^app Tree/)
  await page.click('#close')
  assert.equal(await result(), '5')
  gate = Promise.withResolvers()
  await enter('Another long draft')
  await page.waitForSelector('#surface input[aria-label="sap"]')
  await page.click('#ai')
  gate.resolve()
  await page.waitForSelector('#surface .pg-grid button')
  assert.equal(await result(), '5')
  assert.ok(!(await page.isVisible('#surface input[aria-label="sap"]')))
  gate = Promise.withResolvers()
  const incoming = 'Enter sap and automatically show how much syrup it makes.'
  await page.fill('#text', incoming)
  await page.getByLabel('sap 미리 입력').fill('31628')
  await page.press('#text', 'Enter')
  assert.equal(await page.getByLabel('sap 미리 입력').inputValue(), '31628')
  gate.resolve()
  await page.waitForFunction(() => document.querySelector('#route').textContent === 'AI 생성')
  assert.equal(await field('sap').inputValue(), '31628')
  assert.equal(await result(), '15,814')
  assert.equal(await page.isVisible('#early'), false)
  assert.equal(calls.at(-1).text, incoming)
  assert.deepEqual(calls.at(-1).previous, [])
  assert.ok(!JSON.stringify(calls).includes('31628'))

  await page.getByRole('button', { name: '빛의 패턴' }).click()
  await page.click('#edit-rule')
  const source = page.getByLabel('실행 규칙')
  await source.fill('app Bad\nshow X = fetch("x")')
  assert.ok(await page.getByRole('button', { name: '앱에 적용' }).isDisabled())
  assert.equal(await page.locator('.source-view .pg-grid button').count(), 45)
  await page.getByRole('button', { name: '그리기 예시' }).click()
  await page.locator('.source-view .pg-canvas').click()
  assert.equal(await page.locator('.source-view circle').count(), 1)
  await page.getByRole('button', { name: '앱에 적용' }).click()
  assert.equal(await result(), '0')
  await page.click('#surface .pg-canvas')
  assert.equal(await page.locator('#surface circle').count(), 1)
  assert.equal(await result(), '1')

  await page.evaluate(axe.source)
  const audit = async (selector) => {
    const violations = await page.evaluate(async (selector) => {
      const result = await window.axe.run(document.querySelector(selector), {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
      return result.violations.map((v) => [
        v.id,
        v.nodes.slice(0, 2).map((n) => [n.target, n.failureSummary]),
      ])
    }, selector)
    assert.deepEqual(violations, [])
  }
  await audit('#editor')
  await page.click('#edit-rule')
  await audit('dialog')
  await page.click('#close')
  const priorCount = calls.length
  await page.getByRole('button', { name: '거울 실험' }).click()
  const circles = page.locator('#surface .pg-drawing circle')
  assert.deepEqual(await circles.evaluateAll((a) => a.map((v) => v.getAttribute('cx'))), [
    '27',
    '73',
  ])
  const canvas = page.locator('#surface .pg-drawing')
  const bounds = await canvas.boundingBox()
  await canvas.click({ position: { x: bounds.width * 0.19, y: bounds.height * 0.67 } })
  assert.deepEqual(await circles.evaluateAll((a) => a.map((v) => v.getAttribute('cx'))), [
    '19',
    '81',
  ])
  await page.click('#follow')
  assert.deepEqual(await circles.evaluateAll((a) => a.map((v) => v.getAttribute('cy'))), [
    '67',
    '67',
    '33',
  ])
  assert.equal(calls.length, priorCount)
  assert.deepEqual(prepared, [])
  assert.ok(!(await page.isChecked('#prefill')))
  await page.uncheck('#continuous')
  await page.check('#prefill')
  await page.selectOption('#speech-language', 'en-US')
  await page.click('#mic')
  assert.equal(await page.evaluate(() => rec.lang), 'en-US')
  const ready = page.waitForResponse((res) => res.url().endsWith('/prepare'))
  const phrase = 'for my weekly cycling practice'
  await page.evaluate((s) => {
    rec.push([s + ' in summer', false])
    rec.push([s + ' show the distance', false])
    rec.push([s + ' show the distance remaining', false])
  }, phrase)
  assert.equal((await ready).status(), 204)
  await page.evaluate((s) => rec.push([s + ' show an altitude map', true]), phrase)
  await page.waitForFunction(() => document.querySelector('#route').textContent === 'AI 생성')
  assert.deepEqual(prepared, [phrase])
  assert.equal(calls.at(-1).reuse, true)
  assert.equal(calls.at(-1).text, phrase + ' show an altitude map')
  await page.uncheck('#prefill')
  const sent = calls.length
  await enter(phrase + ' show progress over time')
  assert.equal(await page.textContent('#route'), '목적에서 설계')
  await field('Reading').fill('11')
  await tap('Record')
  assert.equal(await result(), '11')
  assert.equal(calls.length, sent)
  await enter('Make a fresh new idea for my garden')
  await page.waitForFunction(() => document.querySelector('#route').textContent === 'AI 생성')
  assert.equal(calls.at(-1).reuse, false)
  assert.deepEqual(prepared, [phrase])
  gate = Promise.withResolvers()
  await enter('Try typing into a draft')
  await field('crop').fill('blue tree')
  await field('crop').evaluate((box) => box.setSelectionRange(0, 4))
  gate.resolve()
  await page.waitForFunction(() => document.querySelector('#route').textContent === 'AI 생성')
  assert.deepEqual(
    await field('crop').evaluate((b) => [
      document.activeElement === b,
      b.selectionStart,
      b.selectionEnd,
    ]),
    [true, 0, 4]
  )
  await page.keyboard.insertText('green')
  assert.equal(await field('crop').inputValue(), 'green tree')
  assert.equal(await result(), '10')
  // A well-formed app still cannot replace the previous surface when the
  // generated math drops an explicit monetary constraint.
  gate = null
  await page.fill('#text', '39만 원 안에 할 수 있는 목공 작업량이 궁금해')
  await page.click('#ai')
  await page.waitForFunction(() => document.querySelector('#message').textContent.includes('보류'))
  assert.match(await page.textContent('#message'), /390,000/)
  assert.equal(await field('crop').inputValue(), 'green tree')
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 820 })
    for (const b of await page.locator('[data-idea]').all()) {
      await b.click()
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'Overflow at ' + width + ' ' + (await b.textContent())
      )
    }
  }
  // Verify an exported arbitrary program, both online and in the standalone
  // document. Data typed into the running machine must never be exported.
  for (const offline of [false, true]) {
    const ctx = await browser.newContext({ offline })
    const p = watch(await ctx.newPage())
    const requests = []
    ctx.on('request', (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url())
    })
    const load = async (page, path) => {
      if (process.env.TEST_FILE_URLS) await page.goto(pathToFileURL(path).href)
      else await page.setContent(await readFile(path, 'utf8'))
    }
    if (offline) await load(p, 'dist/index.html')
    else await p.goto(url)
    await p.waitForSelector('.program')
    if (offline) {
      await p.getByRole('button', { name: '공동 주문', exact: true }).click()
      const widget = p.locator('#surface .program')
      for (const [label, value] of [
        ['수량', '9'],
        ['개당 가격 원', '1200'],
        ['배송비 원', '3000'],
        ['인원', '4'],
      ])
        await widget.getByLabel(label, { exact: true }).fill(value)
      const share = widget.locator('.pg-value output').first()
      assert.equal(await share.textContent(), '3,450')
      await widget.getByLabel('인원', { exact: true }).fill('0')
      assert.equal(await share.textContent(), '—')
      await widget.getByLabel('인원', { exact: true }).fill('3')
      assert.equal(await share.textContent(), '4,600')
      assert.deepEqual(requests, [])
    }
    await p.click('#edit-rule')
    const test =
      'app Terrarium\nnum scale = 5\ntext note = ""\nbutton Grow => scale *= 2\nalert scale > 15 => "Fill"\nshow Area = scale * scale\nshow Notice = "<img src=x>"'
    await p.getByLabel('실행 규칙').fill(test)
    await p.getByRole('button', { name: '앱에 적용' }).click()
    await p.fill('#surface [aria-label=note]', 'PRIVATE_VALUE')
    await p.click('#surface .pg-actions button')
    assert.equal(await p.textContent('#surface [aria-label=Area]'), '100')
    assert.ok(await p.isVisible('#surface [aria-label=Area]'))
    await p.click('#code')
    const pending = p.waitForEvent('download')
    await p.getByRole('button', { name: 'HTML 저장' }).click()
    const path = join(temp, 'program-' + Number(offline) + '.html')
    await (await pending).saveAs(path)
    assert.ok(!(await readFile(path, 'utf8')).includes('PRIVATE_VALUE'))
    if (offline) assert.deepEqual(requests, [])
    await ctx.setOffline(true)
    requests.length = 0
    const viewer = watch(await ctx.newPage())
    await load(viewer, path)
    await viewer.waitForSelector('.program .pg-actions')
    assert.equal(await viewer.textContent('[aria-label=Area]'), '25')
    assert.equal(await viewer.locator('img').count(), 0)
    assert.equal(await viewer.inputValue('[aria-label=note]'), '')
    await viewer.click('.pg-actions button')
    await viewer.click('.pg-actions button')
    assert.equal(await viewer.textContent('[aria-label=Area]'), '400')
    assert.ok(await viewer.isVisible('.pg-alert'))
    assert.deepEqual(requests, [])
    await ctx.close()
  }
  assert.deepEqual(errors, [])
  console.log(
    'Verified partial speech, late rules, streamed actions, cache, rollback, drawing, accessibility, resize and offline programs'
  )
} finally {
  gate?.resolve()
  await browser?.close()
  server.close()
  server.closeAllConnections()
  await rm(temp, { recursive: true, force: true })
}
