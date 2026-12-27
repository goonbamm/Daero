// Recreate the README picture using only visible demo controls. The runtime
// number is machine-dependent, so the captured app omits the stopwatch.
import { chromium } from 'playwright'
import { readFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({
    viewport: { width: 1180, height: 1060 },
    reducedMotion: 'reduce',
    locale: 'ko-KR',
    offline: true,
  })
  await page.setContent(await readFile('dist/index.html', 'utf8'))
  await page.locator('#ideas').getByRole('button', { name: '여행비 정산' }).click()
  const app = page.locator('#surface')
  const fill = (label, value) => app.getByLabel(label, { exact: true }).fill(String(value))
  const click = (name) => app.getByRole('button', { name, exact: true }).click()
  await fill('참여자', '도윤')
  await click('참여자 추가')
  for (const [name, description, amount] of [
    ['하린', '숙소', 138000],
    ['지우', '저녁 식사', 72000],
    ['하린', '택시', 15000],
  ]) {
    await fill('참여자', name)
    await fill('내역', description)
    await fill('결제 원', amount)
    await click('결제 기록')
  }
  assert.deepEqual(await app.locator('tbody td').allTextContents(), [
    '도윤',
    '0',
    '75,000',
    '-75,000',
    '하린',
    '153,000',
    '75,000',
    '78,000',
    '지우',
    '72,000',
    '75,000',
    '-3,000',
  ])
  await page.evaluate(() => {
    document.getElementById('metric').hidden = true
    document.activeElement.blur()
    window.scrollTo(0, 0)
  })
  await page.mouse.move(4, 4)
  await mkdir('docs/media', { recursive: true })
  await page.screenshot({
    path: 'docs/media/purpose.jpg',
    quality: 91,
    fullPage: true,
    animations: 'disabled',
  })
} finally {
  await browser.close()
}
