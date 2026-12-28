// Exercise a sequence of new questions in one offline app, so that a reused
// value from a previous calculator cannot accidentally satisfy this test.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import axe from 'axe-core'
import { compute } from '../research/math/check.js'
import { createQuantityPlanner } from '../public/quantities.js'
import { proposalFor } from '../public/schema.js'

const rows = (await readFile('research/results/math/dmath-typed.jsonl', 'utf8'))
  .trim()
  .split('\n')
  .slice(1)
  .map(JSON.parse)
  .filter((r) => r.group === 'primary')
const planner = createQuantityPlanner()
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const ctx = await browser.newContext({ locale: 'ko-KR', offline: true, reducedMotion: 'reduce' })
  const issues = []
  ctx.on('request', (r) => {
    if (/^https?:/.test(r.url())) issues.push(r.url())
  })
  ctx.on('page', (p) => {
    p.on('pageerror', (e) => issues.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') issues.push(m.text().slice(0, 190))
    })
    p.setDefaultTimeout(6000)
  })
  const page = await ctx.newPage()
  const html = await readFile('dist/index.html', 'utf8')
  assert.match(html, /Copyright \(c\) 2024 Jiwoo Kim/)
  await page.setContent(html)
  const root = page.locator('#surface')
  const ask = async (t) => {
    await page.fill('#text', t)
    await page.press('#text', 'Enter')
  }
  const values = () =>
    root.evaluate((el) => Array.from(el.querySelectorAll('input,select,output'), (x) => x.value))
  const first = root.locator('input').first()
  const choice = root.getByLabel('계산식', { exact: true })
  const firstQ = '사과 24개를 6명이 똑같이 나눠 먹으면 한 명이 몇 개야?'
  const another = '구슬 24개를 8명이 똑같이 나누면 한 명이 몇 개야?'
  await page.click('#other')
  await page.locator('#rules').getByRole('button', { name: '컵 포장', exact: true }).click()
  assert.deepEqual(await values(), ['8', '6', '5', '(A × B) − C', '43'])
  assert.equal(await first.getAttribute('aria-label'), 'A 개씩')
  assert.equal(await root.locator('input').nth(1).getAttribute('aria-label'), 'B 상자')
  await root.getByLabel('B 상자', { exact: true }).fill('7')
  await choice.selectOption({ index: 1 })
  assert.deepEqual(await values(), ['8', '7', '5', 'B × (A − C)', '21'])
  await choice.selectOption({ index: 0 })
  assert.equal((await values()).at(-1), '51')
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 828 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    assert.ok(
      await root.locator('button,input,select').evaluateAll((items) =>
        items.every((el) => {
          const { width, x, right } = el.getBoundingClientRect()
          return !width || (x >= -1 && right <= innerWidth + 1)
        })
      ),
      String(width)
    )
  }
  await page.addScriptTag({ content: axe.source })
  const audit = async () =>
    assert.deepEqual(
      await page.evaluate(async () => {
        const { violations } = await axe.run()
        return violations
          .filter((v) => ['serious', 'critical'].includes(v.impact))
          .map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target)])
      }),
      []
    )
  await audit()
  await page.click('#follow')
  const dialog = page.locator('dialog[open]')
  assert.match(await dialog.innerText(), /A, B, C/)
  await audit()
  await page.keyboard.press('Escape')
  await page.click('#code')
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'HTML 저장', exact: true }).click()
  const exported = await readFile(await (await waiting).path(), 'utf8')
  assert.doesNotMatch(exported, /공방에서|온전한|DMath training data/)
  const copy = await ctx.newPage()
  await copy.setContent(exported)
  await copy.getByLabel('B 상자', { exact: true }).fill('8')
  assert.equal(await copy.getByLabel('결과', { exact: true }).innerText(), '59')
  await copy.close()
  await page.keyboard.press('Escape')

  await ask(firstQ)
  await first.fill('48')
  assert.deepEqual(await values(), ['48', '6', 'A ÷ B', '8'])
  await page.fill('#text', another)
  assert.deepEqual(await values(), ['24', '8', 'A ÷ B', '3'])
  await page.press('#text', 'Escape')
  assert.deepEqual(await values(), ['48', '6', 'A ÷ B', '8'])
  await page.fill('#text', another)
  await first.fill('32')
  // Recognizer revisions are complete replacements. The input occurrences
  // and the revised wording still describe the same live turn.
  await page.fill('#text', another.replace('개야?', '개일까요?'))
  await page.press('#text', 'Enter')
  assert.deepEqual(await values(), ['32', '8', 'A ÷ B', '4'])
  await page.click('#history')
  await page.locator('dialog[open] .history-item').filter({ hasText: firstQ }).click()
  assert.deepEqual(await values(), ['48', '6', 'A ÷ B', '8'])
  await ask('동전 24개를 6명이 똑같이 나눠 먹으면 한 명이 몇 개야?')
  assert.deepEqual(await values(), ['24', '6', 'A ÷ B', '4'])
  await root.locator('input').nth(1).fill('0')
  assert.equal((await values()).at(-1), '—')
  await choice.selectOption({ index: 1 })
  assert.equal((await values()).at(-1), '24')

  await ask('지금 이곳의 와이파이 비밀번호가 뭐지?')
  assert.equal(await page.locator('#route').textContent(), '이전 질문의 결과')
  assert.ok(await page.locator('#message').isVisible())

  // Send only the prompts. The independent reference runs in Node after
  // the page has returned its actual fields, first result and live edits.
  const checks = []
  for (let index = 0; index < rows.length; index += 12) {
    const requests = rows.slice(index, index + 12).map((r) => r.request)
    checks.push(
      ...(await page.evaluate((queries) => {
        const question = document.getElementById('text')
        const screen = document.getElementById('surface')
        return queries.map((query) => {
          question.value = query
          question.dispatchEvent(new Event('input', { bubbles: true }))
          question.form.requestSubmit()
          const output = screen.querySelector('output[aria-label="결과"]')
          const choice = screen.querySelector('select[aria-label="계산식"]')
          if (!output || !choice || !document.getElementById('message').hidden) return null
          const list = [...screen.querySelectorAll('input[type=number]')]
          const initial = list.map((f) => f.valueAsNumber)
          const answers = [output.value]
          for (let k = 0; k < list.length; k++) {
            list[k].valueAsNumber += 11 + 3 * k
            list[k].dispatchEvent(new Event('input', { bubbles: true }))
            answers.push(output.value)
          }
          return { initial, answers }
        })
      }, requests))
    )
  }
  assert.equal(checks.length, 254)
  let active = 0,
    ok = 0,
    changes = 0
  const failures = []
  for (const [i, r] of rows.entries()) {
    const supported = proposalFor(planner.planner(r.request))?.isolated === true
    const observed = checks[i]
    if (!!observed !== supported) {
      failures.push([r.id, 'routing', !!observed, supported])
      continue
    }
    if (!observed) continue
    active++
    if (JSON.stringify(observed.initial) !== JSON.stringify(r.values)) {
      failures.push([r.id, 'values', observed.initial, r.values])
      continue
    }
    if (r.check.rank !== 1) continue
    const modified = r.values.slice()
    let good = true
    for (const [k, answer] of observed.answers.entries()) {
      if (k) modified[k - 1] += 11 + 3 * (k - 1)
      const expected = compute(r.program, modified)
      if (!Number.isFinite(expected)) continue
      const shown = Number(String(answer).replaceAll(',', ''))
      if (!(Math.abs(shown - expected) <= 1e-8 * Math.max(1, Math.abs(expected)))) {
        failures.push([r.id, k, shown, expected])
        good = false
        break
      }
      if (k) changes++
    }
    if (good) ok++
  }
  assert.deepEqual(issues, [])
  assert.deepEqual(failures.slice(0, 12), [])
  assert.equal(active, 254)
  assert.equal(ok, 199)
  console.log(
    'Integrated arithmetic · ' +
      active +
      '/254 opened · reproduced all ' +
      ok +
      ' first-choice successes · ' +
      changes +
      ' additional UI edits'
  )
} finally {
  await browser.close()
}
