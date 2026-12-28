// Recreate the guide and README pictures with visible demo controls. The runtime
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
  // Pair real, populated renderers at the same mobile width. Only the
  // background and the two prompts belong to the comparison figure.
  const freeze = () => {
    const figure = document.createElement('figure')
    const caption = document.createElement('figcaption')
    caption.textContent = document.querySelector('#text').value
    figure.append(caption, document.querySelector('#surface .genlet').cloneNode(true))
    return figure
  }
  const expenses = await page.evaluateHandle(freeze)
  await page.click('#other')
  await page.locator('#rules').getByRole('button', { name: '비 오는 날' }).click()
  for (const [weather, steps] of [
    ['비', 8400],
    ['눈', 6000],
    ['비', 9300],
    ['맑음', 7200],
    ['눈', 5800],
    ['비', 7500],
  ]) {
    await fill('입력 날씨', weather)
    await fill('입력 걸음 수', steps)
    await click('기록')
  }
  assert.equal(await app.locator('output').textContent(), '8,400')
  const steps = await page.evaluateHandle(freeze)
  await page.addStyleTag({
    content: `
    body { display:grid; grid-template-columns: 1fr 1fr; align-items:start;
           gap:24px; padding:28px; min-height:0; background:linear-gradient(130deg,#e5edff,#f4f7ff) }
    figure { margin:0; min-width:0 }
    figcaption { display:flex; gap:12px; align-items:center; font-size:18px; font-weight:650;
                 letter-spacing:-.035em; line-height:1.45; padding:0 10px; margin-bottom:18px;
                 text-wrap:balance; word-break:keep-all; min-height:54px; color:#182746 }
    figcaption::before { content:'“'; font: bold 48px/1 Georgia,serif; color:#2954dc }
  `,
  })
  await page.setViewportSize({ width: 992, height: 1000 })
  await page.evaluate((cards) => document.body.replaceChildren(...cards), [expenses, steps])
  await page.mouse.move(1, 1)
  await page.locator('body').screenshot({
    path: 'docs/media/daero-apps.png',
    animations: 'disabled',
  })
} finally {
  await browser.close()
}
