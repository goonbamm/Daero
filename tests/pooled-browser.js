// Offline integration test. Does not time human edits or run a model.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import axe from 'axe-core'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const ctx = await browser.newContext({
    offline: true,
    locale: 'ko-KR',
    viewport: { width: 390, height: 850 },
    reducedMotion: 'reduce',
  })
  const page = await ctx.newPage()
  const errors = []
  ctx.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(6000)
  await page.setContent(await readFile('dist/index.html', 'utf8'))
  const root = page.locator('#surface')
  const action = (s) => root.getByRole('button', { name: s, exact: true })
  const set = (s, v) => root.getByLabel(s, { exact: true }).fill(String(v))
  const rows = () =>
    root
      .locator('tbody tr')
      .evaluateAll((list) => list.map((r) => [...r.cells].map((c) => c.textContent)))
  const ask = async (q) => {
    await page.fill('#text', q)
    await page.press('#text', 'Enter')
  }
  async function layout() {
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 850 })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      assert.ok(
        await root.locator('input,button').evaluateAll((fields) =>
          fields.every((field) => {
            const r = field.getBoundingClientRect()
            return !r.width || (r.x >= -1 && r.right <= innerWidth + 1)
          })
        )
      )
    }
  }
  await page.click('#other')
  await page.locator('#rules').getByRole('button', { name: '접시 불량률' }).click()
  const write = async (name, n, k) => {
    await set('공방', name)
    await set('구운 접시 수', n)
    await set('금이 간 수', k)
  }
  await write('서녘공방', 1, 2)
  assert.ok(await action('추가').isDisabled())
  for (const r of [
    ['서녘공방', 2, 2],
    ['이른공방', 10, 3],
    ['서녘공방', 18, 0],
  ]) {
    await write(...r)
    await action('추가').click()
  }
  const a = ['서녘공방', '20', '2', '10'],
    b = ['이른공방', '10', '3', '30']
  assert.deepEqual(await rows(), [a, b])
  await layout()
  await page.click('#follow')
  assert.doesNotMatch(await page.locator('dialog').innerText(), /서녘공방|이른공방/)
  await page.getByRole('button', { name: '기록별 비율의 평균을 보여 줘' }).click()
  assert.deepEqual(await rows(), [b, ['서녘공방', '20', '2', '50']])
  await ask('전부 합쳐서 다시 계산해 줘')
  assert.deepEqual(await rows(), [a, b])
  await root.locator('.pg-cell').last().click()
  assert.deepEqual(await rows(), [b, ['서녘공방', '2', '2', '100']])
  await action('실행 취소').click()
  assert.deepEqual(await rows(), [a, b])
  await page.addScriptTag({ content: axe.source })
  assert.deepEqual(
    await page.evaluate(async () => {
      const results = await axe.run(document.querySelector('#surface'))
      return results.violations
        .filter((v) => ['serious', 'critical'].includes(v.impact))
        .map((v) => v.id)
    }),
    []
  )
  await page.click('#code')
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'HTML 저장' }).click()
  const copy = await ctx.newPage()
  copy.on('pageerror', (e) => errors.push(e.message))
  const saved = await readFile(await (await waiting).path(), 'utf8')
  assert.doesNotMatch(saved, /서녘공방|이른공방/)
  await copy.setContent(saved)
  await copy.getByLabel('공방', { exact: true }).fill('하늘')
  await copy.getByLabel('구운 접시 수', { exact: true }).fill('8')
  await copy.getByLabel('금이 간 수', { exact: true }).fill('4')
  await copy.getByRole('button', { name: '추가', exact: true }).click()
  assert.equal(await copy.locator('tbody tr').count(), 1)
  assert.equal(await copy.locator('tbody tr td').last().textContent(), '50')
  await copy.close()
  await page.keyboard.press('Escape')
  await page.locator('#rules').getByRole('button', { name: '인쇄 수량' }).click()
  const result = root.getByLabel('총량 장', { exact: true })
  assert.equal(await result.textContent(), '350')
  await set('작업 시간 분', 0)
  assert.equal(await result.textContent(), '280')
  await set('기준 시간 분', 0)
  assert.equal(await result.textContent(), '—')
  await layout()
  await ask('한 시간에 21라프를 그리면 30분 동안 몇 라프?')
  const open = root.getByLabel('총량 라프', { exact: true })
  assert.equal(await open.textContent(), '10.5')
  await set('기준 수량 라프', 18)
  assert.equal(await open.textContent(), '9')
  await page.locator('#rules').getByRole('button', { name: '온실 습도' }).click()
  for (const [name, value] of [
    ['봄', 45],
    ['봄', 49],
    ['여름', 81],
    ['가을', 62],
    ['가을', 62],
  ]) {
    await set('온실', name)
    await set('습도', value)
    await action('추가').click()
  }
  const tied = ['가을', '2', '62', '62', '0'],
    spread = ['봄', '2', '45', '49', '4']
  assert.deepEqual(await rows(), [tied, spread])
  await layout()
  await ask('내림차순으로 바꿔 줘')
  assert.deepEqual(await rows(), [spread, tied])
  await set('최소 기록수', 1)
  assert.equal((await rows()).length, 3)
  await ask('측정반마다 염도의 최저와 최고, 평균을 비교하고 싶어')
  for (const [name, value] of [
    ['강', 4],
    ['강', 10],
    ['바다', 8],
  ]) {
    await set('측정반', name)
    await set('염도', value)
    await action('추가').click()
  }
  const river = ['강', '4', '10', '7'],
    sea = ['바다', '8', '8', '8']
  assert.deepEqual(await rows(), [river, sea])
  await page.click('#follow')
  await page.getByRole('button', { name: '평균이 높은 순으로 보여 줘' }).click()
  assert.deepEqual(await rows(), [sea, river])
  await ask('최대가 큰 순으로 정렬해 줘')
  assert.deepEqual(await rows(), [river, sea])
  await layout()
  assert.deepEqual(errors, [])
  console.log(
    'Verified editable time units, both ratio interpretations, grouped ranges, named sorts, mobile layout and a clean offline export'
  )
} finally {
  await browser.close()
}
