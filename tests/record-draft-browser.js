// A correction can change a record definition while a person is typing.
// Exercise the public controls via a replaceable recognizer without audio.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({ locale: 'ko-KR', offline: true, reducedMotion: 'reduce' })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setContent(await readFile('dist/index.html', 'utf8'))
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      start() {
        window.recognizer = this
        this.onstart()
      }
      abort() {}
      replace(transcript, isFinal) {
        this.onresult({ results: [Object.assign([{ transcript }], { isFinal })] })
      }
    }
  })
  const root = page.locator('#surface')
  const start = () => page.click('#mic')
  const hear = (text, final = false) =>
    page.evaluate((args) => window.recognizer.replace(...args), [text, final])
  const fail = () => page.evaluate(() => window.recognizer.onerror({ error: 'network' }))
  const field = (s) => root.getByLabel(s, { exact: true })
  const add = () => root.getByRole('button', { name: '기록', exact: true }).click()
  const table = () => root.locator('table tbody td:not(.pg-blank)').allTextContents()
  const price = '색상이 파랑인 상품의 이름을 알려 줘'
  const place = '출발지가 대전인 기차의 이름을 알려 줘'
  const count = '출발지가 대전인 기차는 몇 대야?'

  await start()
  await hear(price)
  await field('입력 이름').fill('원목 의자')
  await add()
  await field('입력 이름').fill('다리미')
  assert.deepEqual(await table(), ['원목 의자'])
  await hear(place)
  assert.deepEqual(await table(), ['원목 의자'])
  await hear(place, true)
  assert.deepEqual(await table(), ['원목 의자'])
  assert.equal(await field('입력 이름').inputValue(), '다리미')
  assert.equal(await page.inputValue('#text'), price)
  assert.match(await page.innerText('#message'), /기록장/)
  await page.locator('#message').getByRole('button', { name: '새 기록장 열기' }).click()
  assert.equal(await field('일치 출발지').inputValue(), '대전')
  assert.deepEqual(await table(), [])
  await page.click('#history')
  await page.locator('dialog[open] .history-item').filter({ hasText: price }).click()
  assert.deepEqual(await table(), ['원목 의자'])
  assert.equal(await field('입력 이름').inputValue(), '다리미')

  // The final can replace unedited drafts, or complete an unchanged book.
  await start()
  await hear(price)
  await hear(place, true)
  assert.equal(await field('입력 이름').inputValue(), '')
  await start()
  await hear(place)
  await field('입력 이름').fill('해솔')
  await add()
  await hear(place + '.', true)
  assert.deepEqual(await table(), ['해솔'])
  assert.ok(await page.locator('#message').isHidden())

  // Recognition failure must not silently roll back an edited live app.
  await start()
  await hear(price)
  await field('입력 이름').fill('서랍')
  await add()
  await fail()
  assert.deepEqual(await table(), ['서랍'])
  assert.match(await page.innerText('#message'), /기록장/)
  assert.equal(await page.locator('#mic').getAttribute('aria-pressed'), 'false')
  await start()
  await hear(count)
  await add()
  await hear('잘 안 들려요', true)
  assert.equal(await root.locator('output').textContent(), '1')
  assert.equal(await page.locator('#message button').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Kept early rows, unsaved typing, revisions, manual choice, history and recognition failure'
  )
} finally {
  await browser.close()
}
