// The public artifact alone is sufficient. No local microphone or models.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import axe from 'axe-core'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const ctx = await browser.newContext({ locale: 'ko-KR', offline: true, reducedMotion: 'reduce' })
  const problems = []
  ctx.on('request', (r) => {
    if (/^https?:/.test(r.url())) problems.push(r.url())
  })
  ctx.on('page', (p) => {
    p.on('pageerror', (e) => problems.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') problems.push(m.text().slice(0, 180))
    })
    p.setDefaultTimeout(4500)
  })
  const p = await ctx.newPage()
  await p.setContent(await readFile('dist/Daero-math.html', 'utf8'))
  const answer = () => p.locator('#answer').textContent()
  const click = (s) => p.getByRole('button', { name: s, exact: true }).click()
  const ask = (text) => p.fill('#prompt', text)
  async function sizes() {
    for (const width of [320, 390, 768, 1280]) {
      await p.setViewportSize({ width, height: 820 })
      const ok = await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth + 1 &&
          [...document.querySelectorAll('button,input,textarea')].every((el) => {
            const r = el.getBoundingClientRect()
            return !r.width || (r.x >= -1 && r.right <= innerWidth + 1)
          })
      )
      assert.ok(ok, 'Overflow at ' + width)
    }
  }
  await p.addScriptTag({ content: axe.source })
  const audit = async () =>
    assert.deepEqual(
      await p.evaluate(async () => {
        const results = await axe.run()
        return results.violations
          .filter((v) => ['serious', 'critical'].includes(v.impact))
          .map((v) => [v.id, v.nodes.slice(0, 2).map((n) => n.target)])
      }),
      []
    )
  assert.equal(await answer(), '43')
  assert.equal(await p.locator('#steps li').count(), 2)
  await audit()
  await sizes()
  await click('수 2 늘리기')
  assert.equal(await answer(), '51')
  assert.match(await p.locator('label[for="value-1"]').textContent(), /7상자/)
  await p.fill('#value-2', '9')
  assert.equal(await answer(), '47')
  await click('다른 식 보기')
  await sizes()
  const alt = p.locator('#options button').nth(1)
  const other = await alt.locator('b').textContent()
  await alt.click()
  assert.equal(await answer(), other)
  await p.fill('#value-0', '7')
  assert.equal(await alt.getAttribute('aria-pressed'), 'true')
  assert.equal(await answer(), await alt.locator('b').textContent())
  await p.locator('#options button').first().click()
  await click('값 초기화')
  assert.equal(await answer(), '43')
  await audit()
  await click('간식 나누기')
  assert.equal(await answer(), '4')
  await p.fill('#value-1', '0')
  assert.equal(await answer(), '—')
  assert.match(await p.locator('#reason').innerText(), /0으로/)
  await p.fill('#value-1', '3')
  assert.equal(await answer(), '8')
  await click('코드 보기')
  await audit()
  const file = p.waitForEvent('download')
  await click('계산기 HTML 저장')
  const html = await readFile(await (await file).path(), 'utf8')
  assert.doesNotMatch(html, /모임에서|사과|DMath|문장에서 계산기까지/)
  const copy = await ctx.newPage()
  await copy.setContent(html)
  await copy.getByLabel('수 1', { exact: true }).fill('42')
  assert.equal(await copy.getByLabel('결과', { exact: true }).innerText(), '7')
  await copy.close()
  await p.keyboard.press('Escape')
  await click('꽃 개수 비교')
  assert.equal(await answer(), '5')
  await click('자리 수')
  assert.equal(await answer(), '24')
  await click('지우기')
  assert.equal(await p.locator('#prompt').inputValue(), '')
  assert.ok(await p.locator('#generated').isHidden())
  await ask('스물네 개를 여섯 명이 똑같이 나누면 한 명당 몇 개씩인가요?')
  assert.deepEqual(
    await p.locator('#fields input').evaluateAll((list) => list.map((v) => v.value)),
    ['24', '6']
  )
  await ask('72개와 0개가 있으면?')
  assert.ok(await p.locator('#generated').isHidden())
  await ask('낯선단어 6개와 3개, 7개, 2개, 9개, 5개를 모았어. 모두 몇 개?')
  assert.equal(await p.locator('#fields input').count(), 6)
  await click('다른 식 보기')
  await sizes()
  await ask('1장 <img src=x onerror=alert()> 7장')
  assert.equal(await p.locator('main img').count(), 0)
  await click('동작 원리')
  await audit()
  await click('닫기')
  await click('음성 예시 재생')
  await p.waitForFunction(() => document.querySelector('#answer').textContent === '4', undefined, {
    timeout: 7800,
  })
  await p.fill('#value-0', '36')
  await p.waitForFunction(
    () => document.querySelector('#replay').getAttribute('aria-pressed') === 'false',
    undefined,
    { timeout: 8400 }
  )
  assert.equal(await answer(), '6')
  assert.equal(await p.inputValue('#value-0'), '36')
  await click('음성 예시 재생')
  await click('재생 중지')
  await click('자리 수')
  assert.equal(await answer(), '24')
  assert.deepEqual(problems, [])
  console.log(
    'Checked local math editing, hypothesis switching, overflow, offline export, four viewports and accessibility'
  )
} finally {
  await browser.close()
}
