import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
const goal = JSON.parse(readFileSync(new URL('../contrast.json', import.meta.url))).find(
  (x) => x.variant === '수정'
)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const report = []
try {
  for (const build of ['flow', 'frame', 'guarded']) {
    const page = await browser.newPage({ locale: 'ko-KR', offline: true, reducedMotion: 'reduce' })
    page.setDefaultTimeout(3500)
    await page.setContent(readFileSync('dist/Daero-' + build + '.html', 'utf8'))
    const start = await page.evaluate(async (text) => {
      const input = document.querySelector('#text')
      input.value = text
      input.dispatchEvent(new Event('input', { bubbles: true }))
      document.querySelector('#edit-rule').click()
      const editor = document.querySelector('[aria-label="실행 규칙"]')
      const captured = editor.value
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return captured
    }, goal.text)
    const target = page.getByLabel('실행 규칙', { exact: true })
    await target.fill('app 수정 확인\nnum 값 = 7\nshow 결과 = 값 + 1')
    await page.getByRole('button', { name: '앱에 적용', exact: true }).click()
    const screen = await page.locator('#surface').innerText()
    const captured = start.includes('수정할 행')
    const applied = screen.includes('수정 확인') && screen.includes('결과\n8')
    report.push({ build, captured, applied, screen })
    if (build !== 'frame') assert(captured && applied, JSON.stringify(report))
    await page.close()
  }
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
