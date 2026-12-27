import { once } from 'node:events'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createApp } from '../server.js'

// In-memory hypotheses only. The real PCM path is also exercised by
// research/goals/browser.js when paired with an actual recognizer.
const server = createApp({
  voice: { language: 'ko', port: 1, close() {} },
  worker: {
    async *generate() {
      yield { type: 'program', source: 'app New\nnum x = 17' }
      yield { type: 'program', source: 'app New\nnum x = 17\nshow Half = x/2' }
    },
  },
}).listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await browser.newPage({ locale: 'ko-KR' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.waitForSelector('#speech-language [value="server"]', { state: 'attached' })
  await page.selectOption('#speech-language', 'server')
  await page.evaluate(() => {
    window.GenletLocalSpeech = class {
      start() {
        window.mic = this
        this.onstart()
      }
      sound() {
        const block = new ArrayBuffer(2560)
        new DataView(block).setInt16(2320, 900, true)
        this.onblock(block)
      }
      say(transcript, isFinal = false) {
        this.onresult({ results: [Object.assign([{ transcript }], { isFinal })] })
      }
      abort() {}
    }
  })
  const frames = () =>
    page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(() => done()))
          )
        )
    )
  const read = async () => {
    await frames()
    await page.click('#metric')
    const values = await page.locator('.voice-reading').allTextContents()
    await page.click('#close')
    return values
  }
  const request = '친구들에게 빌려준 물건을 자꾸 까먹어'
  await page.click('#mic')
  await page.evaluate((t) => mic.say(t), request)
  await frames()
  await page.evaluate((t) => {
    mic.sound()
    mic.say(t, true)
  }, request)
  const early = await read()
  assert.equal(early.length, 3)
  assert.match(early[0], /ms 전$/)
  assert.match(early[1], /ms 전$/)
  assert.match(early[2], /ms 후$/)
  assert.ok(!early.join('').includes('친구'))
  await page.click('#mic')
  await page.evaluate(() => {
    mic.sound()
    mic.say('Help with my new garden idea', true)
  })
  await page.waitForFunction(() => document.querySelector('#route').textContent === 'AI 생성')
  const late = await read()
  assert.match(late[0], /ms 후$/)
  assert.match(late[1], /ms 후$/)
  await page.click('#mic')
  await page.evaluate((t) => mic.say(t, true), request)
  assert.deepEqual(await read(), [])
  assert.deepEqual(errors, [])
  console.log('Verified the live speech timing panel for early, model and silent turns')
} finally {
  await browser?.close()
  server.closeAllConnections()
  server.close()
}
