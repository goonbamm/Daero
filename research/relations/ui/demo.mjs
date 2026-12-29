// Smoke-test displayed examples by operating the public UI at three widths.
import { withBrowser, viewports } from './browser.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import examples from '../examples.json' with { type: 'json' }
const [control, lab, out] = process.argv.slice(2)
assert(out)
mkdirSync(out)
const jobs = [
  [
    [
      { 이름: '하늘', 점수: 12 },
      { 이름: '산들', 점수: 20 },
      { 이름: '하늘', 점수: 8 },
    ],
    ['최고 항목', '하늘', '산들', '20'],
  ],
  [[{ 시작: '23:15', 종료: '00:30', 휴식분: 15 }], ['합계', '60']],
  [
    [
      { 이름: '가', 대상: '바다' },
      { 이름: '나', 대상: '들판' },
      { 이름: '가', 대상: '들판' },
    ],
    ['최고 항목', '들판', '2'],
  ],
  [[{ 이름: '발표', 날짜: '2028-02-29', 기준일: '2028-02-29' }], ['해당 목록', '발표']],
  [
    [{ 금액: 120000 }, { 금액: 30000 }],
    ['남은 양', '150,000', '달성률', '50'],
  ],
  [
    [
      { 이름: '수첩', 단가: 1800, 수량: 3 },
      { 이름: '수첩', 단가: 1500, 수량: 2 },
    ],
    ['이름별 합계', '수첩', '8,400'],
  ],
]
async function test(page, row) {
  const shots = async (key) => page.screenshot({ path: join(out, row.width + '-' + key + '.png') })
  const frame = () =>
    page.evaluate(() => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))))
  const top = async () => {
    await page.evaluate(() => {
      document.activeElement?.blur()
      scrollTo(0, 0)
    })
    await frame()
  }
  const area = page.locator('#surface')
  const prompt = page.locator('#text')
  const button = area.getByRole('button', { name: /^(추가|저장)$/ })
  await top()
  await shots('start')
  for (const [index, [, name, goal]] of examples.entries()) {
    const chip = page.getByRole('button', { name, exact: true })
    await chip.click()
    await top()
    assert.equal(await prompt.inputValue(), goal)
    assert.match(await page.locator('#route').textContent(), /^Daero · (?:관계 모델|타입 규칙)$/)
    const position = await button.evaluate((b) => {
      const p = b.getBoundingClientRect()
      return {
        bottom: p.bottom,
        inViewport:
          p.bottom <= innerHeight &&
          p.top >= 0 &&
          b.contains(document.elementFromPoint(p.left + p.width / 2, p.top + p.height / 2)),
      }
    })
    const [steps, expected] = jobs[index]
    for (const input of steps) {
      for (const [field, value] of Object.entries(input))
        await area.locator('[data-variable="' + field + '"]').fill(String(value))
      await button.click()
    }
    await top()
    const screen = await area.innerText()
    const noOverflow = await area.evaluate(
      (el) => document.documentElement.scrollWidth <= innerWidth && el.scrollWidth <= el.clientWidth
    )
    const missing = expected.filter((k) => !screen.includes(k))
    const detail = { name, position, noOverflow, missing, screen }
    row.examples.push(detail)
    await shots(index + 1)
    await page.locator('#process').click()
    await top()
    detail.process = (await page.locator('#process-view').innerText()).includes('선택 방식')
    if (index === 2) await shots('process')
    await page.locator('#live').click()
    await page.locator('#follow').click()
    detail.explained = (await page.locator('dialog').innerText()).includes('설계를 고른 과정')
    await page.keyboard.press('Escape')
    await page.locator('#expand').click()
    detail.expanded = !(await prompt.isVisible()) && (await area.innerText()) === screen
    await page.locator('#expand').click()
    await area.getByRole('button', { name: '실행 취소', exact: true }).click()
    detail.undo = screen !== (await area.innerText())
    detail.pass = Boolean(
      !missing.length &&
        noOverflow &&
        position.inViewport &&
        detail.process &&
        detail.explained &&
        detail.expanded &&
        detail.undo
    )
    if (!detail.pass)
      console.error(row.width, name, JSON.stringify({ ...detail, screen: undefined }))
  }
}
await withBrowser([control, lab], ['demo.mjs'], async (meta, visit) => {
  const rows = []
  for (const size of viewports) {
    const r = { arm: 'candidate', ...size, examples: [] }
    await visit(r, (page) => test(page, r), 60000)
    if (r.errors.length) console.error(size.width, r.errors)
    rows.push(r)
  }
  const pass = rows.every(
    (r) => r.examples.length === jobs.length && r.examples.every((v) => v.pass) && !r.errors.length
  )
  writeFileSync(join(out, 'demo.json'), JSON.stringify({ ...meta, rows, pass }, null, 2) + '\n', {
    flag: 'wx',
  })
  console.log(
    rows.reduce((n, r) => n + r.examples.filter((v) => v.pass).length, 0),
    'of',
    jobs.length * viewports.length
  )
  if (!pass) process.exitCode = 1
})
