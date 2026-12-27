// A separate browser smoke test against one's own running GGUF server.
// A real model can fail. Do not include the demonstration in benchmark totals.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { plan } from '../../public/index.js'

const url = process.argv[2] || 'http://127.0.0.1:3000'
if (!/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(url)) throw new Error('Use your loopback server')
const config = await (await fetch(url + '/config')).json()
assert.ok(config.worker, 'Use GENLET_MODEL_PATH, not a remote provider')
const prompt =
  '소금 15그램과 물 85그램으로 소금물을 만들었어. 둘의 무게를 각각 조절하면 소금이 전체 무게의 몇 퍼센트인지 바로 보여 줘.'
assert.equal(plan(prompt), null)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage()
  let calls = 0
  page.on('request', (req) => {
    if (req.url().endsWith('/generate')) calls++
  })
  await page.goto(url)
  await page.waitForSelector('#worker-note')
  const enter = async () => {
    await page.fill('#text', prompt)
    await page.press('#text', 'Enter')
  }
  await page.evaluate(() => {
    const stamp = (window.report = { start: null, first: null, end: null })
    const request = document.querySelector('#prompt')
    request.addEventListener(
      'submit',
      () => {
        stamp.start = performance.now()
      },
      { capture: true, once: true }
    )
    const route = document.querySelector('#route')
    new MutationObserver(() => {
      if (!stamp.start) return
      if (route.textContent.startsWith('AI ')) {
        if (document.querySelector('#surface .pg-input input'))
          stamp.first ??= performance.now() - stamp.start
        if (route.textContent === 'AI 생성') stamp.end ??= performance.now() - stamp.start
      }
    }).observe(route, { childList: true, subtree: true })
  })
  await enter()
  await page.waitForFunction(
    () =>
      window.report.end !== null ||
      document.querySelector('#message').textContent.includes('이전 화면'),
    null,
    { timeout: 200000 }
  )
  const report = await page.evaluate(() => window.report)
  console.log('Browser timing (ms)', report.first, report.end, await page.textContent('#message'))
  assert.ok(report.end)
  await page.click('#code')
  console.log(JSON.parse(await page.locator('dialog pre').textContent())[0].source)
  await page.click('#close')
  const boxes = page.locator('#surface .pg-input input[type=number]')
  assert.equal(await boxes.count(), 2)
  const labels = await boxes.evaluateAll((elements) => elements.map((e) => e.ariaLabel))
  const salt = labels.findIndex((name) => /소금|salt/i.test(name))
  assert.ok(salt >= 0, 'Identify the salt control')
  const verify = async (n) => {
    const numbers = await page.locator('#surface output').allTextContents()
    console.log(n, numbers)
    assert.ok(numbers.some((v) => Math.abs(Number.parseFloat(v) - n) < 0.01))
  }
  await verify(15)
  for (const [s, w, expected] of [
    [3, 9, 25],
    [10, 40, 20],
  ]) {
    await boxes.nth(salt).fill(String(s))
    await boxes.nth(1 - salt).fill(String(w))
    await verify(expected)
  }
  await page.locator('#ideas button[data-idea]').first().click()
  await enter()
  assert.match(await page.textContent('#route'), /다시 열기/)
  await verify(20)
  assert.equal(calls, 1)
  console.log('Same request reopened without a second inference.')
} finally {
  await browser.close()
}
